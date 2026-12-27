const STAR = "m12 2.800 2.850 5.900 6.500.900-4.720 4.550 1.140 6.450L12 17.500l-5.770 3.100 1.140-6.450L2.650 9.600l6.500-.900L12 2.800Z";
export const Star = ({ className = "size-4" }: { className?: string }) => (
  <svg aria-hidden viewBox="0 0 24 24" fill="currentColor" className={`shrink-0 ${className}`}>
    <path d={STAR} />
  </svg>
);

/** Five stars, filled as far as the number goes. label: the same in words */
export function Stars({ value, label, className = "size-4" }: { value: number; label: string; className?: string }) {
  const row = Array.from({ length: 5 }, (_, i) => <Star key={i} className={className} />);
  return (
    <span role="img" aria-label={label} className="relative inline-flex shrink-0">
      <span className="flex text-muted/35">{row}</span>
      <span className="absolute inset-y-0 start-0 flex overflow-hidden text-primary" style={{ width: `${(value / 5) * 100}%` }}>
        {row}
      </span>
    </span>
  );
}
