import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  BadgePercent,
  Megaphone,
  RefreshCw,
  Target,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { api, type ApiResponse } from '@/lib/api';
import { COMPANY_ROUTES } from '@/lib/routes';
import { cn, formatCurrency } from '@/lib/utils';

interface TargetAchievementSummary {
  year: number;
  scope?: 'company' | 'team' | 'individual';
  revenueTarget: number;
  revenueActual: number;
  achievementPct: number;
  remainingTarget: number;
  activeCampaigns: number;
}

export interface CampaignOverviewData {
  total: number;
  active: number;
  totalCost: number;
  leadsGenerated: number;
  topChannel: string | null;
}

interface TargetsCampaignsRowProps {
  canTargets: boolean;
  canCampaigns: boolean;
  canManageTargets: boolean;
  campaignOverview: CampaignOverviewData | null;
  refreshNonce: number;
}

function OverviewMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-lg bg-surface-container-lowest px-4 py-3">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-on-surface-variant">
        {label}
      </p>
      <p className="mt-1 break-words text-sm font-bold text-on-surface">{value}</p>
    </div>
  );
}

function scopeSubtitle(scope: TargetAchievementSummary['scope'], year: number): string {
  if (scope === 'team') return `Team revenue target for ${year}.`;
  if (scope === 'individual') return `Your revenue target for ${year}.`;
  return `Company revenue target for ${year}.`;
}

export function TargetsCampaignsRow({
  canTargets,
  canCampaigns,
  canManageTargets,
  campaignOverview,
  refreshNonce,
}: TargetsCampaignsRowProps) {
  const targetYear = new Date().getFullYear();
  const [targetSummary, setTargetSummary] = useState<TargetAchievementSummary | null>(null);
  const [targetHidden, setTargetHidden] = useState(!canTargets);
  const [targetLoading, setTargetLoading] = useState(canTargets);
  const [targetError, setTargetError] = useState('');
  const [retryNonce, setRetryNonce] = useState(0);
  const requestIdRef = useRef(0);

  const loadTargets = useCallback(async () => {
    if (!canTargets) {
      setTargetHidden(true);
      setTargetLoading(false);
      return;
    }

    const requestId = ++requestIdRef.current;
    setTargetLoading(true);
    setTargetError('');
    setTargetHidden(false);

    try {
      const response = await api.get<ApiResponse<TargetAchievementSummary>>(
        `/dashboard/targets?year=${targetYear}&period=yearly`
      );
      if (requestId !== requestIdRef.current) return;

      if (response.data.success && response.data.data) {
        setTargetSummary(response.data.data);
      } else {
        setTargetError(response.data.error || 'Could not load targets.');
      }
    } catch (error: unknown) {
      if (requestId !== requestIdRef.current) return;
      const err = error as {
        response?: { status?: number; data?: { error?: string } };
        message?: string;
      };
      if (err.response?.status === 403) {
        setTargetHidden(true);
        setTargetSummary(null);
        setTargetError('');
      } else {
        setTargetError(err.response?.data?.error || err.message || 'Could not load targets.');
      }
    } finally {
      if (requestId === requestIdRef.current) {
        setTargetLoading(false);
      }
    }
  }, [canTargets, targetYear]);

  useEffect(() => {
    loadTargets();
  }, [loadTargets, refreshNonce, retryNonce]);

  const showTargetsCard = canTargets && !targetHidden;
  const showCampaignsCard = canCampaigns;

  if (!showTargetsCard && !showCampaignsCard) {
    return null;
  }

  return (
    <section
      aria-label="Targets and campaigns"
      className={cn('grid gap-6', showTargetsCard && showCampaignsCard && 'lg:grid-cols-2')}
    >
      {showTargetsCard && (
        <Card className={cn('overflow-hidden transition-opacity', targetLoading && targetSummary && 'opacity-75')}>
          <CardHeader className="flex flex-row items-start justify-between gap-4">
            <div>
              <CardTitle className="flex items-center gap-2 text-on-surface">
                <Target className="h-5 w-5 text-secondary" aria-hidden="true" />
                Target overview
              </CardTitle>
              <p className="mt-1 text-sm text-on-surface-variant">
                {scopeSubtitle(targetSummary?.scope, targetYear)}
              </p>
            </div>
            <Button asChild size="sm" variant="secondary">
              <Link to={COMPANY_ROUTES.targets}>
                {canManageTargets ? 'Manage' : 'View'}
                <ArrowRight className="ml-1.5 h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
          </CardHeader>

          <CardContent>
            {targetLoading && !targetSummary ? (
              <div className="space-y-4">
                <div className="h-16 animate-pulse rounded-lg bg-surface-container-low" />
                <div className="h-3 animate-pulse rounded-full bg-surface-container-high" />
              </div>
            ) : targetError && !targetSummary ? (
              <div className="flex flex-col items-start justify-between gap-3 rounded-lg bg-error/10 p-4 sm:flex-row sm:items-center">
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-error" aria-hidden="true" />
                  <p className="text-sm text-on-surface">{targetError}</p>
                </div>
                <Button size="sm" variant="secondary" onClick={() => setRetryNonce((n) => n + 1)}>
                  <RefreshCw className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                  Retry
                </Button>
              </div>
            ) : (
              <>
                {targetError && (
                  <div className="mb-3 flex items-center justify-between gap-2 rounded-lg bg-error/10 px-3 py-2 text-xs text-error">
                    <span>{targetError}</span>
                    <button
                      type="button"
                      onClick={() => setRetryNonce((n) => n + 1)}
                      className="font-semibold underline hover:no-underline"
                    >
                      Retry
                    </button>
                  </div>
                )}
                <div className="space-y-4">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-on-surface-variant">
                      Achievement
                    </p>
                    <p className="mt-1.5 text-3xl font-bold text-on-surface">
                      {(targetSummary?.achievementPct ?? 0).toFixed(1)}%
                    </p>
                    <p className="mt-1 text-sm text-on-surface-variant">
                      {formatCurrency(targetSummary?.revenueActual ?? 0)} of{' '}
                      {formatCurrency(targetSummary?.revenueTarget ?? 0)}
                    </p>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <OverviewMetric
                      label="Remaining"
                      value={formatCurrency(Math.max(0, targetSummary?.remainingTarget ?? 0))}
                    />
                    <OverviewMetric
                      label="Active campaigns"
                      value={(targetSummary?.activeCampaigns ?? 0).toLocaleString('id-ID')}
                    />
                  </div>
                </div>
                <div className="mt-5 h-3 overflow-hidden rounded-full bg-surface-container-high">
                  <div
                    className="h-full rounded-full bg-secondary transition-all duration-300"
                    style={{ width: `${Math.min(targetSummary?.achievementPct ?? 0, 100)}%` }}
                  />
                </div>
              </>
            )}
          </CardContent>
        </Card>
      )}

      {showCampaignsCard && (
        <Card className="overflow-hidden">
          <CardHeader className="flex flex-row items-start justify-between gap-4">
            <div>
              <CardTitle className="flex items-center gap-2 text-on-surface">
                <Megaphone className="h-5 w-5 text-secondary" aria-hidden="true" />
                Campaign overview
              </CardTitle>
              <p className="mt-1 text-sm text-on-surface-variant">
                Campaign activity for the selected period.
              </p>
            </div>
            <Button asChild size="sm" variant="secondary">
              <Link to={COMPANY_ROUTES.campaigns}>
                View
                <ArrowRight className="ml-1.5 h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3 sm:grid-cols-2">
              <OverviewMetric
                label="Campaigns"
                value={(campaignOverview?.total ?? 0).toLocaleString('id-ID')}
              />
              <OverviewMetric
                label="Active"
                value={(campaignOverview?.active ?? 0).toLocaleString('id-ID')}
              />
              <OverviewMetric
                label="Budget used"
                value={formatCurrency(campaignOverview?.totalCost ?? 0)}
              />
              <OverviewMetric
                label="Top channel"
                value={campaignOverview?.topChannel ?? '—'}
              />
            </div>
            <div className="mt-4 flex items-center gap-3 rounded-lg bg-secondary/10 px-4 py-3 text-on-surface">
              <BadgePercent className="h-5 w-5 shrink-0 text-secondary" aria-hidden="true" />
              <p className="text-sm font-medium">
                <strong className="font-semibold">
                  {(campaignOverview?.leadsGenerated ?? 0).toLocaleString('id-ID')}
                </strong>{' '}
                leads generated in this period
              </p>
            </div>
          </CardContent>
        </Card>
      )}
    </section>
  );
}
