import { useEffect, useState, type ReactNode } from "react";
import { View } from "react-native";
import { CATEGORIES_OF, REVIEWS_PAGE, type PlaceReviews, type ReportType } from "@worldlens/shared/community";
import type { Place } from "@worldlens/shared/types";
import { deleteReview, loadReviews, saveReview, sendReport, useMember } from "@/lib/account";
import { useFormat } from "@/lib/format";
import { useTranslations } from "@/lib/i18n";
import { useColors } from "@/lib/theme";
import { Avatar } from "./Avatar";
import { Radios } from "./Radios";
import { Sheet } from "./Sheet";
import { Stars, StarsField } from "./Stars";
import { Button, Field, H, IconButton, Notice, Skeleton, T } from "./ui";

/** What members say about a place, and the way to add one's own review */
export function Reviews({ place }: { place: Place }) {
  const t = useTranslations("reviews");
  const c = useColors();
  const format = useFormat();
  const { known, member, ask } = useMember();
  const [data, setData] = useState<PlaceReviews | null | "failed">();
  const [version, setVersion] = useState(0);
  const [more, setMore] = useState<"idle" | "busy" | "end">("idle");
  const [writing, setWriting] = useState(false);
  const [reported, setReported] = useState<string | null>(null);

  useEffect(() => {
    if (!known) return;
    let live = true;
    loadReviews(place.id).then(
      (d) => {
        if (!live) return;
        setData(d);
        setMore(d && d.items.length < REVIEWS_PAGE ? "end" : "idle");
      },
      () => live && setData("failed"),
    );
    return () => {
      live = false;
    };
  }, [place.id, known, member, version]);

  if (data === null) return null;
  if (data === undefined)
    return (
      <View style={{ gap: 8 }}>
        <Skeleton style={{ width: "34%", height: 20 }} />
        <Skeleton style={{ width: "66%" }} />
      </View>
    );
  if (data === "failed")
    return (
      <T size="sm" tone="muted">
        {t("failed")}
      </T>
    );

  const words = (rating: number) => t("stars", { rating: format.number(rating, 1) });
  const line = (r: { rating: number; body: string | null; at: string }, extra?: ReactNode) => (
    <>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginTop: 4 }}>
        <Stars value={r.rating} label={words(r.rating)} />
        <T size="sm" tone="muted">
          {format.date(r.at, { day: "numeric", month: "short", year: "numeric" })}
        </T>
        {extra}
      </View>
      {r.body ? <T style={{ marginTop: 6 }}>{r.body}</T> : null}
    </>
  );
  const loadMore = async () => {
    setMore("busy");
    try {
      const next = (await loadReviews(place.id, data.items.length))?.items ?? [];
      setData({ ...data, items: [...data.items, ...next.filter((n) => !data.items.some((i) => i.id === n.id))] });
      setMore(next.length < REVIEWS_PAGE ? "end" : "idle");
    } catch {
      setMore("idle");
    }
  };

  return (
    <View>
      <H size="md">{t("title")}</H>
      {data.count > 0 ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginTop: 4 }}>
          <T size="xl">{format.number(data.average, 1)}</T>
          <Stars value={data.average} label={words(data.average)} size={20} />
          <T size="sm" tone="muted">
            {t("count", { count: data.count })}
          </T>
        </View>
      ) : (
        !data.mine && (
          <T size="sm" tone="muted" style={{ marginTop: 4 }}>
            {t("none")}
          </T>
        )
      )}
      {data.mine && (
        <View style={{ marginTop: 12, borderWidth: 1, borderColor: c.line, borderRadius: 14, padding: 14 }}>
          <T size="sm" weight={500}>
            {t("yours")}
          </T>
          {line(data.mine)}
          {data.mine.hidden && (
            <T size="sm" tone="error" style={{ marginTop: 8 }}>
              {t("hidden")}
            </T>
          )}
        </View>
      )}
      <Button kind="outline" title={data.mine ? t("edit") : t("write")} onPress={() => ask(() => setWriting(true))} style={{ marginTop: 12, alignSelf: "flex-start" }} />
      {data.items.map((r) => (
        <View key={r.id} style={{ borderTopWidth: 1, borderColor: c.line, paddingVertical: 12, marginTop: r === data.items[0] ? 12 : 0 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Avatar account={r} size={28} />
            <T style={{ flex: 1 }} numberOfLines={1}>
              {r.name}
            </T>
            <IconButton icon="flag" size={36} solid={false} color={c.muted} label={t("report")} onPress={() => ask(() => setReported(r.id))} />
          </View>
          {line(r)}
        </View>
      ))}
      {more !== "end" && data.items.length > 0 && data.items.length < data.count && <Button kind="plain" title={t("more")} busy={more === "busy"} onPress={loadMore} style={{ alignSelf: "flex-start" }} />}
      {writing && (
        <ReviewForm
          place={place}
          mine={data.mine}
          onClose={() => setWriting(false)}
          onSaved={() => {
            setWriting(false);
            setVersion(version + 1);
          }}
        />
      )}
      {reported && <ReportSheet type="review" target={reported} onClose={() => setReported(null)} />}
    </View>
  );
}

function ReviewForm({ place, mine, onClose, onSaved }: { place: Place; mine: PlaceReviews["mine"]; onClose(): void; onSaved(): void }) {
  const t = useTranslations("reviews");
  const tr = useTranslations("report");
  const [rating, setRating] = useState(mine?.rating ?? 0);
  const [body, setBody] = useState(mine?.body ?? "");
  const [busy, setBusy] = useState<"save" | "delete" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(what: "save" | "delete", work: () => Promise<string | null>) {
    setBusy(what);
    setError(null);
    const failed = await work();
    setBusy(null);
    if (failed) setError(tr(`errors.${failed}` as "errors.unknown"));
    else onSaved();
  }
  return (
    <Sheet title={place.name} onClose={onClose}>
      {error && <Notice tone="error">{error}</Notice>}
      <View>
        <T size="sm">{t("rate")}</T>
        <StarsField
          label={t("rate")}
          value={rating}
          onChange={(n) => {
            setRating(n);
            setError(null);
          }}
        />
      </View>
      <Field label={t("text")} multiline maxLength={2000} value={body} onChangeText={setBody} />
      <Button title={t("publish")} busy={busy === "save"} disabled={Boolean(busy)} onPress={() => (rating ? run("save", () => saveReview(place.id, rating, body)) : setError(t("chooseStars")))} />
      {mine && <Button kind="danger" title={t("delete")} busy={busy === "delete"} disabled={Boolean(busy)} onPress={() => run("delete", () => deleteReview(mine.id))} />}
    </Sheet>
  );
}

/** Tells the moderators about a review, a place or a shared list. */
export function ReportSheet({ type, target, name = "", onClose }: { type: ReportType; target: string; name?: string; onClose(): void }) {
  const t = useTranslations("report");
  const [category, setCategory] = useState("");
  const [note, setNote] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);
  const send = async () => {
    if (!category) return setError("choose");
    setState("busy");
    setError(null);
    const failed = await sendReport(type, target, category, note);
    setError(failed);
    setState(failed ? "idle" : "sent");
  };
  return (
    <Sheet title={t(`titles.${type}`, { name })} onClose={onClose}>
      {state === "sent" ? (
        <Notice tone="good">{t("sent")}</Notice>
      ) : (
        <>
          {error && <Notice tone="error">{t(`errors.${error}` as "errors.unknown")}</Notice>}
          <Radios
            label={t("what")}
            value={category}
            options={CATEGORIES_OF[type].map((value) => ({ value, title: t(`categories.${value}`) }))}
            onChange={(v) => {
              setCategory(v);
              setError(null);
            }}
          />
          <Field label={t("note")} multiline maxLength={1000} value={note} onChangeText={setNote} />
          <Button title={t("send")} busy={state === "busy"} onPress={send} />
        </>
      )}
    </Sheet>
  );
}
