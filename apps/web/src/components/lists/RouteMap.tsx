import { useTranslations } from "next-intl";
import type { Leg } from "@worldlens/shared/roads";
import { routePicture } from "@worldlens/shared/tiles";
import type { LatLng } from "@/lib/coordinates";

const WIDTH = 480;
const HEIGHT = 360;

/**
 * Numbered stops on satellite tiles, joined in the order of the plan. A plain picture: no map engine is loaded for it.
 * roads: the way to each next stop; where there is none the line is straight and dashed.
 */
export function RouteMap({ stops, roads, className = "" }: { stops: (LatLng & { name: string })[]; roads?: (Leg | null | undefined)[]; className?: string }) {
  const t = useTranslations("lists");
  if (!stops.length) return null;
  const { tiles, size, stops: at, sure, guess } = routePicture(stops, roads, WIDTH, HEIGHT);

  return (
    <figure className={`relative overflow-hidden rounded-box bg-base-300 ${className}`} dir="ltr">
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={t("map")} className="block w-full">
        {tiles.map((t) => (
          <image key={t.key} href={t.url} x={t.x} y={t.y} width={size + 0.5} height={size + 0.5} />
        ))}
        <path d={sure + guess} fill="none" stroke="#050b1c" strokeOpacity={0.7} strokeWidth={6} strokeLinejoin="round" />
        <path d={sure} fill="none" className="stroke-primary" strokeWidth={2.5} strokeLinejoin="round" />
        <path d={guess} fill="none" className="stroke-primary" strokeWidth={2.5} strokeDasharray="7 6" />
        {/* The first stop is drawn last, so it is never hidden under the others. */}
        {at
          .map((p, i) => (
            <g key={i} transform={`translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`}>
              <title>{stops[i].name}</title>
              <circle r={13} className="fill-primary" stroke="#050b1c" strokeWidth={2} />
              <text textAnchor="middle" dy="0.35em" className="fill-primary-content text-[13px] font-medium">
                {i + 1}
              </text>
            </g>
          ))
          .reverse()}
      </svg>
      {/* The long list of sources of a road map goes under the picture, where it hides no stop. */}
      <figcaption className={`text-[11px] ${roads?.some(Boolean) ? "bg-base-200 px-3 py-2 text-muted" : "absolute end-1.5 bottom-1.5 rounded bg-[#050b1c]/75 px-1.5 py-0.5 text-white"}`}>
        <a className="hover:underline" href="https://s2maps.eu" target="_blank" rel="noreferrer">
          Sentinel-2 cloudless by EOX
        </a>
        {roads?.some(Boolean) && (
          <>
            {", "}
            <a className="hover:underline" href="https://www.geoapify.com/" target="_blank" rel="noreferrer">
              Powered by Geoapify
            </a>
            {", "}
            <a className="hover:underline" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
              © OpenStreetMap
            </a>
          </>
        )}
      </figcaption>
    </figure>
  );
}
