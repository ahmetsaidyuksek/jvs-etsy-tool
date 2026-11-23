/** Kucuk trend cizgisi (SVG; renk currentColor). Hepsi 0 ise duz cizgi. */
export function Sparkline({ values, width = 96, height = 24, title }: { values: readonly number[]; width?: number; height?: number; title?: string }) {
  if (values.length < 2) return null;
  const max = Math.max(1, ...values);
  const step = width / (values.length - 1);
  const pad = 2;
  const pts = values.map((v, i) => `${(i * step).toFixed(1)},${(height - pad - (v / max) * (height - pad * 2)).toFixed(1)}`);
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="text-primary" role="img" aria-label={title}>
      {title ? <title>{title}</title> : null}
      <polyline points={pts.join(" ")} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}
