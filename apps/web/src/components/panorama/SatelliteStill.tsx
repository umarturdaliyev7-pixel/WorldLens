import { SATELLITE, tileAt, tileUrl } from "@worldlens/shared/tiles";
import { Icon } from "@/components/ui/icons";

export { tileAt };

const ZOOM = 14;
const TILE = 256;

/** The spot from above, as plain image tiles: no map engine needed. Never shown together with Google imagery. */
export function SatelliteStill({ lat, lng, alt, className = "" }: { lat: number; lng: number; alt: string; className?: string }) {
  const { x, y } = tileAt(lat, lng);
  const n = 2 ** ZOOM;
  const tiles = [];
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -3; dx <= 3; dx++) {
      const row = Math.floor(y) + dy;
      if (row < 0 || row >= n) continue;
      const col = (((Math.floor(x) + dx) % n) + n) % n;
      const left = (Math.floor(x) + dx - x) * TILE;
      const top = (row - y) * TILE;
      tiles.push(
        // Tiles come straight from the map server; next/image would only add a detour.
        // eslint-disable-next-line @next/next/no-img-element
        <img key={`${dx},${dy}`} src={tileUrl(SATELLITE, ZOOM, row, col)} alt="" width={TILE} height={TILE} className="absolute max-w-none" style={{ left: `calc(50% + ${left}px)`, top: `calc(50% + ${top}px)` }} />,
      );
    }
  }
  return (
    <figure role="img" aria-label={alt} className={`relative overflow-hidden bg-base-300 ${className}`} dir="ltr">
      {tiles}
      <Icon name="pin" className="absolute start-1/2 top-1/2 size-9 -translate-x-1/2 -translate-y-full text-primary drop-shadow-[0_1px_3px_#000]" />
      <figcaption className="absolute end-1.5 bottom-1.5 rounded bg-[#050b1c]/75 px-1.5 py-0.5 text-[11px] text-white">
        <a className="hover:underline" href="https://s2maps.eu" target="_blank" rel="noreferrer">
          Sentinel-2 cloudless by EOX
        </a>
      </figcaption>
    </figure>
  );
}
