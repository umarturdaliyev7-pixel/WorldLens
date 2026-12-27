import { router } from "expo-router";
import { useMemo, useState, type ReactNode } from "react";
import { Pressable, View } from "react-native";
import { formatCoordinates } from "@worldlens/shared/coordinates";
import type { Country, Place, Selection, WikiRef } from "@worldlens/shared/types";
import { spotOf } from "@worldlens/shared/visits";
import { loadAbout, loadRates, useCities, useGeo } from "@/lib/catalogue";
import { hasSupabase } from "@/lib/config";
import { useFormat } from "@/lib/format";
import { useLocale, useTranslations } from "@/lib/i18n";
import { currency, savedPlaces, toggleSaved, useStore } from "@/lib/keep";
import { openLink } from "@/lib/links";
import { useMember } from "@/lib/account";
import { useColors } from "@/lib/theme";
import { useLoaded } from "@/lib/use-loaded";
import { AddTo } from "./lists";
import { PlaceCard } from "./PlaceCard";
import { ReportSheet, Reviews } from "./Reviews";
import { Button, Chip, flagOf, H, PlacePhoto, Skeleton, T } from "./ui";
import { VisitSheet } from "./Visits";

export const pointOf = (s: Selection) => (s.kind === "country" ? s.country : s.kind === "place" ? s.place : s.kind === "city" ? s.city : s);

/** The name of what is open on the globe, and the country it belongs to */
export function useTitle(s: Selection): { title: string; parent?: Country } {
  const t = useTranslations("panel");
  const geo = useGeo();
  if (s.kind === "country") return { title: s.country.name };
  if (s.kind === "place") return { title: s.place.name, parent: geo.country(s.place.country) };
  if (s.kind === "city") return { title: s.city.name, parent: geo.country(s.city.country) };
  return { title: t("point") };
}

function About({ wiki }: { wiki: WikiRef | null }) {
  const t = useTranslations("panel");
  const { data, failed } = useLoaded(wiki && `${wiki.lang}:${wiki.title}`, () => loadAbout(wiki!.lang, wiki!.title));
  const [whole, setWhole] = useState(false);
  if (!wiki || data === null || failed)
    return (
      <T size="sm" tone="muted">
        {t(failed ? "aboutFailed" : "noAbout")}
      </T>
    );
  if (!data)
    return (
      <View style={{ gap: 8 }}>
        <Skeleton />
        <Skeleton style={{ width: "92%" }} />
        <Skeleton style={{ width: "66%" }} />
      </View>
    );
  return (
    <View>
      <T numberOfLines={whole ? undefined : 6} onPress={() => setWhole(true)}>
        {data.text}
      </T>
      <Button kind="plain" title={t("read")} accessibilityRole="link" onPress={() => openLink(data.url)} style={{ alignSelf: "flex-start", minHeight: 44 }} />
    </View>
  );
}

function Fact({ name, children }: { name: string; children: ReactNode }) {
  return (
    <View style={{ width: "50%", paddingEnd: 12, marginBottom: 12 }}>
      <T size="sm" tone="muted">
        {name}
      </T>
      {typeof children === "string" ? <T>{children}</T> : children}
    </View>
  );
}

function Rate({ code }: { code: string }) {
  const format = useFormat();
  const chosen = useStore(currency);
  const { data } = useLoaded("rates", loadRates);
  const from = data?.rates[chosen];
  const to = data?.rates[code];
  return (
    <>
      <T>{format.currency(code)}</T>
      {from && to && chosen !== code ? (
        <T size="sm" tone="muted">
          {`${format.money(1, chosen)} = ${format.money(to / from, code)}`}
        </T>
      ) : null}
    </>
  );
}

function CountryDetails({ country, onSelect }: { country: Country; onSelect(s: Selection): void }) {
  const t = useTranslations("panel");
  const c = useColors();
  const format = useFormat();
  const geo = useGeo();
  const cities = useCities();
  const own = useMemo(() => cities.filter((x) => x.country === country.id), [cities, country.id]);
  const all = useMemo(() => geo.places.filter((p) => p.country === country.id), [geo.places, country.id]);
  const capital = own.find((x) => x.capital);
  const panoramas = all.filter((p) => p.pano).length;
  const languages = country.languages.map(format.language).filter((l) => l !== undefined);
  return (
    <>
      <About wiki={country.wiki} />
      <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
        {capital && <Fact name={t("capital")}>{capital.name}</Fact>}
        {country.area > 0 && <Fact name={t("area")}>{format.area(country.area)}</Fact>}
        {languages.length > 0 && <Fact name={t("languages")}>{format.list(languages.slice(0, 4))}</Fact>}
        {country.currency && (
          <Fact name={t("currency")}>
            <Rate code={country.currency} />
          </Fact>
        )}
      </View>
      {own.length > 0 && (
        <View>
          <H size="md">{t("cities")}</H>
          {own.slice(0, 5).map((city) => (
            <Pressable key={`${city.lat},${city.lng}`} accessibilityRole="button" onPress={() => onSelect({ kind: "city", city })} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 46, marginHorizontal: -8, paddingHorizontal: 8, borderRadius: 10, backgroundColor: pressed ? c.chip : "transparent" })}>
              <T style={{ flex: 1 }} numberOfLines={1}>
                {city.name}
              </T>
              <T size="sm" tone="muted">
                {format.number(city.population)}
              </T>
            </Pressable>
          ))}
        </View>
      )}
      <View>
        <H size="md">{t("places")}</H>
        {panoramas > 0 && (
          <T size="sm" tone="muted">
            {t("panoramaCount", { count: panoramas })}
          </T>
        )}
        {all.length ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", marginHorizontal: -6, marginTop: 10 }}>
            {all.slice(0, 8).map((place) => (
              <PlaceCard key={place.id} place={place} width={170} onPress={() => onSelect({ kind: "place", place })} style={{ width: "50%", paddingHorizontal: 6, marginBottom: 14 }} />
            ))}
          </View>
        ) : (
          <T size="sm" tone="muted" style={{ marginTop: 4 }}>
            {t("noPlaces")}
          </T>
        )}
      </View>
    </>
  );
}

function PlaceDetails({ place }: { place: Place }) {
  const t = useTranslations();
  const { ask } = useMember();
  const [reporting, setReporting] = useState(false);
  return (
    <>
      <PlacePhoto photo={place.img} alt={place.name} width={960} credit />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        <Chip>{t(`categories.${place.category}`)}</Chip>
        {place.unesco && <Chip>{t("panel.unesco")}</Chip>}
      </View>
      {place.about ? <T>{place.about}</T> : <About wiki={place.wiki} />}
      <Fact name={t("panel.coordinates")}>{formatCoordinates(place.lat, place.lng)}</Fact>
      {hasSupabase && (
        <>
          <Reviews place={place} />
          <Button kind="plain" icon="flag" title={t("report.place")} onPress={() => ask(() => setReporting(true))} style={{ alignSelf: "flex-start" }} />
          {reporting && <ReportSheet type="destination" target={place.id} name={place.name} onClose={() => setReporting(false)} />}
        </>
      )}
    </>
  );
}

/** Everything about a country, a place, a city or a point */
export function Details({ selection: s, onSelect }: { selection: Selection; onSelect(s: Selection): void }) {
  const t = useTranslations();
  const format = useFormat();
  return (
    <View style={{ gap: 18 }}>
      {s.kind === "country" && <CountryDetails country={s.country} onSelect={onSelect} />}
      {s.kind === "place" && <PlaceDetails place={s.place} />}
      {(s.kind === "city" || s.kind === "point") && (
        <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
          {s.kind === "city" && s.city.population > 0 && <Fact name={t("panel.population")}>{format.number(s.city.population)}</Fact>}
          <Fact name={t("panel.coordinates")}>{formatCoordinates(pointOf(s).lat, pointOf(s).lng)}</Fact>
        </View>
      )}
      {(s.kind === "place" || s.kind === "country") && <Button kind="outline" icon="chat" title={t("assistant.openFrom")} onPress={() => router.navigate({ pathname: "/assistant", params: { about: s.kind === "place" ? s.place.id : s.country.id } })} style={{ alignSelf: "flex-start" }} />}
    </View>
  );
}

/** What can be done with it. Always in sight, below the details */
export function DetailsActions({ selection: s }: { selection: Selection }) {
  const t = useTranslations();
  const locale = useLocale();
  const saved = useStore(savedPlaces);
  const { ask } = useMember();
  const [adding, setAdding] = useState(false);
  const [been, setBeen] = useState(false);
  if (s.kind === "country") return null;
  const { lat, lng } = pointOf(s);
  const place = s.kind === "place" ? s.place : null;
  const isSaved = Boolean(place && saved.includes(place.id));
  return (
    <View key={locale} style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      <Button grow icon="panorama" title={t("panel.panorama")} onPress={() => router.push({ pathname: "/panorama", params: place ? { place: place.id } : { at: `${lat},${lng}` } })} style={{ minWidth: 108, paddingHorizontal: 8 }} />
      {place && <Button grow kind="outline" icon="bookmark" filled={isSaved} accessibilityState={{ selected: isSaved }} title={isSaved ? t("panel.saved") : t("panel.save")} onPress={() => toggleSaved(place.id)} style={{ minWidth: 100, paddingHorizontal: 8 }} />}
      {place && <Button grow kind="outline" icon="plus" title={t("lists.addTo")} onPress={() => setAdding(true)} style={{ minWidth: 108, paddingHorizontal: 8 }} />}
      {hasSupabase && <Button grow kind="outline" icon="pin" title={t("panel.been")} onPress={() => ask(() => setBeen(true))} style={{ minWidth: 108, paddingHorizontal: 8 }} />}
      {been && <VisitSheet spot={spotOf(s)} onClose={() => setBeen(false)} />}
      {adding && place && <AddTo place={place} onClose={() => setAdding(false)} />}
    </View>
  );
}

/** The heading of the panel */
export function DetailsTitle({ selection: s, onSelect }: { selection: Selection; onSelect(s: Selection): void }) {
  const { title, parent } = useTitle(s);
  return (
    <View style={{ flex: 1 }}>
      <H size="xl">{s.kind === "country" ? `${flagOf(s.country.id)}  ${title}` : title}</H>
      {parent && (
        <Pressable accessibilityRole="button" onPress={() => onSelect({ kind: "country", country: parent })} hitSlop={8} style={{ alignSelf: "flex-start", paddingVertical: 4 }}>
          <T size="sm" tone="muted">{`${flagOf(parent.id)}  ${parent.name}`}</T>
        </Pressable>
      )}
    </View>
  );
}
