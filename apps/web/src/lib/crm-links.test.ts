import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAnalyticsLink,
  buildAttentionLink,
  buildDashboardKpiLinks,
  buildDealItemLink,
  buildDealsLink,
  buildFunnelStageLink,
  buildLeadItemLink,
  buildLeadSourceLink,
  buildLeadsLink,
  buildPipelineStageLink,
  computeKpiDelta,
  formatFilterDateLabel,
  getRangeComparisonLabel,
  getRangeLabel,
  normalizeDealLabel,
  parseAnalyticsRange,
  parseAnalyticsTab,
  toDateInputValue,
} from './crm-links';

test('parseAnalyticsRange returns valid ranges and falls back cleanly', () => {
  assert.equal(parseAnalyticsRange('7d'), '7d');
  assert.equal(parseAnalyticsRange('30d'), '30d');
  assert.equal(parseAnalyticsRange('90d'), '90d');
  assert.equal(parseAnalyticsRange('12m'), '12m');
  assert.equal(parseAnalyticsRange('all'), 'all');
  assert.equal(parseAnalyticsRange('invalid'), '30d');
  assert.equal(parseAnalyticsRange(null, '90d'), '90d');
});

test('parseAnalyticsTab returns valid tabs and falls back to funnel', () => {
  assert.equal(parseAnalyticsTab('funnel'), 'funnel');
  assert.equal(parseAnalyticsTab('attribution'), 'attribution');
  assert.equal(parseAnalyticsTab('forecast'), 'forecast');
  assert.equal(parseAnalyticsTab('velocity'), 'velocity');
  assert.equal(parseAnalyticsTab('other'), 'funnel');
  assert.equal(parseAnalyticsTab(undefined), 'funnel');
});

test('range labels and comparison labels match every AnalyticsRange', () => {
  assert.equal(getRangeLabel('7d'), 'Last 7 days');
  assert.equal(getRangeLabel('30d'), 'Last 30 days');
  assert.equal(getRangeLabel('90d'), 'Last 90 days');
  assert.equal(getRangeLabel('12m'), 'Last 12 months');
  assert.equal(getRangeLabel('all'), 'All time');

  assert.equal(getRangeComparisonLabel('7d'), 'vs previous 7 days');
  assert.equal(getRangeComparisonLabel('30d'), 'vs previous 30 days');
  assert.equal(getRangeComparisonLabel('90d'), 'vs previous 90 days');
  assert.equal(getRangeComparisonLabel('12m'), 'vs previous 12 months');
  assert.equal(getRangeComparisonLabel('all'), null);
});

test('normalizeDealLabel handles industry presets and custom labels', () => {
  assert.deepEqual(normalizeDealLabel(undefined), {
    plural: 'Deals',
    pluralLower: 'deals',
    singular: 'Deal',
    singularLower: 'deal',
  });
  assert.deepEqual(normalizeDealLabel('Projects'), {
    plural: 'Projects',
    pluralLower: 'projects',
    singular: 'Project',
    singularLower: 'project',
  });
  assert.deepEqual(normalizeDealLabel('Properties'), {
    plural: 'Properties',
    pluralLower: 'properties',
    singular: 'Property',
    singularLower: 'property',
  });
  assert.deepEqual(normalizeDealLabel('Policies'), {
    plural: 'Policies',
    pluralLower: 'policies',
    singular: 'Policy',
    singularLower: 'policy',
  });
  assert.deepEqual(normalizeDealLabel('Opportunities'), {
    plural: 'Opportunities',
    pluralLower: 'opportunities',
    singular: 'Opportunity',
    singularLower: 'opportunity',
  });
});

test('computeKpiDelta handles relative positive, negative, flat, zero, null, and all range', () => {
  const up = computeKpiDelta({ current: 120, previous: 100, kind: 'relative', range: '30d' });
  assert.equal(up?.direction, 'up');
  assert.equal(up?.valueText, '+20%');
  assert.equal(up?.comparisonText, 'vs previous 30 days');

  const down = computeKpiDelta({ current: 85, previous: 100, kind: 'relative', range: '7d' });
  assert.equal(down?.direction, 'down');
  assert.equal(down?.valueText, '-15%');
  assert.equal(down?.comparisonText, 'vs previous 7 days');

  const flat = computeKpiDelta({ current: 50, previous: 50, kind: 'relative', range: '90d' });
  assert.equal(flat?.direction, 'flat');
  assert.equal(flat?.valueText, '0%');

  const fromZero = computeKpiDelta({ current: 5, previous: 0, kind: 'relative', range: '30d' });
  assert.equal(fromZero?.direction, 'up');
  assert.equal(fromZero?.valueText, 'Up from 0');

  const bothZero = computeKpiDelta({ current: 0, previous: 0, kind: 'relative', range: '30d' });
  assert.equal(bothZero?.direction, 'flat');
  assert.equal(bothZero?.valueText, 'No change');

  assert.equal(
    computeKpiDelta({ current: 10, previous: null, kind: 'relative', range: '30d' }),
    null
  );
  assert.equal(
    computeKpiDelta({ current: 10, previous: 8, kind: 'relative', range: 'all' }),
    null
  );
});

test('computeKpiDelta handles conversion rate in percentage points', () => {
  const upPts = computeKpiDelta({ current: 0.25, previous: 0.2, kind: 'points', range: '30d' });
  assert.equal(upPts?.direction, 'up');
  assert.equal(upPts?.valueText, '+5.0 pts');
  assert.equal(upPts?.comparisonText, 'vs previous 30 days');

  const downPts = computeKpiDelta({ current: 0.125, previous: 0.15, kind: 'points', range: '12m' });
  assert.equal(downPts?.direction, 'down');
  assert.equal(downPts?.valueText, '-2.5 pts');
  assert.equal(downPts?.comparisonText, 'vs previous 12 months');

  const flatPts = computeKpiDelta({ current: 0.2, previous: 0.2, kind: 'points', range: '30d' });
  assert.equal(flatPts?.direction, 'flat');
  assert.equal(flatPts?.valueText, '0.0 pts');

  const fromZeroPts = computeKpiDelta({ current: 0.1, previous: 0, kind: 'points', range: '30d' });
  assert.equal(fromZeroPts?.direction, 'up');
  assert.equal(fromZeroPts?.valueText, '+10.0 pts');
});

test('buildFunnelStageLink forwards pipeline, reachedStage, and API rangeStart verbatim', () => {
  const rangeStart = '2026-11-26T00:00:00.000Z';
  assert.equal(
    buildFunnelStageLink({ pipelineId: 'pipe-1', stageId: 'stg-3', rangeStart }),
    `/company/deals?pipeline=pipe-1&reachedStage=stg-3&createdFrom=${encodeURIComponent(rangeStart)}`
  );

  assert.equal(
    buildFunnelStageLink({ pipelineId: 'pipe-1', stageId: 'stg-3', rangeStart: null }),
    '/company/deals?pipeline=pipe-1&reachedStage=stg-3'
  );
});

test('buildPipelineStageLink targets current pipeline and stage without date range', () => {
  assert.equal(
    buildPipelineStageLink({ pipelineId: 'pipe-default', stageId: 'stg-2' }),
    '/company/deals?pipeline=pipe-default&stage=stg-2'
  );
});

test('buildAttentionLink and item links match deals and leads contracts', () => {
  assert.equal(buildAttentionLink('overdue'), '/company/deals?attention=overdue');
  assert.equal(buildAttentionLink('stalled'), '/company/deals?attention=stalled');
  assert.equal(buildAttentionLink('no_follow_up'), '/company/leads?attention=no_follow_up');
  assert.equal(buildDealItemLink('deal-99'), '/company/deals?deal=deal-99');
  assert.equal(
    buildLeadItemLink({ fullName: 'Budi Santoso' }),
    '/company/leads?search=Budi+Santoso'
  );
});

test('buildDashboardKpiLinks and buildLeadSourceLink use rangeStart from API', () => {
  const rangeStart = '2026-11-26T00:00:00.000Z';
  const encoded = encodeURIComponent(rangeStart);

  assert.deepEqual(buildDashboardKpiLinks(rangeStart), {
    wonRevenue: `/company/deals?outcome=won&closedFrom=${encoded}`,
    newLeads: `/company/leads?createdFrom=${encoded}`,
    deals: `/company/deals?createdFrom=${encoded}`,
  });

  assert.deepEqual(buildDashboardKpiLinks(null), {
    wonRevenue: '/company/deals?outcome=won',
    newLeads: '/company/leads',
    deals: '/company/deals',
  });

  assert.equal(
    buildLeadSourceLink('Website form', rangeStart),
    `/company/leads?source=Website+form&createdFrom=${encoded}`
  );
  assert.equal(
    buildLeadSourceLink('Referral', null),
    '/company/leads?source=Referral'
  );
});

test('buildDealsLink, buildLeadsLink, and buildAnalyticsLink omit empty parameters', () => {
  assert.equal(buildDealsLink({ pipeline: '', stage: null, outcome: undefined }), '/company/deals');
  assert.equal(buildLeadsLink({ source: '', createdFrom: null }), '/company/leads');
  assert.equal(
    buildAnalyticsLink({ tab: 'funnel', range: '90d', pipeline: 'pipe-2' }),
    '/company/analytics?tab=funnel&range=90d&pipeline=pipe-2'
  );
  assert.equal(
    buildAnalyticsLink({ tab: 'velocity', range: '30d', pipeline: null }),
    '/company/analytics?tab=velocity&range=30d'
  );
});

test('date helpers convert ISO timestamps for input fields and readable chips', () => {
  assert.equal(toDateInputValue(new Date(2026, 10, 26, 0, 30).toISOString()), '2026-11-26');
  assert.equal(toDateInputValue('2026-11-26'), '2026-11-26');
  assert.equal(toDateInputValue(''), '');
  assert.equal(toDateInputValue('not-a-date'), '');

  assert.equal(formatFilterDateLabel(new Date(2026, 10, 26, 0, 30).toISOString()), 'Nov 26, 2026');
  assert.equal(formatFilterDateLabel('2026-04-01'), 'Apr 1, 2026');
});
