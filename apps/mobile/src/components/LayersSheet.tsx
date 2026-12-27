import { router } from "expo-router";
import { useEffect } from "react";
import { View } from "react-native";
import type { MapLayer } from "@/gl/globe";
import { useTranslations } from "@/lib/i18n";
import { KINDS, type Kind, type ProLayers } from "@/lib/pro-layers";
import { DateField } from "./DateField";
import { LoadFailed } from "./lists";
import { Radios } from "./Radios";
import { Sheet } from "./Sheet";
import { Button, H, Skeleton, T } from "./ui";

const LAYERS: MapLayer[] = ["satellite", "daynight", "night"];

export function LayersSheet({ layer, extra, onLayer, onClose }: { layer: MapLayer; extra: ProLayers; onLayer(layer: MapLayer): void; onClose(): void }) {
  const t = useTranslations();
  const { answer, kind, date, load, show } = extra;
  // The plan may have changed since the last time, for example after logging in.
  useEffect(load, [load]);
  return (
    <Sheet title={t("globe.layers")} onClose={onClose}>
      <Radios label={t("globe.layers")} value={layer} options={LAYERS.map((value) => ({ value, title: t(`globe.${value}`) }))} onChange={onLayer} />
      <View style={{ gap: 10 }}>
        <H size="md">{t("proLayers.title")}</H>
        {answer === null && <Skeleton style={{ height: 150 }} />}
        {answer === "failed" && <LoadFailed words={t("proLayers.failed")} onRetry={load} />}
        {answer === "locked" && (
          <>
            <T tone="muted">{t("proLayers.locked")}</T>
            <Button
              title={t("home.proCta")}
              onPress={() => {
                onClose();
                router.push("/pro");
              }}
              style={{ alignSelf: "flex-start" }}
            />
          </>
        )}
        {answer && typeof answer === "object" && (
          <>
            <Radios label={t("proLayers.title")} hideLabel value={kind ?? "none"} options={(["none", ...KINDS] as const).map((value) => ({ value, title: t(`proLayers.${value}`) }))} onChange={(v) => show(v === "none" ? null : (v as Kind), date)} />
            {kind && <DateField label={t("proLayers.date")} value={date} min={answer.first} max={answer.last} onChange={(d) => show(kind, d)} />}
            <T size="sm" tone="muted">
              {t("proLayers.note")}
            </T>
          </>
        )}
      </View>
    </Sheet>
  );
}
