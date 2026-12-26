import { Link } from 'react-router-dom';
import {
  ArrowDownRight,
  ArrowUpRight,
  DollarSign,
  FolderOpen,
  Minus,
  TrendingUp,
  UserPlus,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import {
  buildDashboardKpiLinks,
  computeKpiDelta,
  type DealLabelForms,
  type KpiDelta,
} from '@/lib/crm-links';
import { cn, formatCurrency } from '@/lib/utils';
import type { AnalyticsRange, DashboardKpis } from '@/types/crm-views';

interface KpiGridProps {
  current: DashboardKpis;
  previous: DashboardKpis | null;
  range: AnalyticsRange;
  rangeStart: string | null;
  dealLabel: DealLabelForms;
}

function DeltaIndicator({ delta, fallbackText }: { delta: KpiDelta | null; fallbackText: string }) {
  if (!delta) {
    return <p className="mt-3 text-xs text-on-surface-variant">{fallbackText}</p>;
  }

  const Icon =
    delta.direction === 'up'
      ? ArrowUpRight
      : delta.direction === 'down'
        ? ArrowDownRight
        : Minus;

  const badgeTone =
    delta.direction === 'up'
      ? 'bg-secondary/15 text-on-surface'
      : delta.direction === 'down'
        ? 'bg-error/10 text-error'
        : 'bg-surface-container-high text-on-surface-variant';

  const iconTone =
    delta.direction === 'up'
      ? 'text-secondary'
      : delta.direction === 'down'
        ? 'text-error'
        : 'text-on-surface-variant';

  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs" aria-label={delta.ariaLabel}>
      <span
        className={cn(
          'inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold',
          badgeTone
        )}
      >
        <Icon className={cn('h-3.5 w-3.5 shrink-0', iconTone)} aria-hidden="true" />
        <span>{delta.valueText}</span>
      </span>
      <span className="text-on-surface-variant">{delta.comparisonText}</span>
    </div>
  );
}

function KpiCard({
  icon: Icon,
  label,
  value,
  subtitle,
  tone,
  delta,
  href,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  subtitle: string;
  tone: 'primary' | 'secondary' | 'tertiary' | 'neutral';
  delta: KpiDelta | null;
  href?: string;
}) {
  const toneClasses = {
    primary: 'bg-primary/10 text-primary',
    secondary: 'bg-secondary/15 text-secondary',
    tertiary: 'bg-tertiary/15 text-tertiary',
    neutral: 'bg-surface-container-high text-primary',
  };

  const inner = (
    <>
      <div className="flex items-start justify-between gap-3">
        <div className={cn('rounded-lg p-2.5', toneClasses[tone])}>
          <Icon className="h-5 w-5" aria-hidden="true" />
        </div>
        {href && (
          <ArrowUpRight
            className="h-4 w-4 text-on-surface-variant transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary"
            aria-hidden="true"
          />
        )}
      </div>
      <div className="mt-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-on-surface-variant">
          {label}
        </p>
        <p className="mt-1.5 text-2xl font-bold tracking-tight text-on-surface">{value}</p>
        <DeltaIndicator delta={delta} fallbackText={subtitle} />
      </div>
    </>
  );

  if (href) {
    return (
      <Link
        to={href}
        className="group block rounded-xl bg-surface-container p-5 transition-colors hover:bg-surface-container-high focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        {inner}
      </Link>
    );
  }

  return <div className="rounded-xl bg-surface-container p-5">{inner}</div>;
}

export function KpiGrid({ current, previous, range, rangeStart, dealLabel }: KpiGridProps) {
  const links = buildDashboardKpiLinks(rangeStart);

  const revenueDelta = computeKpiDelta({
    current: current.wonRevenue,
    previous: previous?.wonRevenue,
    kind: 'relative',
    range,
  });
  const leadsDelta = computeKpiDelta({
    current: current.totalLeads,
    previous: previous?.totalLeads,
    kind: 'relative',
    range,
  });
  const dealsDelta = computeKpiDelta({
    current: current.totalDeals,
    previous: previous?.totalDeals,
    kind: 'relative',
    range,
  });
  const conversionDelta = computeKpiDelta({
    current: current.conversionRate,
    previous: previous?.conversionRate,
    kind: 'points',
    range,
  });

  return (
    <section aria-label="Key metrics" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <KpiCard
        icon={DollarSign}
        label="Won revenue"
        value={formatCurrency(current.wonRevenue)}
        subtitle={`Closed-won ${dealLabel.pluralLower} across all time`}
        tone="primary"
        delta={revenueDelta}
        href={links.wonRevenue}
      />
      <KpiCard
        icon={UserPlus}
        label="New leads"
        value={current.totalLeads.toLocaleString('id-ID')}
        subtitle="Leads created across all time"
        tone="secondary"
        delta={leadsDelta}
        href={links.newLeads}
      />
      <KpiCard
        icon={FolderOpen}
        label={dealLabel.plural}
        value={current.totalDeals.toLocaleString('id-ID')}
        subtitle={`${dealLabel.plural} created across all time`}
        tone="tertiary"
        delta={dealsDelta}
        href={links.deals}
      />
      <KpiCard
        icon={TrendingUp}
        label="Conversion rate"
        value={`${(current.conversionRate * 100).toFixed(1)}%`}
        subtitle={`Won ${dealLabel.pluralLower} divided by leads`}
        tone="neutral"
        delta={conversionDelta}
      />
    </section>
  );
}
