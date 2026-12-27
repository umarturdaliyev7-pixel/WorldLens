/** Decorative: the country name is always next to it. */
export function Flag({ code, className = "w-6" }: { code: string; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={`/flags/${code.toLowerCase()}.svg`} alt="" width={24} height={18} loading="lazy" className={`aspect-4/3 h-auto shrink-0 rounded-[3px] object-cover ${className}`} />;
}
