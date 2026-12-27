import { router } from "expo-router";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import type { Message } from "@worldlens/shared/assistant/chat";
import type { Route } from "@worldlens/shared/assistant/protocol";
import { placesIn, readText, type Piece } from "@worldlens/shared/assistant/text";
import type { Place } from "@worldlens/shared/types";
import { createList } from "@/lib/account";
import { useTranslations } from "@/lib/i18n";
import { showOnGlobe } from "@/lib/selection";
import { useColors } from "@/lib/theme";
import { ListError } from "./lists";
import { PlaceCard } from "./PlaceCard";
import { RouteMap } from "./RouteMap";
import { Button, FONT, H, T } from "./ui";

type PlaceOf = (id: string) => Place | undefined;

function Line({ pieces, placeOf }: { pieces: Piece[]; placeOf: PlaceOf }) {
  const c = useColors();
  return pieces.map((p, i) => {
    const place = p.place ? placeOf(p.place) : undefined;
    return (
      <Text key={i} accessibilityRole={place && "link"} onPress={place && (() => showOnGlobe({ kind: "place", place }))} style={{ ...(p.strong && { fontFamily: FONT[600] }), ...(place && { color: c.primary, textDecorationLine: "underline" }) }}>
        {p.text}
      </Text>
    );
  });
}

/** A proposed route: its map, its days, and the button that turns it into a travel plan */
function RouteCard({ route, placeOf }: { route: Route; placeOf: PlaceOf }) {
  const t = useTranslations("assistant");
  const tl = useTranslations("lists");
  const c = useColors();
  const [state, setState] = useState<{ busy?: true; saved?: string; error?: string }>({});
  const stops = route.days.flat().flatMap((id) => placeOf(id) ?? []);
  const before = route.days.map((_, i) => route.days.slice(0, i).flat().filter(placeOf).length);
  const save = async () => {
    setState({ busy: true });
    const answer = await createList({ kind: "trip", name: route.title, start_date: null, days: route.days.length, items: route.days.flatMap((day, i) => day.map((place) => ({ place, day: i + 1, note: "" }))) });
    setState("list" in answer ? { saved: answer.list.id } : { error: answer.error });
  };
  return (
    <View style={{ borderWidth: 1, borderColor: c.line, borderRadius: 18, backgroundColor: c.card, overflow: "hidden" }}>
      <RouteMap stops={stops} />
      <View style={{ padding: 18, gap: 16 }}>
        <H size="xl">{route.title}</H>
        {route.days.map((day, i) => (
          <View key={i} style={{ gap: 6 }}>
            <T size="sm" tone="muted">
              {tl("day", { number: i + 1 })}
            </T>
            {day.filter(placeOf).map((id, j) => (
              <Pressable key={j} accessibilityRole="button" onPress={() => showOnGlobe({ kind: "place", place: placeOf(id)! })} style={{ flexDirection: "row", gap: 10, paddingVertical: 4 }}>
                <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: c.primary, alignItems: "center", justifyContent: "center", marginTop: 1 }}>
                  <T size="xs" weight={500} tone="onPrimary">
                    {before[i] + j + 1}
                  </T>
                </View>
                <T style={{ flex: 1 }}>{placeOf(id)!.name}</T>
              </Pressable>
            ))}
          </View>
        ))}
        {state.error && <ListError error={state.error} />}
        {state.saved ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 12 }}>
            <T>{t("saved")}</T>
            <Button kind="outline" title={t("openPlan")} onPress={() => router.push(`/list/${state.saved}`)} />
          </View>
        ) : (
          <Button title={t("savePlan")} busy={state.busy} onPress={save} style={{ alignSelf: "flex-start" }} />
        )}
      </View>
    </View>
  );
}

export function Answer({ message, placeOf }: { message: Message; placeOf: PlaceOf }) {
  const t = useTranslations("assistant");
  const { text, routes, state } = message;
  const inRoutes = new Set(routes.flatMap((r) => r.days.flat()));
  const shown = state ? placesIn(text).flatMap((id) => (inRoutes.has(id) ? [] : (placeOf(id) ?? []))).slice(0, 6) : [];
  return (
    <View style={{ gap: 18 }}>
      <View style={{ gap: 10 }}>
        {readText(text, !state).map((block, i) =>
          block.kind === "list" ? (
            <View key={i} style={{ gap: 6 }}>
              {block.items.map((item, j) => (
                <View key={j} style={{ flexDirection: "row", gap: 10 }}>
                  <T tone="muted" style={{ minWidth: 16 }}>
                    {block.ordered ? `${j + 1}.` : "•"}
                  </T>
                  <T style={{ flex: 1 }}>
                    <Line pieces={item} placeOf={placeOf} />
                  </T>
                </View>
              ))}
            </View>
          ) : block.kind === "heading" ? (
            <H key={i} style={{ paddingTop: 6 }}>
              <Line pieces={block.pieces} placeOf={placeOf} />
            </H>
          ) : (
            <T key={i}>
              <Line pieces={block.pieces} placeOf={placeOf} />
            </T>
          ),
        )}
      </View>
      {routes.map((route, i) => (
        <RouteCard key={i} route={route} placeOf={placeOf} />
      ))}
      {shown.length > 0 && (
        <View>
          <T size="sm" tone="muted">
            {t("places")}
          </T>
          <View style={{ flexDirection: "row", flexWrap: "wrap", marginHorizontal: -6, marginTop: 10 }}>
            {shown.map((place) => (
              <PlaceCard key={place.id} place={place} width={170} style={{ width: "50%", paddingHorizontal: 6, marginBottom: 14 }} />
            ))}
          </View>
        </View>
      )}
      {state && state !== "done" && state !== "stopped" && <T tone="muted">{t(`states.${state}`)}</T>}
    </View>
  );
}
