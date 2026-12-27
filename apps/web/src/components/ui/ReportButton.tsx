"use client";
import dynamic from "next/dynamic";
import { useState } from "react";
import type { ReportType } from "@/lib/community";
import { useMember } from "@/lib/use-member";
import { Icon } from "./icons";

const ReportDialog = dynamic(() => import("./ReportDialog").then((m) => m.ReportDialog), { ssr: false });

/** A quiet button that opens the report form. */
export function ReportButton({ type, target, name, label, short, className = "" }: { type: ReportType; target: string; name?: string; label: string; short?: boolean; className?: string }) {
  const { known, ask } = useMember();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        disabled={!known}
        aria-label={short ? label : undefined}
        title={short ? label : undefined}
        className={`inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm text-muted hover:text-base-content hover:underline ${short ? "min-w-11 justify-center" : ""} ${className}`}
        onClick={() => ask(() => setOpen(true))}
      >
        <Icon name="flag" className="size-4" />
        {!short && label}
      </button>
      {open && <ReportDialog type={type} target={target} name={name} onClose={() => setOpen(false)} />}
    </>
  );
}
