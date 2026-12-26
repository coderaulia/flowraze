import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, Layers } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import {
  buildAnalyticsLink,
  buildPipelineStageLink,
  type DealLabelForms,
} from '@/lib/crm-links';
import { COMPANY_ROUTES } from '@/lib/routes';
import { formatCurrency } from '@/lib/utils';
import type { AnalyticsRange, DashboardAdditions } from '@/types/crm-views';

interface PipelineNowCardProps {
  pipelineNow: DashboardAdditions['pipelineNow'];
  range: AnalyticsRange;
  canViewAnalytics: boolean;
  dealLabel: DealLabelForms;
}

export function PipelineNowCard({
  pipelineNow,
  range,
  canViewAnalytics,
  dealLabel,
}: PipelineNowCardProps) {
  const stages = pipelineNow ? [...pipelineNow.stages].sort((a, b) => a.order - b.order) : [];
  const totalCount = stages.reduce((sum, stage) => sum + stage.count, 0);
  const totalValue = stages.reduce((sum, stage) => sum + stage.value, 0);
  const openValue = stages
    .filter((stage) => !stage.isWon && !stage.isLost)
    .reduce((sum, stage) => sum + stage.value, 0);

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <CardTitle className="flex items-center gap-2 text-on-surface">
            <Layers className="h-5 w-5 text-primary" aria-hidden="true" />
            Pipeline now
          </CardTitle>
          <p className="mt-1 text-sm text-on-surface-variant">
            Current {dealLabel.pluralLower} by stage in your default pipeline.
            {totalCount > 0 && (
              <>
                {' '}
                <strong className="font-semibold text-on-surface">
                  {totalCount.toLocaleString('id-ID')}
                </strong>{' '}
                total ({formatCurrency(openValue)} open · {formatCurrency(totalValue)} overall).
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canViewAnalytics && (
            <Button asChild size="sm" variant="secondary">
              <Link to={buildAnalyticsLink({ tab: 'funnel', range })}>
                Full funnel
                <ArrowRight className="ml-1.5 h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
          )}
        </div>
      </CardHeader>

      <CardContent>
        {!pipelineNow || stages.length === 0 || totalCount === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl bg-surface-container-low px-6 py-8 text-center">
            <p className="text-sm font-semibold text-on-surface">
              No {dealLabel.pluralLower} in your pipeline yet
            </p>
            <p className="mt-1 max-w-sm text-sm text-on-surface-variant">
              Add {dealLabel.pluralLower} on the board to see how your stages stack up right now.
            </p>
            <Button asChild size="sm" variant="secondary" className="mt-4">
              <Link to={COMPANY_ROUTES.deals}>Open {dealLabel.pluralLower}</Link>
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            <div
              className="flex h-3 w-full overflow-hidden rounded-full bg-surface-container-high"
              aria-hidden="true"
            >
              {stages
                .filter((stage) => stage.count > 0)
                .map((stage) => (
                  <div
                    key={stage.id}
                    style={{
                      width: `${(stage.count / totalCount) * 100}%`,
                      backgroundColor: stage.color,
                    }}
                    className="h-full first:rounded-l-full last:rounded-r-full"
                    title={`${stage.name}: ${stage.count}`}
                  />
                ))}
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {stages.map((stage) => {
                const sharePct = totalCount > 0 ? Math.round((stage.count / totalCount) * 100) : 0;
                return (
                  <Link
                    key={stage.id}
                    to={buildPipelineStageLink({
                      pipelineId: pipelineNow.pipelineId,
                      stageId: stage.id,
                    })}
                    className="group flex min-h-[76px] flex-col justify-between rounded-xl bg-surface-container-lowest p-3.5 transition-colors hover:bg-surface-container-high focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: stage.color }}
                          aria-hidden="true"
                        />
                        <span className="truncate text-sm font-semibold text-on-surface">
                          {stage.name}
                        </span>
                        {stage.isWon && (
                          <span className="shrink-0 rounded-full bg-secondary/15 px-2 py-0.5 text-[11px] font-semibold text-on-surface">
                            Won
                          </span>
                        )}
                        {stage.isLost && (
                          <span className="shrink-0 rounded-full bg-error/10 px-2 py-0.5 text-[11px] font-semibold text-error">
                            Lost
                          </span>
                        )}
                      </div>
                      <ArrowUpRight
                        className="h-4 w-4 shrink-0 text-on-surface-variant transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary"
                        aria-hidden="true"
                      />
                    </div>

                    <div className="mt-3 flex items-baseline justify-between gap-2">
                      <span className="text-lg font-bold text-on-surface">
                        {stage.count.toLocaleString('id-ID')}{' '}
                        <span className="text-xs font-medium text-on-surface-variant">
                          ({sharePct}%)
                        </span>
                      </span>
                      <span className="truncate text-xs font-medium text-on-surface-variant">
                        {formatCurrency(stage.value)}
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
