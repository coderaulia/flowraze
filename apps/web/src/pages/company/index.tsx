import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertCircle, RefreshCw } from 'lucide-react';
import { ActivityFeed } from '@/components/activity-feed';
import { Button } from '@/components/ui/button';
import { RangePicker } from '@/components/dashboard/range-picker';
import { AttentionSection } from '@/components/dashboard/attention-section';
import { KpiGrid } from '@/components/dashboard/kpi-grid';
import { PipelineNowCard } from '@/components/dashboard/pipeline-now-card';
import {
  TargetsCampaignsRow,
  type CampaignOverviewData,
} from '@/components/dashboard/targets-campaigns-row';
import {
  AgencyMetricsRow,
  LeadsBySourceCard,
  LeadsOverTimeCard,
  RevenueByServiceTypeCard,
  RevenueChartCard,
} from '@/components/dashboard/dashboard-charts';
import { useAuthStore } from '@/hooks/useAuthStore';
import { get } from '@/lib/api';
import { normalizeDealLabel, parseAnalyticsRange } from '@/lib/crm-links';
import { cn } from '@/lib/utils';
import type { AnalyticsRange, DashboardAdditions } from '@/types/crm-views';

interface DashboardPayload extends DashboardAdditions {
  range: AnalyticsRange;
  totalLeads: number;
  totalDeals: number;
  wonRevenue: number;
  conversionRate: number;
  leadsBySource: Record<string, number>;
  revenueOverTime: { month: string; revenue: number }[];
  leadsOverTime: { month: string; leads: number }[];
  dealsByStage: Record<string, number>;
  campaignOverview: CampaignOverviewData;
  agencyMetrics?: {
    proposalPipelineValue: number;
    avgDealCycleDays: number;
    revenueByServiceType: Record<string, number>;
    repeatClientCount: number;
  };
}

function DashboardMainSkeleton() {
  return (
    <div className="space-y-6" aria-label="Loading dashboard metrics">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((idx) => (
          <div key={idx} className="h-36 animate-pulse rounded-xl bg-surface-container" />
        ))}
      </div>
      <div className="h-56 animate-pulse rounded-xl bg-surface-container" />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="h-80 animate-pulse rounded-xl bg-surface-container lg:col-span-2" />
        <div className="h-80 animate-pulse rounded-xl bg-surface-container" />
      </div>
    </div>
  );
}

export function DashboardPage() {
  const { user, hasFeature, isAdminOrManager } = useAuthStore();
  const dealLabel = normalizeDealLabel(user?.entitlements?.dealLabel);
  const canTargets = hasFeature('targets');
  const canCampaigns = hasFeature('campaigns');
  const canAnalytics = hasFeature('analytics');
  const canManageTargets = isAdminOrManager();

  const [searchParams, setSearchParams] = useSearchParams();
  const range = parseAnalyticsRange(searchParams.get('range'), '30d');

  const [stats, setStats] = useState<DashboardPayload | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [retryNonce, setRetryNonce] = useState(0);
  const requestIdRef = useRef(0);

  const handleRangeChange = useCallback(
    (nextRange: AnalyticsRange) => {
      const next = new URLSearchParams(searchParams);
      next.set('range', nextRange);
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams]
  );

  const loadDashboard = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setIsLoading(true);
    setError('');

    const response = await get<DashboardPayload>(`/dashboard?range=${range}`);
    if (requestId !== requestIdRef.current) return;

    if (response.success && response.data) {
      setStats(response.data);
    } else {
      setError(response.error || 'Unable to load dashboard metrics.');
    }
    setIsLoading(false);
  }, [range]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard, refreshNonce, retryNonce]);

  const leadsBySourceData = useMemo(
    () =>
      stats
        ? Object.entries(stats.leadsBySource)
            .map(([name, value]) => ({ name, value }))
            .sort((a, b) => b.value - a.value)
        : [],
    [stats]
  );

  const revenueByServiceTypeData = useMemo(
    () =>
      stats?.agencyMetrics
        ? Object.entries(stats.agencyMetrics.revenueByServiceType)
            .map(([name, value]) => ({ name, value }))
            .sort((a, b) => b.value - a.value)
        : [],
    [stats]
  );

  const isRefreshing = isLoading && stats !== null;

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-on-surface">
            Performance overview
          </h1>
          <p className="mt-1 text-on-surface-variant">
            Pipeline movement, conversion, and revenue for the selected period.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <RangePicker value={range} onChange={handleRangeChange} />
          <Button
            size="sm"
            variant="secondary"
            className="min-h-[36px]"
            onClick={() => setRefreshNonce((value) => value + 1)}
          >
            <RefreshCw
              className={cn('mr-2 h-4 w-4', isRefreshing && 'animate-spin')}
              aria-hidden="true"
            />
            {isRefreshing ? 'Updating…' : 'Refresh'}
          </Button>
        </div>
      </div>

      <AttentionSection refreshNonce={refreshNonce} dealLabel={dealLabel} />

      {isLoading && !stats ? (
        <DashboardMainSkeleton />
      ) : error && !stats ? (
        <div className="flex flex-col items-start justify-between gap-4 rounded-xl bg-error/10 px-5 py-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-error" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-on-surface">
                Unable to load performance metrics
              </p>
              <p className="mt-0.5 text-sm text-on-surface-variant">{error}</p>
            </div>
          </div>
          <Button size="sm" variant="secondary" onClick={() => setRetryNonce((n) => n + 1)}>
            <RefreshCw className="mr-2 h-3.5 w-3.5" aria-hidden="true" />
            Retry
          </Button>
        </div>
      ) : stats ? (
        <div
          className={cn('space-y-8 transition-opacity', isRefreshing && 'opacity-75')}
          aria-busy={isRefreshing}
        >
          {error && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-error/10 px-4 py-3 text-sm text-error">
              <span>{error}</span>
              <Button size="sm" variant="secondary" onClick={() => setRetryNonce((n) => n + 1)}>
                Retry
              </Button>
            </div>
          )}

          <KpiGrid
            current={{
              totalLeads: stats.totalLeads,
              totalDeals: stats.totalDeals,
              wonRevenue: stats.wonRevenue,
              conversionRate: stats.conversionRate,
            }}
            previous={stats.previous ?? null}
            range={range}
            rangeStart={stats.rangeStart ?? null}
            dealLabel={dealLabel}
          />

          <PipelineNowCard
            pipelineNow={stats.pipelineNow ?? null}
            range={range}
            canViewAnalytics={canAnalytics}
            dealLabel={dealLabel}
          />

          <div className="grid gap-6 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <RevenueChartCard data={stats.revenueOverTime} dealLabel={dealLabel} />
            </div>
            <div className="lg:col-span-1">
              <ActivityFeed
                className="h-[360px] lg:h-full lg:min-h-[380px]"
                maxItems={5}
                showViewAll={true}
              />
            </div>
          </div>

          <TargetsCampaignsRow
            canTargets={canTargets}
            canCampaigns={canCampaigns}
            canManageTargets={canManageTargets}
            campaignOverview={stats.campaignOverview}
            refreshNonce={refreshNonce}
          />

          <div className="grid gap-6 lg:grid-cols-2">
            <LeadsBySourceCard
              data={leadsBySourceData}
              rangeStart={stats.rangeStart ?? null}
            />
            <LeadsOverTimeCard data={stats.leadsOverTime} />
          </div>

          <AgencyMetricsRow
            proposalPipelineValue={stats.agencyMetrics?.proposalPipelineValue ?? 0}
            avgDealCycleDays={stats.agencyMetrics?.avgDealCycleDays ?? 0}
            repeatClientCount={stats.agencyMetrics?.repeatClientCount ?? 0}
            dealLabel={dealLabel}
          />

          <RevenueByServiceTypeCard data={revenueByServiceTypeData} dealLabel={dealLabel} />
        </div>
      ) : null}
    </div>
  );
}
