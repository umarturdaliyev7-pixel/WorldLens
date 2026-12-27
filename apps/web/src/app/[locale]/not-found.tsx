import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";

export default function NotFound() {
  const t = useTranslations("notFound");
  return (
    <div className="page pt-10 pb-24">
      <h1 className="page-title">{t("title")}</h1>
      <p className="mt-4 text-lg text-muted">{t("body")}</p>
      <Link href="/" className="btn btn-primary mt-8 h-12 px-6 text-base font-medium">
        {t("home")}
      </Link>
    </div>
  );
}
