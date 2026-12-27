"use client";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Icon, type IconName } from "@/components/ui/icons";

export function ControlButton({ icon, label, onClick }: { icon: IconName; label: string; onClick(): void }) {
  return (
    <button className="tooltip tooltip-left grid size-11 cursor-pointer place-items-center hover:bg-base-300 rtl:tooltip-right" data-tip={label} aria-label={label} onClick={onClick}>
      <Icon name={icon} />
    </button>
  );
}

export function GlobeControls({ onZoom, onHome, children }: { onZoom(factor: number): void; onHome(): void; children?: ReactNode }) {
  const t = useTranslations("globe");
  return (
    <div className="pointer-events-auto flex flex-col rounded-full border border-base-300 bg-base-200/90 [&>*:first-child]:rounded-t-full [&>*:last-child]:rounded-b-full">
      <ControlButton icon="plus" label={t("zoomIn")} onClick={() => onZoom(0.5)} />
      <ControlButton icon="minus" label={t("zoomOut")} onClick={() => onZoom(2)} />
      <ControlButton icon="home" label={t("reset")} onClick={onHome} />
      {children}
    </div>
  );
}
