export const CHART_BAR_TONES = [
  'text-primary',
  'text-secondary',
  'text-tertiary',
  'text-primary-container',
  'text-on-surface-variant',
] as const;

export function formatPercent(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

export function formatCompactNumber(value: number): string {
  return new Intl.NumberFormat('id-ID', {
    notation: 'compact',
    compactDisplay: 'short',
    maximumFractionDigits: 1,
  }).format(value);
}
