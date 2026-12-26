import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { get } from '@/lib/api';
import { cn, formatCurrency } from '@/lib/utils';
import {
  AnalyticsEmptyState,
  AnalyticsErrorState,
  AnalyticsSkeleton,
  AnalyticsTooltip,
} from './analytics-shared';
import { formatCompactNumber } from './analytics-utils';

interface ForecastData {
  historyMonths: number;
  forecastMonths: number;
  rSquared: number;
  historical: { label: string; revenue: number }[];
  forecast: { label: string; projected: number }[];
}

interface ForecastPanelProps {
  refreshNonce: number;
}

export function ForecastPanel({ refreshNonce }: ForecastPanelProps) {
  const [data, setData] = useState<ForecastData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [retryNonce, setRetryNonce] = useState(0);
  const requestIdRef = useRef(0);

  const loadForecast = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setIsLoading(true);
    setError('');
    const res = await get<ForecastData>('/analytics/forecast');
    if (requestId !== requestIdRef.current) return;

    if (res.success && res.data) {
      setData(res.data);
    } else {
      setError(res.error || 'Could not load revenue forecast.');
    }
    setIsLoading(false);
  }, []);

  useEffect(() => {
    loadForecast();
  }, [loadForecast, refreshNonce, retryNonce]);

  const combined = useMemo(() => {
    if (!data) return [];
    return [
      ...data.historical.map((h) => ({
        label: h.label,
        revenue: h.revenue,
        projected: undefined as number | undefined,
      })),
      ...data.forecast.map((f) => ({
        label: f.label,
        revenue: undefined as number | undefined,
        projected: f.projected,
      })),
    ];
  }, [data]);

  if (isLoading && !data) return <AnalyticsSkeleton />;
  if (error && !data) {
    return <AnalyticsErrorState message={error} onRetry={() => setRetryNonce((n) => n + 1)} />;
  }
  if (!data) {
    return <AnalyticsEmptyState description="Close won deals to generate a revenue forecast." />;
  }

  const confidenceLabel =
    data.rSquared >= 0.75
      ? 'High confidence'
      : data.rSquared >= 0.4
        ? 'Moderate confidence'
        : 'Low confidence (limited history)';

  const confidenceTone =
    data.rSquared >= 0.75
      ? 'text-primary'
      : data.rSquared >= 0.4
        ? 'text-tertiary'
        : 'text-error';

  return (
    <div className={cn('space-y-6 transition-opacity', isLoading && 'opacity-75')} aria-busy={isLoading}>
      {error && (
        <AnalyticsErrorState message={error} onRetry={() => setRetryNonce((n) => n + 1)} />
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        {data.forecast.map((entry) => (
          <div key={entry.label} className="rounded-xl bg-primary/10 px-5 py-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-on-surface-variant">
              {entry.label} projection
            </p>
            <p className="mt-2 text-2xl font-bold text-primary">
              {formatCurrency(entry.projected)}
            </p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-on-surface-variant">Model fit (R²):</span>
        <span className={cn('font-semibold', confidenceTone)}>
          {(data.rSquared * 100).toFixed(1)}% — {confidenceLabel}
        </span>
      </div>

      <Card>
        <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle className="text-base text-on-surface">
            Revenue history and 3-month forecast
          </CardTitle>
          <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-on-surface">
            <span className="inline-flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-secondary" aria-hidden="true" />
              Actual revenue
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="h-0.5 w-4 border-t-2 border-dashed border-primary" aria-hidden="true" />
              Forecast
            </span>
          </div>
        </CardHeader>
        <CardContent>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={combined} margin={{ left: 0, right: 24, top: 12 }}>
                <CartesianGrid className="stroke-outline-variant/50" vertical={false} />
                <XAxis
                  dataKey="label"
                  className="text-xs text-on-surface-variant"
                  tick={{ fill: 'currentColor', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  className="text-xs text-on-surface-variant"
                  tick={{ fill: 'currentColor', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v: number) => formatCompactNumber(v)}
                />
                <Tooltip content={<AnalyticsTooltip />} />
                <Line
                  type="monotone"
                  dataKey="revenue"
                  name="Actual revenue"
                  stroke="currentColor"
                  className="text-secondary"
                  strokeWidth={3}
                  dot={{ r: 4, fill: 'currentColor', strokeWidth: 0 }}
                  activeDot={{ r: 6, fill: 'currentColor' }}
                  connectNulls={false}
                />
                <Line
                  type="monotone"
                  dataKey="projected"
                  name="Forecast"
                  stroke="currentColor"
                  className="text-primary"
                  strokeWidth={2}
                  strokeDasharray="6 3"
                  dot={{ r: 4, fill: 'currentColor', strokeWidth: 0 }}
                  activeDot={{ r: 6, fill: 'currentColor' }}
                  connectNulls={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>

      <p className="text-xs text-on-surface-variant">
        Linear regression over the last {data.historyMonths} months of closed-won revenue. Indicative only.
      </p>
    </div>
  );
}
