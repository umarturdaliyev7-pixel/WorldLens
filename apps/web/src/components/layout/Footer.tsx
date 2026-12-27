import { useTranslations } from "next-intl";
import { Logo } from "@/components/ui/icons";
import { Link } from "@/i18n/navigation";

const SOURCES = [
  ["NASA GIBS: Blue Marble, Earth at Night 2012", "https://earthdata.nasa.gov/gibs"],
  ["Sentinel-2 cloudless 2016 by EOX (CC BY 4.0, contains modified Copernicus Sentinel data 2016 & 2017)", "https://s2maps.eu"],
  ["Solar System Scope, clouds and relief (CC BY 4.0)", "https://www.solarsystemscope.com/textures/"],
  ["Home photo: “Winter” by Moyan Brenn (CC BY 2.0), cropped and darkened", "https://commons.wikimedia.org/wiki/File:Winter_(6938288957).jpg"],
  ["CesiumJS", "https://cesium.com/platform/cesiumjs/"],
  ["Wikipedia (CC BY-SA 4.0)", "https://www.wikipedia.org"],
  ["Wikidata (CC0)", "https://www.wikidata.org"],
  ["Wikimedia Commons", "https://commons.wikimedia.org"],
  ["Natural Earth", "https://www.naturalearthdata.com"],
  ["mledoze/countries (ODbL)", "https://github.com/mledoze/countries"],
  ["Exchange Rate API", "https://www.exchangerate-api.com"],
] as const;

export function Footer() {
  const t = useTranslations("footer");
  return (
    <footer className="mt-24 border-t border-base-300 py-10 text-sm text-muted">
      <div className="page grid gap-8 md:grid-cols-[auto_1fr] md:gap-16">
        <Logo className="self-start text-base-content" />
        <div>
          <h2 className="font-medium text-base-content">{t("sources")}</h2>
          <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1" dir="ltr">
            {SOURCES.map(([name, href]) => (
              <li key={href}>
                <a href={href} target="_blank" rel="noreferrer" className="inline-block py-1 hover:text-base-content hover:underline">
                  {name}
                </a>
              </li>
            ))}
          </ul>
          <p className="mt-4 max-w-prose">{t("borders")}</p>
          <nav className="mt-6 flex flex-wrap gap-x-5">
            {(["privacy", "terms"] as const).map((page) => (
              <Link key={page} href={`/${page}`} className="inline-block py-1 text-base-content hover:underline">
                {t(page)}
              </Link>
            ))}
          </nav>
        </div>
      </div>
    </footer>
  );
}
