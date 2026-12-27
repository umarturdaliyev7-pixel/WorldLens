"use client";
import { useEffect } from "react";
import { reportError } from "@/lib/report-error";

/** Sends errors that nobody handled to our own server, where the admin panel shows them. */
export function ErrorReporter() {
  useEffect(() => {
    const error = (e: ErrorEvent) => reportError(e.error ?? e.message, e.filename);
    const rejection = (e: PromiseRejectionEvent) => reportError(e.reason);
    addEventListener("error", error);
    addEventListener("unhandledrejection", rejection);
    return () => {
      removeEventListener("error", error);
      removeEventListener("unhandledrejection", rejection);
    };
  }, []);
  return null;
}
