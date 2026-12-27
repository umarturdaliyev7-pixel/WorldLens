import { routePicture } from "@worldlens/shared/tiles";
import type { Visit } from "@/lib/visits";

const HEIGHT = 420;

/** Dots on satellite tiles, for all places of a journal or for one. A plain picture: no map engine is loaded for it. */
export function PinMap({ visits, label, onPick, width = 960, className = "" }: { visits: Visit[]; label?: string; onPick?(v: Visit): void; width?: number; className?: string }) {
  // From west to east, so the picture never goes around the world twice
  const sorted = [...visits].sort((a, b) => a.longitude - b.longitude);
  const { tiles, size, stops } = routePicture(sorted.map((v) => ({ lat: v.latitude, lng: v.longitude })), undefined, width, HEIGHT);
  return (
    <figure className={`relative overflow-hidden bg-base-300 ${className}`} dir="ltr">
      <svg viewBox={`0 0 ${width} ${HEIGHT}`} role={label ? "img" : undefined} aria-label={label} aria-hidden={!label} preserveAspectRatio="xMidYMid slice" className="block size-full">
        {tiles.map((t) => (
          <image key={t.key} href={t.url} x={t.x} y={t.y} width={size + 0.5} height={size + 0.5} />
        ))}
        {stops.map((p, i) => (
          <g key={sorted[i].id} transform={`translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`} className={onPick && "cursor-pointer"} onClick={onPick && (() => onPick(sorted[i]))}>
            <title>{sorted[i].name}</title>
            <circle r={16} fill="transparent" />
            <circle r={8} fill="#7ee0c3" stroke="#050b1c" strokeWidth={2.5} />
          </g>
        ))}
      </svg>
      <figcaption className="absolute end-1.5 bottom-1.5 z-10 rounded bg-[#050b1c]/75 px-1.5 py-0.5 text-[11px] text-white">
        <a className="hover:underline" href="https://s2maps.eu" target="_blank" rel="noreferrer">
          Sentinel-2 cloudless by EOX
        </a>
      </figcaption>
    </figure>
  );
}
