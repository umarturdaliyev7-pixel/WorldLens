"use client";
import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { Link } from "@/i18n/navigation";
import { reportError } from "@/lib/report-error";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset(): void }) {
  const t = useTranslations("error");
  // Errors with a digest happened on the server, which has already written them down.
  useEffect(() => {
    if (!error.digest) reportError(error);
  }, [error]);
  return (
    <div className="page pt-10 pb-24">
      <h1 className="page-title">{t("title")}</h1>
      <p className="mt-4 text-lg text-muted">{t("body")}</p>
      <div className="mt-8 flex flex-wrap gap-3">
        <button className="btn btn-primary h-12 px-6 text-base font-medium" onClick={reset}>
          {t("retry")}
        </button>
        <Link href="/" className="btn h-12 border-base-300 bg-transparent px-6 text-base font-normal">
          {t("home")}
        </Link>
      </div>
    </div>
  );
}
