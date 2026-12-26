import type { Deal, Lead, PipelineStage } from './index';

/** Response and URL contracts shared by the dashboard, funnel and pipeline board. Dates are ISO strings. */

export type AnalyticsRange = '7d' | '30d' | '90d' | '12m' | 'all';
export type DealOutcome = 'open' | 'won' | 'lost';
export type DealAttention = 'overdue' | 'stalled';

export type BoardStage = Pick<PipelineStage, 'id' | 'name' | 'color' | 'isWon' | 'isLost' | 'order'>;

/** GET /deals item, and the body of POST /deals and PUT /deals/:id responses. */
export interface BoardDeal extends Omit<Deal, 'expectedCloseDate' | 'closedAt' | 'createdAt' | 'updatedAt'> {
  notes: string | null;
  expectedCloseDate: string | null;
  closedAt: string | null;
  createdAt: string;
  updatedAt: string;
  lead: { id: string; fullName: string; companyName: string | null; phone: string | null };
  owner: { id: string; name: string };
  pipelineStage: BoardStage;
  /** When the deal entered its current stage. Estimated for deals older than stage history. */
  stageEnteredAt: string;
  daysInStage: number;
  /** Open, and the expected close date is before today. */
  isOverdue: boolean;
  /** Open, and 14 days without a stage change or an activity on its lead. */
  isStalled: boolean;
}

export interface StageHistoryEntry {
  id: string;
  stageId: string | null;
  stageName: string;
  color: string;
  enteredAt: string;
  leftAt: string | null;
  /** Backfilled rather than recorded. */
  estimated: boolean;
}

/** GET /deals/:id */
export interface DealDetail extends Omit<BoardDeal, 'lead'> {
  lead: Lead;
  stageHistory: StageHistoryEntry[];
}

/**
 * Query params of /company/deals, forwarded unchanged to GET /deals and /exports/deals.
 * `deal` is page-only: it opens that deal's panel.
 */
export type DealBoardParam =
  | 'pipeline' | 'stage' | 'owner' | 'outcome' | 'attention' | 'search'
  | 'minValue' | 'maxValue' | 'createdFrom' | 'createdTo' | 'closedFrom' | 'closedTo'
  | 'reachedStage' | 'deal';

/** GET /analytics/funnel?range=&pipeline= — deals created in the range, by the furthest stage reached. */
export interface FunnelStageRow {
  stageId: string;
  stage: string;
  color: string;
  isWon: boolean;
  /** Deals that reached this stage or a later one. Never increases down the funnel. */
  reached: number;
  reachedValue: number;
  /** Deals sitting in this stage now. */
  current: number;
  currentValue: number;
  /** reached / previous stage's reached; null for the first stage or when that is 0. */
  conversionFromPrev: number | null;
  /** Lost after getting this far and no further. */
  lostHere: number;
  /** Mean days spent here over recorded, completed stays; null without data. */
  avgDays: number | null;
}

export interface FunnelResponse {
  range: AnalyticsRange;
  /** ISO start of the range, null for 'all'. Use it to build record links. */
  rangeStart: string | null;
  pipeline: { id: string; name: string } | null;
  funnel: FunnelStageRow[];
  totalDeals: number;
  won: number;
  lost: number;
  /** won / totalDeals, 0..1 */
  overallConversion: number;
  /** Stage entered with the lowest conversionFromPrev, when below 1. */
  biggestDropStageId: string | null;
  /** True when some deals predate stage history, so their path is estimated. */
  hasEstimates: boolean;
}

export interface DashboardKpis {
  totalLeads: number;
  totalDeals: number;
  wonRevenue: number;
  conversionRate: number;
}

/** Added to the existing GET /dashboard payload; existing fields stay. */
export interface DashboardAdditions {
  /** Same-length period immediately before; null when range is 'all'. */
  previous: DashboardKpis | null;
  /** ISO start of the range, null for 'all'. Use it to build record links. */
  rangeStart: string | null;
  /** Default pipeline as it stands now, ignoring the range. Not gated by plan. */
  pipelineNow: { pipelineId: string; stages: (BoardStage & { count: number; value: number })[] } | null;
}

/** GET /dashboard/attention */
export interface DashboardAttention {
  overdueDeals: { count: number; value: number; items: BoardDeal[] };
  stalledDeals: { count: number; value: number; items: BoardDeal[] };
  /** New or contacted leads, at least 7 days old, with no activity in the last 7 days. */
  leadsWithoutFollowUp: {
    count: number;
    items: Pick<Lead, 'id' | 'fullName' | 'companyName' | 'phone' | 'status'>[];
  };
}
