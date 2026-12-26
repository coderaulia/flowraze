import { COMPANY_ROUTES } from './routes';
import type { AnalyticsRange, DealBoardParam } from '@/types/crm-views';

export type AnalyticsTab = 'funnel' | 'attribution' | 'forecast' | 'velocity';

export const ANALYTICS_RANGES: readonly AnalyticsRange[] = ['7d', '30d', '90d', '12m', 'all'];

export const RANGE_OPTIONS: readonly { value: AnalyticsRange; label: string }[] = [
  { value: '7d', label: '7D' },
  { value: '30d', label: '30D' },
  { value: '90d', label: '90D' },
  { value: '12m', label: '12M' },
  { value: 'all', label: 'All' },
];

export const ANALYTICS_TABS: readonly AnalyticsTab[] = [
  'funnel',
  'attribution',
  'forecast',
  'velocity',
];

export function parseAnalyticsRange(
  value: string | null | undefined,
  fallback: AnalyticsRange = '30d'
): AnalyticsRange {
  if (value && (ANALYTICS_RANGES as readonly string[]).includes(value)) {
    return value as AnalyticsRange;
  }
  return fallback;
}

export function parseAnalyticsTab(
  value: string | null | undefined,
  fallback: AnalyticsTab = 'funnel'
): AnalyticsTab {
  if (value && (ANALYTICS_TABS as readonly string[]).includes(value)) {
    return value as AnalyticsTab;
  }
  return fallback;
}

export function getRangeLabel(range: AnalyticsRange): string {
  switch (range) {
    case '7d':
      return 'Last 7 days';
    case '30d':
      return 'Last 30 days';
    case '90d':
      return 'Last 90 days';
    case '12m':
      return 'Last 12 months';
    case 'all':
      return 'All time';
  }
}

export function getRangeComparisonLabel(range: AnalyticsRange): string | null {
  switch (range) {
    case '7d':
      return 'vs previous 7 days';
    case '30d':
      return 'vs previous 30 days';
    case '90d':
      return 'vs previous 90 days';
    case '12m':
      return 'vs previous 12 months';
    case 'all':
      return null;
  }
}

export interface DealLabelForms {
  plural: string;
  pluralLower: string;
  singular: string;
  singularLower: string;
}

const KNOWN_SINGULARS: Record<string, string> = {
  deals: 'Deal',
  projects: 'Project',
  properties: 'Property',
  policies: 'Policy',
};

export function normalizeDealLabel(dealLabel?: string | null): DealLabelForms {
  const trimmed = dealLabel?.trim();
  const plural = trimmed && trimmed.length > 0 ? trimmed : 'Deals';
  const pluralLower = plural.toLowerCase();

  let singular: string;
  if (KNOWN_SINGULARS[pluralLower]) {
    singular = KNOWN_SINGULARS[pluralLower];
  } else if (plural.length > 3 && pluralLower.endsWith('ies')) {
    singular = `${plural.slice(0, -3)}y`;
  } else if (plural.length > 1 && pluralLower.endsWith('s') && !pluralLower.endsWith('ss')) {
    singular = plural.slice(0, -1);
  } else {
    singular = plural;
  }

  return {
    plural,
    pluralLower,
    singular,
    singularLower: singular.toLowerCase(),
  };
}

export type DeltaDirection = 'up' | 'down' | 'flat';

export interface KpiDelta {
  direction: DeltaDirection;
  valueText: string;
  comparisonText: string;
  ariaLabel: string;
}

function formatSignedPercent(value: number): string {
  const abs = Math.abs(value);
  const rounded = abs >= 100 ? Math.round(abs).toString() : Number(abs.toFixed(1)).toString();
  return `${value > 0 ? '+' : '-'}${rounded}%`;
}

export function computeKpiDelta(options: {
  current: number;
  previous: number | null | undefined;
  kind: 'relative' | 'points';
  range: AnalyticsRange;
}): KpiDelta | null {
  const { current, previous, kind, range } = options;
  const comparisonText = getRangeComparisonLabel(range);

  if (previous === null || previous === undefined || !comparisonText) {
    return null;
  }

  if (kind === 'points') {
    const diffPts = (current - previous) * 100;
    if (Math.abs(diffPts) < 0.05) {
      return {
        direction: 'flat',
        valueText: '0.0 pts',
        comparisonText,
        ariaLabel: `No change (0.0 percentage points) ${comparisonText}`,
      };
    }
    const direction: DeltaDirection = diffPts > 0 ? 'up' : 'down';
    const absPts = Math.abs(diffPts).toFixed(1);
    const valueText = `${diffPts > 0 ? '+' : '-'}${absPts} pts`;
    return {
      direction,
      valueText,
      comparisonText,
      ariaLabel: `${direction === 'up' ? 'Up' : 'Down'} ${absPts} percentage points ${comparisonText}`,
    };
  }

  if (previous === 0) {
    if (current === 0) {
      return {
        direction: 'flat',
        valueText: 'No change',
        comparisonText,
        ariaLabel: `No change ${comparisonText}`,
      };
    }
    if (current > 0) {
      return {
        direction: 'up',
        valueText: 'Up from 0',
        comparisonText,
        ariaLabel: `Up from 0 ${comparisonText}`,
      };
    }
    return {
      direction: 'down',
      valueText: 'Down from 0',
      comparisonText,
      ariaLabel: `Down from 0 ${comparisonText}`,
    };
  }

  const pctChange = ((current - previous) / Math.abs(previous)) * 100;
  if (Math.abs(pctChange) < 0.05) {
    return {
      direction: 'flat',
      valueText: '0%',
      comparisonText,
      ariaLabel: `No change (0%) ${comparisonText}`,
    };
  }

  const direction: DeltaDirection = pctChange > 0 ? 'up' : 'down';
  const valueText = formatSignedPercent(pctChange);
  return {
    direction,
    valueText,
    comparisonText,
    ariaLabel: `${direction === 'up' ? 'Up' : 'Down'} ${valueText.slice(1)} ${comparisonText}`,
  };
}

function appendNonEmpty(
  searchParams: URLSearchParams,
  key: string,
  value: string | number | null | undefined
) {
  if (value === null || value === undefined) return;
  const text = String(value).trim();
  if (text.length > 0) {
    searchParams.set(key, text);
  }
}

export function buildDealsLink(
  params: Partial<Record<DealBoardParam, string | number | null | undefined>>
): string {
  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    appendNonEmpty(searchParams, key, value);
  }
  const query = searchParams.toString();
  return query ? `${COMPANY_ROUTES.deals}?${query}` : COMPANY_ROUTES.deals;
}

export interface LeadLinkParams {
  attention?: 'no_follow_up' | null;
  source?: string | null;
  status?: string | null;
  search?: string | null;
  createdFrom?: string | null;
  createdTo?: string | null;
}

export function buildLeadsLink(params: LeadLinkParams): string {
  const searchParams = new URLSearchParams();
  appendNonEmpty(searchParams, 'attention', params.attention);
  appendNonEmpty(searchParams, 'source', params.source);
  appendNonEmpty(searchParams, 'status', params.status);
  appendNonEmpty(searchParams, 'search', params.search);
  appendNonEmpty(searchParams, 'createdFrom', params.createdFrom);
  appendNonEmpty(searchParams, 'createdTo', params.createdTo);
  const query = searchParams.toString();
  return query ? `${COMPANY_ROUTES.leads}?${query}` : COMPANY_ROUTES.leads;
}

export function buildAnalyticsLink(params: {
  tab?: AnalyticsTab | null;
  range?: AnalyticsRange | null;
  pipeline?: string | null;
}): string {
  const searchParams = new URLSearchParams();
  appendNonEmpty(searchParams, 'tab', params.tab);
  appendNonEmpty(searchParams, 'range', params.range);
  appendNonEmpty(searchParams, 'pipeline', params.pipeline);
  const query = searchParams.toString();
  return query ? `${COMPANY_ROUTES.analytics}?${query}` : COMPANY_ROUTES.analytics;
}

export function buildFunnelStageLink(options: {
  pipelineId?: string | null;
  stageId: string;
  rangeStart?: string | null;
}): string {
  return buildDealsLink({
    pipeline: options.pipelineId ?? undefined,
    reachedStage: options.stageId,
    createdFrom: options.rangeStart ?? undefined,
  });
}

export function buildPipelineStageLink(options: {
  pipelineId: string;
  stageId: string;
}): string {
  return buildDealsLink({
    pipeline: options.pipelineId,
    stage: options.stageId,
  });
}

export function buildAttentionLink(kind: 'overdue' | 'stalled' | 'no_follow_up'): string {
  if (kind === 'no_follow_up') {
    return buildLeadsLink({ attention: 'no_follow_up' });
  }
  return buildDealsLink({ attention: kind });
}

export function buildDealItemLink(dealId: string): string {
  return buildDealsLink({ deal: dealId });
}

export function buildLeadItemLink(lead: { fullName?: string | null }): string {
  return buildLeadsLink({ search: lead.fullName ?? undefined });
}

export function buildDashboardKpiLinks(rangeStart: string | null) {
  return {
    wonRevenue: buildDealsLink({
      outcome: 'won',
      closedFrom: rangeStart ?? undefined,
    }),
    newLeads: buildLeadsLink({
      createdFrom: rangeStart ?? undefined,
    }),
    deals: buildDealsLink({
      createdFrom: rangeStart ?? undefined,
    }),
  };
}

export function buildLeadSourceLink(source: string, rangeStart: string | null): string {
  return buildLeadsLink({
    source,
    createdFrom: rangeStart ?? undefined,
  });
}

export function toDateInputValue(value: string | null | undefined): string {
  if (!value) return '';
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return trimmed;
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    return '';
  }
  // A timestamp marks a moment, so show the viewer's calendar day.
  const pad = (part: number) => String(part).padStart(2, '0');
  return `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())}`;
}

export function formatFilterDateLabel(value: string | null | undefined): string {
  if (!value) return '';
  const ymd = toDateInputValue(value);
  if (!ymd) return value;
  const [yearStr, monthStr, dayStr] = ymd.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);
  if (!year || !month || !day) return value;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}
