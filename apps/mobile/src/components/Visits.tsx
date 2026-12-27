import { Image } from "expo-image";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { launchImageLibraryAsync, type ImagePickerAsset } from "expo-image-picker";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import Svg, { Circle, Image as Picture } from "react-native-svg";
import { routePicture } from "@worldlens/shared/tiles";
import { MAX_PHOTOS, PHOTO_SIDE, spotOf, type NewPhoto, type Spot, type Visit, type VisitPhoto } from "@worldlens/shared/visits";
import { openVisit, removeVisit, renewLinks, saveVisit, useAccount, useVisits } from "@/lib/account";
import { useGeo } from "@/lib/catalogue";
import { readBytes } from "@/lib/files";
import { useForm } from "@/lib/form";
import { useFormat } from "@/lib/format";
import { useTranslations } from "@/lib/i18n";
import { openLink } from "@/lib/links";
import { showOnGlobe } from "@/lib/selection";
import { useColors } from "@/lib/theme";
import { DateField } from "./DateField";
import { Icon } from "./icons";
import { LoadFailed } from "./lists";
import { Search } from "./Search";
import { Sheet } from "./Sheet";
import { Button, Field, H, IconButton, Notice, Skeleton, T } from "./ui";

const FIRST = 12;
const today = () => {
  const d = new Date();
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
};
/** A day without a time belongs to no time zone: noon keeps it on the right day everywhere. */
const noon = (day: string) => new Date(`${day}T12:00:00`);

/** Drawn again, not larger than needed. That also removes hidden data such as the position where it was taken. */
async function shrink({ uri, width, height }: ImagePickerAsset): Promise<{ photo: NewPhoto; uri: string }> {
  const work = ImageManipulator.manipulate(uri);
  if (Math.max(width, height) > PHOTO_SIDE) work.resize(width >= height ? { width: PHOTO_SIDE } : { height: PHOTO_SIDE });
  const small = await (await work.renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress: 0.82 });
  return { photo: { body: await readBytes(small.uri), type: "image/jpeg", w: small.width, h: small.height }, uri: small.uri };
}

/** Dots on satellite tiles, for all places of a journal or for one */
function PinMap({ visits, label, height = 340 }: { visits: Visit[]; label: string; height?: number }) {
  const c = useColors();
  // From west to east, so the picture never goes around the world twice
  const sorted = [...visits].sort((a, b) => a.longitude - b.longitude);
  const { tiles, size, stops } = routePicture(sorted.map((v) => ({ lat: v.latitude, lng: v.longitude })), undefined, 480, height);
  return (
    <View style={{ borderRadius: 16, overflow: "hidden", backgroundColor: c.chip }}>
      <View accessible accessibilityRole="image" accessibilityLabel={label} style={{ direction: "ltr", aspectRatio: 480 / height }}>
        <Svg width="100%" height="100%" viewBox={`0 0 480 ${height}`}>
          {tiles.map((t) => (
            <Picture key={t.key} href={t.url} x={t.x} y={t.y} width={size + 0.6} height={size + 0.6} />
          ))}
          {stops.map((p, i) => (
            <Circle key={sorted[i].id} cx={p.x} cy={p.y} r={8} fill="#7ee0c3" stroke="#050b1c" strokeWidth={2.5} />
          ))}
        </Svg>
      </View>
      <T size="xs" accessibilityRole="link" onPress={() => openLink("https://s2maps.eu")} style={{ position: "absolute", end: 6, bottom: 6, color: "#fff", backgroundColor: "rgba(5,11,28,.75)", paddingHorizontal: 7, borderRadius: 5 }}>
        Sentinel-2 cloudless by EOX
      </T>
    </View>
  );
}

type Shot = { key: string; photo: VisitPhoto | NewPhoto; uri?: string };

/** Where, when, what they remember and their photos. Nothing is stored before "Save". */
function VisitForm({ visit, spot: given, onChange, onSaved, onCancel }: { visit?: Visit; spot?: Spot; onChange(): void; onSaved(visit: Visit): void; onCancel(): void }) {
  const t = useTranslations("visits");
  const tl = useTranslations("lists");
  const c = useColors();
  const pro = useAccount()?.pro;
  const { links, room } = useVisits();
  const [last] = useState(today);
  const [spot, setSpot] = useState<Spot | null>(visit ?? given ?? null);
  const [shots, setShots] = useState<Shot[]>(() => visit?.photos.map((photo) => ({ key: photo.path, photo })) ?? []);
  const [reading, setReading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const form = useForm({ name: spot?.name ?? "", date: visit?.visited_on ?? "", note: visit?.note ?? "" }, { name: (v) => (v.trim() ? null : tl("errors.name_required")) });
  const set = (name: "name" | "date" | "note", value: string) => {
    onChange();
    form.set(name, value);
  };

  async function choose() {
    const free = MAX_PHOTOS - shots.length;
    const picked = await launchImageLibraryAsync({ mediaTypes: ["images"], allowsMultipleSelection: true, selectionLimit: free, quality: 1 }).catch(() => null);
    if (!picked?.assets?.length) return;
    onChange();
    setError(picked.assets.length > free ? "too_many" : null);
    setReading(true);
    for (const asset of picked.assets.slice(0, free))
      try {
        const { photo, uri } = await shrink(asset); // one after the other: large photos need much memory
        setShots((all) => [...all, { key: uri, photo, uri }]);
      } catch {
        setError("photoType");
      }
    setReading(false);
  }

  async function save() {
    if (!spot) return setError("place_required");
    if (!form.valid()) return;
    setBusy(true);
    setError(null);
    const { name, date, note } = form.values;
    const answer = await saveVisit({ id: visit?.id, place: spot.place, latitude: spot.latitude, longitude: spot.longitude, name: name.trim(), visited_on: date || null, note: note.trim(), photos: shots.map((s) => s.photo) });
    setBusy(false);
    if ("error" in answer) setError(answer.error);
    else onSaved(answer.visit);
  }

  return (
    <>
      {spot ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Icon name="pin" size={20} color={c.good} />
          <T tone="good" style={{ flex: 1 }}>
            {spot.name}
          </T>
          <Button kind="plain" title={t("change")} onPress={() => setSpot(null)} />
        </View>
      ) : (
        <Search
          label={t("find")}
          onSelect={(s) => {
            const next = spotOf(s);
            setError(null);
            setSpot(next);
            set("name", next.name);
          }}
        />
      )}
      <Field label={tl("name")} maxLength={120} {...form.bind("name")} onChangeText={(v) => set("name", v)} />
      <DateField label={t("date")} value={form.values.date} min="1900-01-01" max={last} optional onChange={(v) => set("date", v)} />
      <Field label={t("note")} multiline maxLength={4000} {...form.bind("note")} onChangeText={(v) => set("note", v)} />
      <View style={{ gap: 10 }}>
        <T size="sm">{t("photos")}</T>
        {shots.length > 0 && (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {shots.map((s, i) => (
              <View key={s.key} style={{ width: 92, height: 92, borderRadius: 12, overflow: "hidden", backgroundColor: c.chip }}>
                <Image source={s.uri ?? ("path" in s.photo ? links[s.photo.path] : undefined)} accessibilityLabel={t("photo", { number: i + 1 })} contentFit="cover" style={{ width: 92, height: 92 }} />
                <IconButton
                  icon="close"
                  size={34}
                  solid={false}
                  color="#fff"
                  label={t("removePhoto", { number: i + 1 })}
                  onPress={() => {
                    onChange();
                    setShots((all) => all.filter((x) => x.key !== s.key));
                  }}
                  style={{ position: "absolute", top: 4, end: 4, backgroundColor: "rgba(5,11,28,.75)" }}
                />
              </View>
            ))}
          </View>
        )}
        <Button kind="outline" icon="plus" title={t("addPhotos")} busy={reading} disabled={shots.length >= MAX_PHOTOS} onPress={choose} style={{ alignSelf: "flex-start" }} />
        <T size="sm" tone="muted">
          {t("photosHint", { count: MAX_PHOTOS })}
        </T>
      </View>
      {error && <Notice tone="error">{t(`errors.${error}` as "errors.unknown", { count: error === "photo_limit" ? room : MAX_PHOTOS })}</Notice>}
      {error === "photo_limit" && !pro && (
        <Button
          kind="plain"
          title={t("getPro")}
          onPress={() => {
            onCancel();
            router.push("/pro");
          }}
          style={{ alignSelf: "flex-start" }}
        />
      )}
      <View style={{ flexDirection: "row", gap: 12 }}>
        <Button grow title={t("save")} busy={busy} disabled={reading} onPress={save} />
        <Button grow kind="outline" title={tl("cancel")} onPress={onCancel} />
      </View>
    </>
  );
}

function VisitView({ visit, onEdit, onClose }: { visit: Visit; onEdit(): void; onClose(): void }) {
  const t = useTranslations("visits");
  const tl = useTranslations("lists");
  const tp = useTranslations("panel");
  const format = useFormat();
  const geo = useGeo();
  const c = useColors();
  const { links } = useVisits();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => void openVisit(visit), [visit]);
  const place = visit.place ? geo.place(visit.place) : undefined;
  return (
    <>
      {visit.visited_on && <T tone="muted">{format.date(noon(visit.visited_on))}</T>}
      {visit.note ? <T selectable>{visit.note}</T> : null}
      {visit.photos.length > 0 ? (
        <View style={{ gap: 10 }}>
          {visit.photos.map((p, i) => (
            <View key={p.path} style={{ borderRadius: 14, overflow: "hidden", backgroundColor: c.chip, aspectRatio: p.w / p.h }}>
              {links[p.path] && <Image source={{ uri: links[p.path], cacheKey: p.path }} accessibilityLabel={t("photo", { number: i + 1 })} contentFit="contain" transition={150} onError={() => void renewLinks(visit)} style={{ flex: 1 }} />}
            </View>
          ))}
        </View>
      ) : (
        <PinMap visits={[visit]} label={visit.name} height={300} />
      )}
      {error && <Notice tone="error">{t(`errors.${error}` as "errors.unknown", { count: 0 })}</Notice>}
      {asking ? (
        <View style={{ gap: 12 }}>
          <T weight={500}>{t("deleteTitle")}</T>
          <T tone="muted">{t("deleteBody")}</T>
          <View style={{ flexDirection: "row", gap: 12 }}>
            <Button
              grow
              kind="danger"
              title={t("confirm")}
              busy={busy}
              onPress={async () => {
                setBusy(true);
                const failed = await removeVisit(visit);
                setBusy(false);
                if (failed) setError(failed);
                else onClose();
              }}
            />
            <Button grow kind="outline" title={tl("cancel")} onPress={() => setAsking(false)} />
          </View>
        </View>
      ) : (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
          <Button title={t("edit")} onPress={onEdit} />
          <Button
            kind="outline"
            icon="globe"
            title={tp("openGlobe")}
            onPress={() => {
              onClose();
              showOnGlobe(place ? { kind: "place", place } : { kind: "point", lat: visit.latitude, lng: visit.longitude });
            }}
          />
          <Button kind="plain" title={tl("delete")} onPress={() => setAsking(true)} style={{ paddingHorizontal: 12 }} />
        </View>
      )}
    </>
  );
}

/** An entry on its own sheet: shown, or as a form. spot: begins a new one there. */
export function VisitSheet({ id, spot, onClose }: { id?: string; spot?: Spot; onClose(): void }) {
  const t = useTranslations("visits");
  const { visits, missing, failed, reload } = useVisits();
  const [shown, setShown] = useState(id);
  const [editing, setEditing] = useState(!id);
  const [changed, setChanged] = useState(false);
  const visit = visits?.find((v) => v.id === shown);
  return (
    <Sheet title={editing ? t(visit ? "editTitle" : "addTitle") : (visit?.name ?? "")} keep={changed} onClose={onClose}>
      {failed ? (
        <LoadFailed words={t("loadFailed")} onRetry={reload} />
      ) : missing ? (
        <T>{t("notReady")}</T>
      ) : !visits ? (
        <Skeleton style={{ height: 200, borderRadius: 16 }} />
      ) : editing ? (
        <VisitForm
          visit={visit}
          spot={spot}
          onChange={() => setChanged(true)}
          onCancel={onClose}
          onSaved={(v) => {
            setChanged(false);
            setShown(v.id);
            setEditing(false);
          }}
        />
      ) : (
        visit && <VisitView visit={visit} onEdit={() => setEditing(true)} onClose={onClose} />
      )}
    </Sheet>
  );
}

function VisitCard({ visit, src, onOpen }: { visit: Visit; src?: string; onOpen(): void }) {
  const t = useTranslations("visits");
  const c = useColors();
  const format = useFormat();
  const cover = visit.photos[0];
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={visit.name} onPress={onOpen} style={({ pressed }) => ({ flexDirection: "row", gap: 14, opacity: pressed ? 0.8 : 1 })}>
      <View style={{ width: 104, height: 104, borderRadius: 16, overflow: "hidden", backgroundColor: c.chip, alignItems: "center", justifyContent: "center" }}>
        {cover ? src && <Image source={{ uri: src, cacheKey: cover.path }} contentFit="cover" transition={150} onError={() => void renewLinks()} style={{ width: 104, height: 104 }} /> : <Icon name="pin" size={30} color={c.good} />}
      </View>
      <View style={{ flex: 1, justifyContent: "center" }}>
        <T weight={500}>{visit.name}</T>
        {visit.visited_on && (
          <T size="sm" tone="muted">
            {format.date(noon(visit.visited_on))}
          </T>
        )}
        {visit.photos.length > 0 && (
          <T size="sm" tone="muted">
            {t("photoCount", { count: visit.photos.length })}
          </T>
        )}
        {visit.note ? (
          <T size="sm" numberOfLines={2}>
            {visit.note}
          </T>
        ) : null}
      </View>
    </Pressable>
  );
}

/** "Places I’ve been": the travel journal of the signed-in person, seen by nobody else */
export function Journal() {
  const t = useTranslations("visits");
  const account = useAccount();
  const { visits, failed, missing, links, reload } = useVisits();
  const [open, setOpen] = useState<{ id?: string } | null>(null);
  const [all, setAll] = useState(false);
  return (
    <View style={{ gap: 14 }}>
      <View>
        <H size="xl">{t("title")}</H>
        <T tone="muted">{t(account === null ? "loginBody" : "body")}</T>
      </View>
      {account === null ? null : failed ? (
        <LoadFailed words={t("loadFailed")} onRetry={reload} />
      ) : missing ? (
        <T>{t("notReady")}</T>
      ) : (
        <>
          <Button icon="plus" title={t("add")} disabled={!visits} onPress={() => setOpen({})} style={{ alignSelf: "flex-start" }} />
          {!visits && <Skeleton style={{ height: 104, borderRadius: 16 }} />}
          {visits && visits.length > 1 && <PinMap visits={visits} label={`${t("map")}: ${visits.slice(0, 20).map((v) => v.name).join(", ")}`} />}
          {visits?.slice(0, all ? undefined : FIRST).map((v) => (
            <VisitCard key={v.id} visit={v} src={links[v.photos[0]?.path]} onOpen={() => setOpen({ id: v.id })} />
          ))}
          {!all && visits && visits.length > FIRST && <Button kind="outline" title={t("all", { count: visits.length })} onPress={() => setAll(true)} style={{ alignSelf: "flex-start" }} />}
        </>
      )}
      {open && <VisitSheet id={open.id} onClose={() => setOpen(null)} />}
    </View>
  );
}
