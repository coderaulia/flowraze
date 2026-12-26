import { useCallback, useEffect, useRef, useState } from 'react';
import { Clock } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { get } from '@/lib/api';
import type { DealLabelForms } from '@/lib/crm-links';
import { cn } from '@/lib/utils';
import type { AnalyticsRange } from '@/types/crm-views';
import {
  AnalyticsEmptyState,
  AnalyticsErrorState,
  AnalyticsSkeleton,
} from './analytics-shared';

interface VelocityRow {
  source: string;
  leads: number;
  qualified: number;
  avgDaysToFirstDeal: number | null;
  won: number;
  avgDaysToWin: number | null;
}

interface VelocityData {
  range: AnalyticsRange;
  sources: VelocityRow[];
}

interface VelocityPanelProps {
  range: AnalyticsRange;
  refreshNonce: number;
  dealLabel: DealLabelForms;
}

export function VelocityPanel({ range, refreshNonce, dealLabel }: VelocityPanelProps) {
  const [data, setData] = useState<VelocityData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [retryNonce, setRetryNonce] = useState(0);
  const requestIdRef = useRef(0);

  const loadVelocity = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setIsLoading(true);
    setError('');
    const res = await get<VelocityData>(`/analytics/lead-velocity?range=${range}`);
    if (requestId !== requestIdRef.current) return;

    if (res.success && res.data) {
      setData(res.data);
    } else {
      setError(res.error || 'Could not load lead velocity.');
    }
    setIsLoading(false);
  }, [range]);

  useEffect(() => {
    loadVelocity();
  }, [loadVelocity, refreshNonce, retryNonce]);

  if (isLoading && !data) return <AnalyticsSkeleton />;
  if (error && !data) {
    return <AnalyticsErrorState message={error} onRetry={() => setRetryNonce((n) => n + 1)} />;
  }
  if (!data || data.sources.length === 0) {
    return (
      <AnalyticsEmptyState
        description={`Link leads to ${dealLabel.pluralLower} to measure how quickly each source converts.`}
      />
    );
  }

  return (
    <div className={cn('space-y-4 transition-opacity', isLoading && 'opacity-75')} aria-busy={isLoading}>
      {error && (
        <AnalyticsErrorState message={error} onRetry={() => setRetryNonce((n) => n + 1)} />
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base text-on-surface">Lead velocity by source</CardTitle>
          <p className="text-sm text-on-surface-variant">
            Average days from lead creation to first {dealLabel.singularLower}, and to closed won.
          </p>
        </CardHeader>
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="bg-surface-container-low text-left">
                {[
                  'Source',
                  'Leads',
                  'Qualified',
                  `Avg days to ${dealLabel.singularLower}`,
                  'Won',
                  'Avg days to win',
                ].map((heading) => (
                  <th
                    key={heading}
                    className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-on-surface-variant"
                  >
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.sources.map((row, idx) => (
                <tr
                  key={row.source}
                  className={cn(
                    'transition-colors hover:bg-surface-container-high/50',
                    idx % 2 === 1 && 'bg-surface-container-low/50'
                  )}
                >
                  <td className="px-4 py-3 font-semibold capitalize text-on-surface">
                    {row.source}
                  </td>
                  <td className="px-4 py-3 text-on-surface">{row.leads}</td>
                  <td className="px-4 py-3 text-on-surface-variant">{row.qualified}</td>
                  <td className="px-4 py-3">
                    {row.avgDaysToFirstDeal !== null ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-primary">
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                        {row.avgDaysToFirstDeal}d
                      </span>
                    ) : (
                      <span className="text-on-surface-variant">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3 font-semibold text-on-surface">{row.won}</td>
                  <td className="px-4 py-3">
                    {row.avgDaysToWin !== null ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-on-surface">
                        <Clock className="h-3.5 w-3.5 text-secondary" aria-hidden="true" />
                        {row.avgDaysToWin}d
                      </span>
                    ) : (
                      <span className="text-on-surface-variant">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
