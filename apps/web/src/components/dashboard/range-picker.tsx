import { CalendarRange } from 'lucide-react';
import { RANGE_OPTIONS } from '@/lib/crm-links';
import { cn } from '@/lib/utils';
import type { AnalyticsRange } from '@/types/crm-views';

interface RangePickerProps {
  value: AnalyticsRange;
  onChange: (range: AnalyticsRange) => void;
  className?: string;
}

export function RangePicker({ value, onChange, className }: RangePickerProps) {
  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-1 rounded-lg bg-surface-container px-2 py-1.5',
        className
      )}
      role="group"
      aria-label="Date range"
    >
      <CalendarRange className="mx-1 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
      {RANGE_OPTIONS.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          className={cn(
            'min-h-[36px] rounded px-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50',
            value === option.value
              ? 'bg-primary text-on-primary'
              : 'text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface'
          )}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
