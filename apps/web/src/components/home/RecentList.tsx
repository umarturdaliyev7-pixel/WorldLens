"use client";
import { useTranslations } from "next-intl";
import { Flag } from "@/components/ui/Flag";
import { Link } from "@/i18n/navigation";
import { recent } from "@/lib/store";
import { useGeo } from "@/lib/use-geo";

export function RecentList({ limit = 12, clearable }: { limit?: number; clearable?: boolean }) {
  const t = useTranslations();
  const keys = recent.use();
  const { geo } = useGeo(keys.length > 0);
  if (!keys.length) return <p className="mt-3 text-muted">{t("home.recentEmpty")}</p>;
  if (!geo) return <div className="skeleton mt-4 h-14 w-full" aria-hidden />;
  const items = keys.slice(0, limit).flatMap((key) => {
    const id = key.slice(2);
    if (key.startsWith("c:")) {
      const c = geo.countries.find((x) => x.id === id);
      return c ? [{ key, href: `/explore?country=${id}`, name: c.name, flag: c.id }] : [];
    }
    const p = geo.places.find((x) => x.id === id);
    return p ? [{ key, href: `/explore?place=${id}`, name: p.name, flag: p.country }] : [];
  });
  return (
    <>
      <ul className="mt-4 flex flex-wrap gap-2">
        {items.map((i) => (
          <li key={i.key}>
            <Link href={i.href} className="flex min-h-11 items-center gap-2.5 rounded-full border border-base-300 ps-3 pe-4 hover:bg-base-200">
              <Flag code={i.flag} />
              {i.name}
            </Link>
          </li>
        ))}
      </ul>
      {clearable && (
        <button className="btn btn-ghost mt-4 font-normal" onClick={() => recent.set(() => [])}>
          {t("trips.clear")}
        </button>
      )}
    </>
  );
}
