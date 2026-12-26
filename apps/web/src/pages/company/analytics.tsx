import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { GitMerge, Megaphone, RefreshCw, TrendingUp, Zap } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { RangePicker } from '@/components/dashboard/range-picker';
import { FunnelPanel } from '@/components/analytics/funnel-panel';
import { AttributionPanel } from '@/components/analytics/attribution-panel';
import { ForecastPanel } from '@/components/analytics/forecast-panel';
import { VelocityPanel } from '@/components/analytics/velocity-panel';
import { useAuthStore } from '@/hooks/useAuthStore';
import { get } from '@/lib/api';
import {
  normalizeDealLabel,
  parseAnalyticsRange,
  parseAnalyticsTab,
  type AnalyticsTab,
} from '@/lib/crm-links';
import { cn } from '@/lib/utils';
import type { Pipeline } from '@/types';
import type { AnalyticsRange } from '@/types/crm-views';

const TABS: { id: AnalyticsTab; label: string; icon: typeof GitMerge }[] = [
  { id: 'funnel', label: 'Conversion funnel', icon: GitMerge },
  { id: 'attribution', label: 'Campaign attribution', icon: Megaphone },
  { id: 'forecast', label: 'Revenue forecast', icon: TrendingUp },
  { id: 'velocity', label: 'Lead velocity', icon: Zap },
];

export function AnalyticsPage() {
  const { user } = useAuthStore();
  const dealLabel = normalizeDealLabel(user?.entitlements?.dealLabel);
  const [searchParams, setSearchParams] = useSearchParams();
  const [pipelines, setPipelines] = useState<Pipeline[]>([]);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const pipelinesRequestRef = useRef(0);

  const tab = parseAnalyticsTab(searchParams.get('tab'), 'funnel');
  const range = parseAnalyticsRange(searchParams.get('range'), '30d');
  const pipelineId = searchParams.get('pipeline') || null;

  const updateUrlParams = useCallback(
    (updates: { tab?: AnalyticsTab; range?: AnalyticsRange; pipeline?: string | null }) => {
      const next = new URLSearchParams(searchParams);
      if (updates.tab !== undefined) {
        next.set('tab', updates.tab);
      }
      if (updates.range !== undefined) {
        next.set('range', updates.range);
      }
      if (updates.pipeline !== undefined) {
        if (updates.pipeline) {
          next.set('pipeline', updates.pipeline);
        } else {
          next.delete('pipeline');
        }
      }
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams]
  );

  useEffect(() => {
    const requestId = ++pipelinesRequestRef.current;
    get<Pipeline[]>('/pipelines').then((res) => {
      if (requestId !== pipelinesRequestRef.current) return;
      if (res.success && res.data) {
        setPipelines(res.data);
      }
    });
  }, [refreshNonce]);

  const handleRefresh = useCallback(() => {
    setRefreshNonce((prev) => prev + 1);
  }, []);

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-on-surface">Growth analytics</h1>
          <p className="mt-1 text-on-surface-variant">
            Funnel conversion, campaign attribution, revenue forecast, and lead velocity.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <RangePicker value={range} onChange={(nextRange) => updateUrlParams({ range: nextRange })} />
          <Button size="sm" variant="secondary" className="min-h-[36px]" onClick={handleRefresh}>
            <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
            Refresh
          </Button>
        </div>
      </div>

      <div
        className="flex flex-wrap gap-1 rounded-xl bg-surface-container p-1"
        role="tablist"
        aria-label="Analytics sections"
      >
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => updateUrlParams({ tab: id })}
            className={cn(
              'flex min-h-[40px] items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50',
              tab === id
                ? 'bg-surface-container-lowest text-on-surface shadow-sm'
                : 'text-on-surface-variant hover:text-on-surface'
            )}
          >
            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      <div>
        {tab === 'funnel' && (
          <FunnelPanel
            range={range}
            pipelineId={pipelineId}
            pipelines={pipelines}
            onPipelineChange={(nextPipeline) => updateUrlParams({ pipeline: nextPipeline })}
            refreshNonce={refreshNonce}
            dealLabel={dealLabel}
          />
        )}
        {tab === 'attribution' && (
          <AttributionPanel range={range} refreshNonce={refreshNonce} />
        )}
        {tab === 'forecast' && <ForecastPanel refreshNonce={refreshNonce} />}
        {tab === 'velocity' && (
          <VelocityPanel range={range} refreshNonce={refreshNonce} dealLabel={dealLabel} />
        )}
      </div>
    </div>
  );
}
