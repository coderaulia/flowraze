import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { get } from '@/lib/api';
import { cn, formatCurrency } from '@/lib/utils';
import type { AnalyticsRange } from '@/types/crm-views';
import {
  AnalyticsEmptyState,
  AnalyticsErrorState,
  AnalyticsSkeleton,
  AnalyticsTooltip,
} from './analytics-shared';
import {
  CHART_BAR_TONES,
  formatCompactNumber,
  formatPercent,
} from './analytics-utils';

interface CampaignRow {
  id: string;
  name: string;
  channel: string;
  type: string | null;
  cost: number;
  leads: number;
  deals: number;
  wonDeals: number;
  revenue: number;
  costPerLead: number | null;
  roas: number | null;
  conversionRate: number;
}

interface AttributionData {
  range: AnalyticsRange;
  campaigns: CampaignRow[];
  totals: {
    cost: number;
    leads: number;
    deals: number;
    wonDeals: number;
    revenue: number;
    roas: number | null;
  };
}

interface AttributionPanelProps {
  range: AnalyticsRange;
  refreshNonce: number;
}

export function AttributionPanel({ range, refreshNonce }: AttributionPanelProps) {
  const [data, setData] = useState<AttributionData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [retryNonce, setRetryNonce] = useState(0);
  const requestIdRef = useRef(0);

  const loadAttribution = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setIsLoading(true);
    setError('');
    const res = await get<AttributionData>(`/analytics/attribution?range=${range}`);
    if (requestId !== requestIdRef.current) return;

    if (res.success && res.data) {
      setData(res.data);
    } else {
      setError(res.error || 'Could not load campaign attribution.');
    }
    setIsLoading(false);
  }, [range]);

  useEffect(() => {
    loadAttribution();
  }, [loadAttribution, refreshNonce, retryNonce]);

  const topChannels = useMemo(() => {
    if (!data) return [];
    const channelMap: Record<string, number> = {};
    for (const campaign of data.campaigns) {
      channelMap[campaign.channel] = (channelMap[campaign.channel] ?? 0) + campaign.revenue;
    }
    return Object.entries(channelMap)
      .map(([channel, revenue]) => ({ channel, revenue }))
      .sort((a, b) => b.revenue - a.revenue);
  }, [data]);

  if (isLoading && !data) return <AnalyticsSkeleton />;
  if (error && !data) {
    return <AnalyticsErrorState message={error} onRetry={() => setRetryNonce((n) => n + 1)} />;
  }
  if (!data || data.campaigns.length === 0) {
    return (
      <AnalyticsEmptyState description="Create campaigns and link leads to see attribution here." />
    );
  }

  return (
    <div className={cn('space-y-6 transition-opacity', isLoading && 'opacity-75')} aria-busy={isLoading}>
      {error && (
        <AnalyticsErrorState message={error} onRetry={() => setRetryNonce((n) => n + 1)} />
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: 'Campaigns', value: data.campaigns.length.toLocaleString('id-ID') },
          { label: 'Leads generated', value: data.totals.leads.toLocaleString('id-ID') },
          { label: 'Revenue won', value: formatCurrency(data.totals.revenue) },
          {
            label: 'Overall ROAS',
            value: data.totals.roas !== null ? `${data.totals.roas.toFixed(2)}x` : '—',
          },
        ].map(({ label, value }) => (
          <div key={label} className="rounded-xl bg-surface-container px-5 py-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-on-surface-variant">
              {label}
            </p>
            <p className="mt-2 text-xl font-bold text-on-surface">{value}</p>
          </div>
        ))}
      </div>

      {topChannels.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base text-on-surface">Revenue by channel</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topChannels} margin={{ left: 0, right: 12, top: 8 }}>
                  <CartesianGrid className="stroke-outline-variant/50" vertical={false} />
                  <XAxis
                    dataKey="channel"
                    className="text-xs text-on-surface-variant"
                    tick={{ fill: 'currentColor', fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    className="text-xs text-on-surface-variant"
                    tick={{ fill: 'currentColor', fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v: number) => formatCompactNumber(v)}
                  />
                  <Tooltip content={<AnalyticsTooltip />} />
                  <Bar dataKey="revenue" name="Revenue" radius={[6, 6, 0, 0]}>
                    {topChannels.map((entry, idx) => (
                      <Cell
                        key={entry.channel}
                        fill="currentColor"
                        className={CHART_BAR_TONES[idx % CHART_BAR_TONES.length]}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base text-on-surface">Campaign attribution</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="bg-surface-container-low text-left">
                {['Campaign', 'Channel', 'Leads', 'Won', 'Revenue', 'Cost/lead', 'ROAS', 'Conv.'].map(
                  (heading) => (
                    <th
                      key={heading}
                      className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-on-surface-variant"
                    >
                      {heading}
                    </th>
                  )
                )}
              </tr>
            </thead>
            <tbody>
              {data.campaigns.map((campaign, idx) => (
                <tr
                  key={campaign.id}
                  className={cn(
                    'transition-colors hover:bg-surface-container-high/50',
                    idx % 2 === 1 && 'bg-surface-container-low/50'
                  )}
                >
                  <td className="px-4 py-3 font-semibold text-on-surface">{campaign.name}</td>
                  <td className="px-4 py-3 capitalize text-on-surface-variant">
                    {campaign.channel}
                  </td>
                  <td className="px-4 py-3 text-on-surface">{campaign.leads}</td>
                  <td className="px-4 py-3 font-semibold text-on-surface">{campaign.wonDeals}</td>
                  <td className="px-4 py-3 font-semibold text-on-surface">
                    {formatCurrency(campaign.revenue)}
                  </td>
                  <td className="px-4 py-3 text-on-surface-variant">
                    {campaign.costPerLead !== null ? formatCurrency(campaign.costPerLead) : '—'}
                  </td>
                  <td className="px-4 py-3 text-on-surface-variant">
                    {campaign.roas !== null ? `${campaign.roas.toFixed(2)}x` : '—'}
                  </td>
                  <td className="px-4 py-3 text-on-surface-variant">
                    {formatPercent(campaign.conversionRate)}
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
