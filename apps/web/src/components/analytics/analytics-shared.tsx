import { Link } from 'react-router-dom';
import { AlertCircle, BarChart3, RefreshCw } from 'lucide-react';
import type { TooltipProps } from 'recharts';
import { Button } from '@/components/ui/button';
import { formatCurrency } from '@/lib/utils';

export function AnalyticsTooltip({ active, payload, label }: TooltipProps<number, string>) {
  if (!active || !payload?.length) return null;

  return (
    <div className="rounded-lg bg-surface-container-lowest px-3 py-2 text-sm shadow-editorial">
      <p className="font-semibold text-on-surface">{label}</p>
      <div className="mt-1 space-y-0.5">
        {payload.map((entry) => {
          const isCurrency =
            entry.dataKey === 'revenue' ||
            entry.dataKey === 'projected' ||
            entry.name === 'Revenue' ||
            entry.name === 'Actual revenue' ||
            entry.name === 'Forecast';
          const numeric = Number(entry.value ?? 0);
          return (
            <p key={String(entry.dataKey)} className="text-on-surface-variant">
              {entry.name}:{' '}
              <span className="font-semibold text-on-surface">
                {isCurrency ? formatCurrency(numeric) : numeric.toLocaleString('id-ID')}
              </span>
            </p>
          );
        })}
      </div>
    </div>
  );
}

export function AnalyticsEmptyState({
  title = 'No data yet',
  description,
  actionHref,
  actionLabel,
}: {
  title?: string;
  description: string;
  actionHref?: string;
  actionLabel?: string;
}) {
  return (
    <div className="flex min-h-48 items-center justify-center rounded-xl bg-surface-container-low px-6 py-10 text-center">
      <div>
        <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-surface-container text-primary">
          <BarChart3 className="h-5 w-5" aria-hidden="true" />
        </div>
        <p className="text-sm font-semibold text-on-surface">{title}</p>
        <p className="mt-1 max-w-sm text-sm text-on-surface-variant">{description}</p>
        {actionHref && actionLabel && (
          <Button asChild size="sm" variant="secondary" className="mt-4">
            <Link to={actionHref}>{actionLabel}</Link>
          </Button>
        )}
      </div>
    </div>
  );
}

export function AnalyticsErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div className="flex flex-col items-start justify-between gap-4 rounded-xl bg-error/10 px-5 py-4 sm:flex-row sm:items-center">
      <div className="flex items-start gap-3">
        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-error" aria-hidden="true" />
        <div>
          <p className="text-sm font-semibold text-on-surface">Unable to load this section</p>
          <p className="mt-0.5 text-sm text-on-surface-variant">{message}</p>
        </div>
      </div>
      <Button size="sm" variant="secondary" onClick={onRetry}>
        <RefreshCw className="mr-2 h-3.5 w-3.5" aria-hidden="true" />
        Retry
      </Button>
    </div>
  );
}

export function AnalyticsSkeleton() {
  return (
    <div className="space-y-6" aria-label="Loading analytics">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((idx) => (
          <div
            key={idx}
            className="h-24 animate-pulse rounded-xl bg-surface-container"
          />
        ))}
      </div>
      <div className="space-y-3 rounded-xl bg-surface-container p-6">
        {[0, 1, 2, 3].map((idx) => (
          <div
            key={idx}
            className="h-20 animate-pulse rounded-xl bg-surface-container-low"
          />
        ))}
      </div>
    </div>
  );
}
