import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  RefreshCw,
  UserCheck,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { get } from '@/lib/api';
import {
  buildAttentionLink,
  buildDealItemLink,
  buildLeadItemLink,
  type DealLabelForms,
} from '@/lib/crm-links';
import { cn, formatCurrency, formatDate } from '@/lib/utils';
import type { BoardDeal, DashboardAttention } from '@/types/crm-views';

interface AttentionSectionProps {
  refreshNonce: number;
  dealLabel: DealLabelForms;
}

function DealAttentionBucket({
  title,
  emptyText,
  count,
  value,
  items,
  viewAllHref,
  kind,
}: {
  title: string;
  emptyText: string;
  count: number;
  value: number;
  items: BoardDeal[];
  viewAllHref: string;
  kind: 'overdue' | 'stalled';
}) {
  const Icon = kind === 'overdue' ? AlertTriangle : Clock;
  const visibleItems = items.slice(0, 5);

  return (
    <Card className="flex min-w-0 flex-col">
      <CardHeader className="flex flex-row items-start justify-between gap-3 pb-3">
        <div className="min-w-0">
          <CardTitle className="flex items-center gap-2 text-base text-on-surface">
            <span
              className={cn(
                'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg',
                kind === 'overdue' ? 'bg-error/10 text-error' : 'bg-tertiary/15 text-tertiary'
              )}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="truncate">{title}</span>
          </CardTitle>
          <p className="mt-1.5 text-xs text-on-surface-variant">
            <strong className="font-semibold text-on-surface">{count.toLocaleString('id-ID')}</strong>
            {count > 0 ? ` · ${formatCurrency(value)}` : ''}
          </p>
        </div>
        {count > 0 && (
          <Link
            to={viewAllHref}
            className="inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-primary transition-colors hover:bg-surface-container-high focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            View all
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        )}
      </CardHeader>

      <CardContent className="flex-1">
        {count === 0 || visibleItems.length === 0 ? (
          <p className="rounded-lg bg-surface-container-low px-3 py-4 text-sm text-on-surface-variant">
            {emptyText}
          </p>
        ) : (
          <ul className="space-y-2">
            {visibleItems.map((deal) => (
              <li key={deal.id}>
                <Link
                  to={buildDealItemLink(deal.id)}
                  className="flex min-h-[44px] items-center justify-between gap-3 rounded-lg bg-surface-container-lowest px-3 py-2.5 transition-colors hover:bg-surface-container-high focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-on-surface">{deal.title}</p>
                    <p className="truncate text-xs text-on-surface-variant">
                      {kind === 'overdue' && deal.expectedCloseDate
                        ? `Due ${formatDate(deal.expectedCloseDate)}`
                        : `${deal.daysInStage}d in stage`}
                      {` · ${deal.lead.companyName || deal.lead.fullName}`}
                    </p>
                  </div>
                  <span className="shrink-0 text-xs font-semibold text-on-surface">
                    {formatCurrency(deal.value)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

export function AttentionSection({ refreshNonce, dealLabel }: AttentionSectionProps) {
  const [data, setData] = useState<DashboardAttention | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [retryNonce, setRetryNonce] = useState(0);
  const requestIdRef = useRef(0);

  const loadAttention = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setIsLoading(true);
    setError('');

    const response = await get<DashboardAttention>('/dashboard/attention');
    if (requestId !== requestIdRef.current) return;

    if (response.success && response.data) {
      setData(response.data);
    } else {
      setError(response.error || 'Could not load items needing attention.');
    }
    setIsLoading(false);
  }, []);

  useEffect(() => {
    loadAttention();
  }, [loadAttention, refreshNonce, retryNonce]);

  if (isLoading && !data) {
    return (
      <section aria-label="Needs attention">
        <div className="mb-3 h-5 w-36 animate-pulse rounded bg-surface-container" />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {[0, 1, 2].map((idx) => (
            <div key={idx} className="h-44 animate-pulse rounded-xl bg-surface-container" />
          ))}
        </div>
      </section>
    );
  }

  if (error && !data) {
    return (
      <section aria-label="Needs attention">
        <div className="flex flex-col items-start justify-between gap-4 rounded-xl bg-error/10 px-5 py-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-error" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-on-surface">
                Unable to load items needing attention
              </p>
              <p className="mt-0.5 text-sm text-on-surface-variant">{error}</p>
            </div>
          </div>
          <Button size="sm" variant="secondary" onClick={() => setRetryNonce((n) => n + 1)}>
            <RefreshCw className="mr-2 h-3.5 w-3.5" aria-hidden="true" />
            Retry
          </Button>
        </div>
      </section>
    );
  }

  if (!data) return null;

  const totalAttention =
    data.overdueDeals.count + data.stalledDeals.count + data.leadsWithoutFollowUp.count;

  return (
    <section
      aria-label="Needs attention"
      aria-busy={isLoading}
      className={cn('space-y-3 transition-opacity', isLoading && 'opacity-75')}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-on-surface">Needs attention</h2>
        {error && (
          <div className="flex items-center gap-2 text-xs text-error">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setRetryNonce((n) => n + 1)}
              className="font-semibold underline hover:no-underline"
            >
              Retry
            </button>
          </div>
        )}
      </div>

      {totalAttention === 0 ? (
        <Card className="bg-surface-container">
          <CardContent className="flex items-center gap-4 py-1">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-secondary/15 text-secondary">
              <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <p className="text-sm font-semibold text-on-surface">All clear</p>
              <p className="mt-0.5 text-sm text-on-surface-variant">
                No overdue {dealLabel.pluralLower}, stalled {dealLabel.pluralLower}, or leads waiting for follow-up.
              </p>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <DealAttentionBucket
            title={`Overdue ${dealLabel.pluralLower}`}
            emptyText={`No overdue ${dealLabel.pluralLower} right now.`}
            count={data.overdueDeals.count}
            value={data.overdueDeals.value}
            items={data.overdueDeals.items}
            viewAllHref={buildAttentionLink('overdue')}
            kind="overdue"
          />

          <DealAttentionBucket
            title={`Stalled ${dealLabel.pluralLower}`}
            emptyText={`No stalled ${dealLabel.pluralLower} right now.`}
            count={data.stalledDeals.count}
            value={data.stalledDeals.value}
            items={data.stalledDeals.items}
            viewAllHref={buildAttentionLink('stalled')}
            kind="stalled"
          />

          <Card className="flex min-w-0 flex-col">
            <CardHeader className="flex flex-row items-start justify-between gap-3 pb-3">
              <div className="min-w-0">
                <CardTitle className="flex items-center gap-2 text-base text-on-surface">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <UserCheck className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span className="truncate">Leads without follow-up</span>
                </CardTitle>
                <p className="mt-1.5 text-xs text-on-surface-variant">
                  <strong className="font-semibold text-on-surface">
                    {data.leadsWithoutFollowUp.count.toLocaleString('id-ID')}
                  </strong>
                  {data.leadsWithoutFollowUp.count > 0 ? ' · 7+ days without activity' : ''}
                </p>
              </div>
              {data.leadsWithoutFollowUp.count > 0 && (
                <Link
                  to={buildAttentionLink('no_follow_up')}
                  className="inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-primary transition-colors hover:bg-surface-container-high focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  View all
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              )}
            </CardHeader>

            <CardContent className="flex-1">
              {data.leadsWithoutFollowUp.count === 0 || data.leadsWithoutFollowUp.items.length === 0 ? (
                <p className="rounded-lg bg-surface-container-low px-3 py-4 text-sm text-on-surface-variant">
                  Every active lead has recent activity.
                </p>
              ) : (
                <ul className="space-y-2">
                  {data.leadsWithoutFollowUp.items.slice(0, 5).map((lead) => (
                    <li key={lead.id}>
                      <Link
                        to={buildLeadItemLink(lead)}
                        className="flex min-h-[44px] items-center justify-between gap-3 rounded-lg bg-surface-container-lowest px-3 py-2.5 transition-colors hover:bg-surface-container-high focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-on-surface">
                            {lead.fullName}
                          </p>
                          <p className="truncate text-xs text-on-surface-variant">
                            {lead.companyName || lead.phone || 'No company listed'}
                          </p>
                        </div>
                        <Badge variant="default" className="shrink-0 capitalize">
                          {lead.status}
                        </Badge>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </section>
  );
}
