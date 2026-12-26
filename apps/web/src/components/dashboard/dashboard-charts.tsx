import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowUpRight,
  BarChart3,
  Clock,
  Layers,
  Repeat,
  TrendingUp,
  UserPlus,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { TooltipProps } from 'recharts';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { buildLeadSourceLink, type DealLabelForms } from '@/lib/crm-links';
import { formatCurrency } from '@/lib/utils';

type ChartDatum = { name: string; value: number };

const BAR_TONE_CLASSES = [
  'text-primary',
  'text-secondary',
  'text-tertiary',
  'text-primary-container',
  'text-on-surface-variant',
] as const;

function formatCompactCurrency(value: number) {
  return new Intl.NumberFormat('id-ID', {
    notation: 'compact',
    compactDisplay: 'short',
    maximumFractionDigits: 1,
  }).format(value);
}

function ChartEmptyState({ label }: { label: string }) {
  return (
    <div className="flex h-full min-h-56 items-center justify-center rounded-xl bg-surface-container-low px-6 text-center">
      <div>
        <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-surface-container text-primary">
          <BarChart3 className="h-5 w-5" aria-hidden="true" />
        </div>
        <p className="text-sm font-semibold text-on-surface">No data yet</p>
        <p className="mt-1 max-w-xs text-sm text-on-surface-variant">{label}</p>
      </div>
    </div>
  );
}

function DashboardTooltip({ active, payload, label }: TooltipProps<number, string>) {
  if (!active || !payload?.length) return null;

  const value = Number(payload[0]?.value ?? 0);
  const name = payload[0]?.name || 'Value';
  const isRevenue = name === 'Revenue' || payload[0]?.dataKey === 'revenue';

  return (
    <div className="rounded-lg bg-surface-container-lowest px-3 py-2 text-sm shadow-editorial">
      <p className="font-semibold text-on-surface">{label}</p>
      <p className="text-on-surface-variant">
        {isRevenue ? formatCurrency(value) : value.toLocaleString('id-ID')}
      </p>
    </div>
  );
}

export function RevenueChartCard({
  data,
  dealLabel,
}: {
  data: { month: string; revenue: number }[];
  dealLabel: DealLabelForms;
}) {
  const hasData = data.some((item) => item.revenue > 0);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-on-surface">
          <TrendingUp className="h-5 w-5 text-secondary" aria-hidden="true" />
          Revenue over time
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="h-64 sm:h-72 lg:h-80">
          {hasData ? (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data} margin={{ left: 0, right: 20, top: 12 }}>
                <CartesianGrid className="stroke-outline-variant/50" vertical={false} />
                <XAxis
                  dataKey="month"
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
                  tickFormatter={(value: number) => formatCompactCurrency(value)}
                />
                <Tooltip content={<DashboardTooltip />} />
                <Line
                  type="monotone"
                  dataKey="revenue"
                  name="Revenue"
                  stroke="currentColor"
                  className="text-secondary"
                  strokeWidth={3}
                  dot={{ fill: 'currentColor', r: 4, strokeWidth: 0 }}
                  activeDot={{ r: 6, fill: 'currentColor' }}
                />
              </LineChart>
            </ResponsiveContainer>
          ) : (
            <ChartEmptyState
              label={`Mark ${dealLabel.pluralLower} as won to see revenue movement across this period.`}
            />
          )}
        </div>
      </CardContent>
    </Card>
  );
}

export function LeadsBySourceCard({
  data,
  rangeStart,
}: {
  data: ChartDatum[];
  rangeStart: string | null;
}) {
  const navigate = useNavigate();
  const hasData = data.some((item) => item.value > 0);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-on-surface">
          <BarChart3 className="h-5 w-5 text-primary" aria-hidden="true" />
          Leads by source
        </CardTitle>
        {hasData && (
          <p className="text-sm text-on-surface-variant">
            Select a bar or source below to view matching leads.
          </p>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="h-60 sm:h-64">
          {hasData ? (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data} margin={{ left: -18, right: 8, top: 12 }}>
                <CartesianGrid className="stroke-outline-variant/50" vertical={false} />
                <XAxis
                  dataKey="name"
                  className="text-xs text-on-surface-variant"
                  tick={{ fill: 'currentColor', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  className="text-xs text-on-surface-variant"
                  tick={{ fill: 'currentColor', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip content={<DashboardTooltip />} />
                <Bar
                  dataKey="value"
                  name="Leads"
                  radius={[6, 6, 0, 0]}
                  cursor="pointer"
                  onClick={(entry) => {
                    const source = typeof entry?.name === 'string' ? entry.name : '';
                    if (source) {
                      navigate(buildLeadSourceLink(source, rangeStart));
                    }
                  }}
                >
                  {data.map((entry, index) => (
                    <Cell
                      key={entry.name}
                      fill="currentColor"
                      className={BAR_TONE_CLASSES[index % BAR_TONE_CLASSES.length]}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <ChartEmptyState label="Create leads with source values to see acquisition channels here." />
          )}
        </div>

        {hasData && (
          <div className="flex flex-wrap gap-2" aria-label="Filter leads by source">
            {data.map((entry) => (
              <Link
                key={entry.name}
                to={buildLeadSourceLink(entry.name, rangeStart)}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-surface-container-lowest px-3 py-1.5 text-xs font-medium text-on-surface transition-colors hover:bg-surface-container-high focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <span>{entry.name}</span>
                <span className="font-bold text-primary">
                  {entry.value.toLocaleString('id-ID')}
                </span>
                <ArrowUpRight className="h-3.5 w-3.5 text-on-surface-variant" aria-hidden="true" />
              </Link>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function LeadsOverTimeCard({ data }: { data: { month: string; leads: number }[] }) {
  const hasData = data.some((item) => item.leads > 0);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-on-surface">
          <UserPlus className="h-5 w-5 text-secondary" aria-hidden="true" />
          Leads over time
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="h-60 sm:h-64">
          {hasData ? (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data} margin={{ left: -18, right: 8, top: 12 }}>
                <CartesianGrid className="stroke-outline-variant/50" vertical={false} />
                <XAxis
                  dataKey="month"
                  className="text-xs text-on-surface-variant"
                  tick={{ fill: 'currentColor', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  className="text-xs text-on-surface-variant"
                  tick={{ fill: 'currentColor', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip content={<DashboardTooltip />} />
                <Bar
                  dataKey="leads"
                  name="Leads"
                  radius={[6, 6, 0, 0]}
                  fill="currentColor"
                  className="text-primary"
                />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <ChartEmptyState label="Leads created in the selected period will appear here month by month." />
          )}
        </div>
      </CardContent>
    </Card>
  );
}

export function AgencyMetricsRow({
  proposalPipelineValue,
  avgDealCycleDays,
  repeatClientCount,
  dealLabel,
}: {
  proposalPipelineValue: number;
  avgDealCycleDays: number;
  repeatClientCount: number;
  dealLabel: DealLabelForms;
}) {
  const items = [
    {
      icon: Layers,
      label: 'Proposal pipeline',
      value: formatCurrency(proposalPipelineValue),
      detail: `Open ${dealLabel.pluralLower} in proposal or negotiation stages`,
      tone: 'bg-primary/10 text-primary',
    },
    {
      icon: Clock,
      label: `Avg ${dealLabel.singularLower} cycle`,
      value: `${avgDealCycleDays} days`,
      detail: `Average days from ${dealLabel.singularLower} created to closed won`,
      tone: 'bg-secondary/15 text-secondary',
    },
    {
      icon: Repeat,
      label: 'Repeat clients',
      value: repeatClientCount.toLocaleString('id-ID'),
      detail: 'Companies with more than one lead',
      tone: 'bg-tertiary/15 text-tertiary',
    },
  ];

  return (
    <section aria-label="Additional metrics" className="grid gap-4 md:grid-cols-3">
      {items.map((item) => {
        const Icon = item.icon;
        return (
          <Card key={item.label}>
            <CardContent className="pt-1">
              <div className="flex items-center gap-3">
                <div className={`rounded-lg p-2.5 ${item.tone}`}>
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </div>
                <p className="text-xs font-semibold uppercase tracking-wide text-on-surface-variant">
                  {item.label}
                </p>
              </div>
              <p className="mt-4 text-2xl font-bold text-on-surface">{item.value}</p>
              <p className="mt-1.5 text-sm text-on-surface-variant">{item.detail}</p>
            </CardContent>
          </Card>
        );
      })}
    </section>
  );
}

export function RevenueByServiceTypeCard({
  data,
  dealLabel,
}: {
  data: ChartDatum[];
  dealLabel: DealLabelForms;
}) {
  const hasData = data.some((item) => item.value > 0);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-on-surface">
          <BarChart3 className="h-5 w-5 text-secondary" aria-hidden="true" />
          Revenue by service type
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="h-64 sm:h-72">
          {hasData ? (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data} margin={{ left: 0, right: 8, top: 12 }}>
                <CartesianGrid className="stroke-outline-variant/50" vertical={false} />
                <XAxis
                  dataKey="name"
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
                  tickFormatter={(value: number) => formatCompactCurrency(value)}
                />
                <Tooltip content={<DashboardTooltip />} />
                <Bar dataKey="value" name="Revenue" radius={[6, 6, 0, 0]}>
                  {data.map((entry, index) => (
                    <Cell
                      key={entry.name}
                      fill="currentColor"
                      className={BAR_TONE_CLASSES[index % BAR_TONE_CLASSES.length]}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <ChartEmptyState
              label={`Win ${dealLabel.pluralLower} linked to leads with service types to see revenue breakdown.`}
            />
          )}
        </div>
      </CardContent>
    </Card>
  );
}
