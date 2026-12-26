import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Clock, Info, TrendingDown } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { get } from '@/lib/api';
import {
  buildFunnelStageLink,
  getRangeLabel,
  type DealLabelForms,
} from '@/lib/crm-links';
import { COMPANY_ROUTES } from '@/lib/routes';
import { cn, formatCurrency } from '@/lib/utils';
import type { Pipeline } from '@/types';
import type {
  AnalyticsRange,
  FunnelResponse,
  FunnelStageRow,
} from '@/types/crm-views';
import {
  AnalyticsEmptyState,
  AnalyticsErrorState,
  AnalyticsSkeleton,
} from './analytics-shared';
import { formatPercent } from './analytics-utils';

interface FunnelPanelProps {
  range: AnalyticsRange;
  pipelineId: string | null;
  pipelines: Pipeline[];
  onPipelineChange: (pipelineId: string | null) => void;
  refreshNonce: number;
  dealLabel: DealLabelForms;
}

function formatAverageDays(avgDays: number | null): string {
  if (avgDays === null || !Number.isFinite(avgDays)) return '—';
  const formatted = avgDays >= 10 ? Math.round(avgDays).toString() : avgDays.toFixed(1);
  return `${formatted}d`;
}

export function FunnelPanel({
  range,
  pipelineId,
  pipelines,
  onPipelineChange,
  refreshNonce,
  dealLabel,
}: FunnelPanelProps) {
  const [data, setData] = useState<FunnelResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [retryNonce, setRetryNonce] = useState(0);
  const [activeStageId, setActiveStageId] = useState<string | null>(null);
  const requestIdRef = useRef(0);

  const loadFunnel = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setIsLoading(true);
    setError('');

    const params = new URLSearchParams({ range });
    if (pipelineId) {
      params.set('pipeline', pipelineId);
    }

    const funnelRes = await get<FunnelResponse>(`/analytics/funnel?${params.toString()}`);
    if (requestId !== requestIdRef.current) return;

    if (!funnelRes.success || !funnelRes.data) {
      setError(funnelRes.error || 'Could not load conversion funnel.');
      setIsLoading(false);
      return;
    }

    setData(funnelRes.data);
    setIsLoading(false);
  }, [pipelineId, range]);

  useEffect(() => {
    loadFunnel();
  }, [loadFunnel, refreshNonce, retryNonce]);

  const effectivePipelineId = data?.pipeline?.id ?? pipelineId ?? null;
  const firstStageReached = data?.funnel[0]?.reached ?? 0;

  const selectedStage: FunnelStageRow | null = useMemo(() => {
    if (!data || data.funnel.length === 0) return null;
    if (activeStageId) {
      const match = data.funnel.find((row) => row.stageId === activeStageId);
      if (match) return match;
    }
    if (data.biggestDropStageId) {
      const dropStage = data.funnel.find((row) => row.stageId === data.biggestDropStageId);
      if (dropStage) return dropStage;
    }
    return data.funnel[0] ?? null;
  }, [activeStageId, data]);

  if (isLoading && !data) {
    return <AnalyticsSkeleton />;
  }

  if (error && !data) {
    return <AnalyticsErrorState message={error} onRetry={() => setRetryNonce((n) => n + 1)} />;
  }

  const showPipelineSelector = pipelines.length > 1;
  const selectorValue =
    pipelineId ??
    data?.pipeline?.id ??
    pipelines.find((p) => p.isDefault)?.id ??
    pipelines[0]?.id ??
    '';

  return (
    <div className={cn('space-y-6 transition-opacity', isLoading && 'opacity-75')} aria-busy={isLoading}>
      {error && (
        <AnalyticsErrorState message={error} onRetry={() => setRetryNonce((n) => n + 1)} />
      )}

      {showPipelineSelector && (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <label
              htmlFor="funnel-pipeline-select"
              className="text-sm font-medium text-on-surface-variant"
            >
              Pipeline
            </label>
            <div className="w-full min-w-[200px] sm:w-64">
              <Select
                value={selectorValue}
                onValueChange={(nextValue) => onPipelineChange(nextValue || null)}
              >
                <SelectTrigger id="funnel-pipeline-select" aria-label="Select pipeline">
                  <SelectValue placeholder="Choose pipeline" />
                </SelectTrigger>
                <SelectContent className="!bg-surface-container-lowest shadow-editorial">
                  {pipelines.map((pipeline) => (
                    <SelectItem key={pipeline.id} value={pipeline.id}>
                      {pipeline.name}
                      {pipeline.isDefault ? ' (default)' : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          {isLoading && (
            <span className="text-xs font-medium text-on-surface-variant">Updating funnel…</span>
          )}
        </div>
      )}

      {!data || data.funnel.length === 0 || data.totalDeals === 0 ? (
        <AnalyticsEmptyState
          title={range === 'all' ? `No ${dealLabel.pluralLower} yet` : `No ${dealLabel.pluralLower} in this period`}
          description={`${range === 'all' ? 'Add' : 'Choose a longer period, or add'} ${dealLabel.pluralLower} to see how they move through each stage.`}
          actionHref={COMPANY_ROUTES.deals}
          actionLabel={`Open ${dealLabel.pluralLower}`}
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl bg-surface-container px-5 py-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-on-surface-variant">
                Total {dealLabel.pluralLower}
              </p>
              <p className="mt-2 text-2xl font-bold text-on-surface">
                {data.totalDeals.toLocaleString('id-ID')}
              </p>
            </div>
            <div className="rounded-xl bg-surface-container px-5 py-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-on-surface-variant">
                Won
              </p>
              <p className="mt-2 text-2xl font-bold text-on-surface">
                {data.won.toLocaleString('id-ID')}
              </p>
            </div>
            <div className="rounded-xl bg-surface-container px-5 py-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-on-surface-variant">
                Overall conversion
              </p>
              <p className="mt-2 text-2xl font-bold text-primary">
                {formatPercent(data.overallConversion)}
              </p>
            </div>
            <div className="rounded-xl bg-surface-container px-5 py-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-on-surface-variant">
                Lost {dealLabel.pluralLower}
              </p>
              <p className="mt-2 text-2xl font-bold text-error">
                {data.lost.toLocaleString('id-ID')}
              </p>
            </div>
          </div>

          <Card>
            <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <CardTitle className="text-on-surface">
                  {data.pipeline ? `${data.pipeline.name} funnel` : 'Stage funnel'}
                </CardTitle>
                <p className="mt-1 text-sm text-on-surface-variant">
                  {dealLabel.plural} created {range === 'all' ? 'at any time' : `in the ${getRangeLabel(range).toLowerCase()}`}, grouped by furthest stage reached. Select any stage to open those {dealLabel.pluralLower}.
                </p>
              </div>
              {!showPipelineSelector && isLoading && (
                <span className="text-xs font-medium text-on-surface-variant">Updating…</span>
              )}
            </CardHeader>
            <CardContent className="space-y-4">
              <ol className="space-y-3" aria-label="Funnel stages">
                {data.funnel.map((row) => {
                  const widthPct =
                    firstStageReached > 0 ? Math.min(100, (row.reached / firstStageReached) * 100) : 0;
                  const isBiggestDrop = data.biggestDropStageId === row.stageId;
                  const isHighlighted = selectedStage?.stageId === row.stageId;
                  const stageHref = buildFunnelStageLink({
                    pipelineId: effectivePipelineId,
                    stageId: row.stageId,
                    rangeStart: data.rangeStart,
                  });
                  const unitLabel = row.reached === 1 ? dealLabel.singularLower : dealLabel.pluralLower;

                  return (
                    <li key={row.stageId}>
                      <Link
                        to={stageHref}
                        onMouseEnter={() => setActiveStageId(row.stageId)}
                        onMouseLeave={() => setActiveStageId(null)}
                        onFocus={() => setActiveStageId(row.stageId)}
                        onBlur={() => setActiveStageId(null)}
                        className={cn(
                          'group block rounded-xl bg-surface-container-lowest p-4 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                          isHighlighted
                            ? 'bg-surface-container-low ring-1 ring-primary/25'
                            : 'hover:bg-surface-container-low'
                        )}
                      >
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                          <div className="flex min-w-0 flex-wrap items-center gap-2">
                            <span
                              className="h-3 w-3 shrink-0 rounded-full"
                              style={{ backgroundColor: row.color }}
                              aria-hidden="true"
                            />
                            <span className="truncate font-semibold text-on-surface">
                              {row.stage}
                            </span>
                            {row.isWon && (
                              <span className="rounded-full bg-secondary/15 px-2.5 py-0.5 text-xs font-semibold text-on-surface">
                                Won stage
                              </span>
                            )}
                            {isBiggestDrop && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-error/10 px-2.5 py-0.5 text-xs font-semibold text-error">
                                <TrendingDown className="h-3.5 w-3.5" aria-hidden="true" />
                                Biggest drop-off
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                            <span className="font-bold text-on-surface">
                              {row.reached.toLocaleString('id-ID')} {unitLabel}
                            </span>
                            <span className="font-medium text-on-surface-variant">
                              {formatCurrency(row.reachedValue)}
                            </span>
                            <ArrowUpRight
                              className="h-4 w-4 text-on-surface-variant transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary"
                              aria-hidden="true"
                            />
                          </div>
                        </div>

                        <div
                          className="mt-3 h-3 w-full overflow-hidden rounded-full bg-surface-container-high"
                          aria-hidden="true"
                        >
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{
                              width: row.reached > 0 ? `${Math.max(widthPct, 2)}%` : '0%',
                              backgroundColor: row.color,
                            }}
                          />
                        </div>

                        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-on-surface-variant">
                          <span className="font-medium text-on-surface">
                            {row.conversionFromPrev === null
                              ? 'Starting stage'
                              : `${formatPercent(row.conversionFromPrev)} from previous`}
                          </span>
                          <span>
                            Lost here:{' '}
                            <strong className={cn('font-semibold', row.lostHere > 0 ? 'text-error' : 'text-on-surface')}>
                              {row.lostHere.toLocaleString('id-ID')}
                            </strong>
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                            Avg time: <strong className="font-semibold text-on-surface">{formatAverageDays(row.avgDays)}</strong>
                          </span>
                          <span className="sm:ml-auto">
                            In this stage now:{' '}
                            <strong className="font-semibold text-on-surface">
                              {row.current.toLocaleString('id-ID')}
                            </strong>{' '}
                            ({formatCurrency(row.currentValue)})
                          </span>
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ol>

              {selectedStage && (
                <div
                  className="rounded-xl bg-surface-container-low px-4 py-3.5 text-sm"
                  aria-live="polite"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: selectedStage.color }}
                        aria-hidden="true"
                      />
                      <span className="font-semibold text-on-surface">
                        {selectedStage.stage} details
                      </span>
                    </div>
                    <span className="text-xs text-on-surface-variant">
                      Select row to open {selectedStage.reached.toLocaleString('id-ID')}{' '}
                      {selectedStage.reached === 1 ? dealLabel.singularLower : dealLabel.pluralLower} on the board
                    </span>
                  </div>
                  <div className="mt-2.5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <div>
                      <p className="text-xs text-on-surface-variant">Reached this stage</p>
                      <p className="font-semibold text-on-surface">
                        {selectedStage.reached.toLocaleString('id-ID')} · {formatCurrency(selectedStage.reachedValue)}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-on-surface-variant">In this stage now</p>
                      <p className="font-semibold text-on-surface">
                        {selectedStage.current.toLocaleString('id-ID')} · {formatCurrency(selectedStage.currentValue)}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-on-surface-variant">Conversion &amp; loss</p>
                      <p className="font-semibold text-on-surface">
                        {selectedStage.conversionFromPrev === null
                          ? 'Starting stage'
                          : `${formatPercent(selectedStage.conversionFromPrev)} from prev`}{' '}
                        · {selectedStage.lostHere.toLocaleString('id-ID')} lost here
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-on-surface-variant">Average stay</p>
                      <p className="font-semibold text-on-surface">
                        {selectedStage.avgDays !== null
                          ? `${formatAverageDays(selectedStage.avgDays)} per completed stay`
                          : 'No completed stays yet'}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {data.hasEstimates && (
                <div className="flex items-start gap-2.5 rounded-lg bg-surface-container-low px-4 py-3 text-sm text-on-surface-variant">
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  <p>
                    Some older {dealLabel.pluralLower} predate stage history tracking, so their earlier steps are estimated.
                  </p>
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
