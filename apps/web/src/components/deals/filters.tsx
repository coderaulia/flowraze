import { useEffect, useRef, useState } from 'react';
import { AlertCircle, PauseCircle, Search, SlidersHorizontal, X } from 'lucide-react';
import { Input, type InputProps } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import type { BoardStage } from '@/types/crm-views';
import { SELECT_MENU } from './format';

function DebouncedInput({
  value,
  onCommit,
  ...props
}: Omit<InputProps, 'value' | 'onChange'> & { value: string; onCommit: (value: string) => void }) {
  const [draft, setDraft] = useState(value);
  const commit = useRef(onCommit);
  useEffect(() => {
    commit.current = onCommit;
  });

  // Back, Clear all and chips change the URL from outside.
  useEffect(() => setDraft(value), [value]);
  useEffect(() => {
    if (draft === value) return;
    const timer = window.setTimeout(() => commit.current(draft), 300);
    return () => window.clearTimeout(timer);
  }, [draft, value]);

  return <Input {...props} value={draft} onChange={(event) => setDraft(event.target.value)} />;
}

function FilterSelect({
  label,
  value,
  allLabel,
  options,
  onChange,
}: {
  label: string;
  value: string;
  allLabel: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <Select value={value || 'all'} onValueChange={onChange}>
      <SelectTrigger aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent className={SELECT_MENU}>
        <SelectItem value="all">{allLabel}</SelectItem>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function BoardFilters({
  params,
  stages,
  owners,
  chips,
  onChange,
  onClear,
}: {
  params: URLSearchParams;
  stages: BoardStage[];
  owners: { id: string; name: string }[];
  chips: { key: string; label: string }[];
  onChange: (key: string, value: string) => void;
  onClear: () => void;
}) {
  // Phones start with the filters folded so the board stays in reach.
  const [isExpanded, setIsExpanded] = useState(false);
  const get = (key: string) => params.get(key) ?? '';
  const toggle = (key: string, value: string) => onChange(key, get(key) === value ? '' : value);
  const quickFilters = [
    { key: 'outcome', value: 'open', label: 'Open' },
    { key: 'outcome', value: 'won', label: 'Won' },
    { key: 'outcome', value: 'lost', label: 'Lost' },
    { key: 'attention', value: 'overdue', label: 'Overdue', icon: AlertCircle },
    { key: 'attention', value: 'stalled', label: 'Stalled', icon: PauseCircle },
  ];

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-on-surface-variant" aria-hidden />
          <DebouncedInput
            className="pl-10"
            aria-label="Search"
            placeholder="Search…"
            value={get('search')}
            onCommit={(value) => onChange('search', value)}
          />
        </div>
        <div id="board-filters" className={cn('gap-3 sm:contents', isExpanded ? 'grid' : 'hidden')}>
          <FilterSelect
            label="Stage"
            allLabel="All stages"
            value={get('stage')}
            options={stages.map((stage) => ({ value: stage.id, label: stage.name }))}
            onChange={(value) => onChange('stage', value)}
          />
          {owners.length > 1 && (
            <FilterSelect
              label="Owner"
              allLabel="All owners"
              value={get('owner')}
              options={owners.map((owner) => ({ value: owner.id, label: owner.name }))}
              onChange={(value) => onChange('owner', value)}
            />
          )}
          <FilterSelect
            label="Status"
            allLabel="All statuses"
            value={get('status')}
            options={[{ value: 'active', label: 'Active' }, { value: 'closed', label: 'Closed' }]}
            onChange={(value) => onChange('status', value)}
          />
          <DebouncedInput
            type="number"
            min="0"
            aria-label="Minimum value"
            placeholder="Min value"
            value={get('minValue')}
            onCommit={(value) => onChange('minValue', value)}
          />
          <DebouncedInput
            type="number"
            min="0"
            aria-label="Maximum value"
            placeholder="Max value"
            value={get('maxValue')}
            onCommit={(value) => onChange('maxValue', value)}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Quick filters">
        <button
          type="button"
          aria-expanded={isExpanded}
          aria-controls="board-filters"
          onClick={() => setIsExpanded((open) => !open)}
          className="inline-flex h-8 items-center gap-1.5 rounded-full bg-surface-container px-3 text-xs font-semibold text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 sm:hidden"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden />
          {isExpanded ? 'Fewer filters' : 'More filters'}
        </button>
        {quickFilters.map(({ key, value, label, icon: Icon }) => {
          const pressed = get(key) === value;
          return (
            <button
              key={value}
              type="button"
              aria-pressed={pressed}
              onClick={() => toggle(key, value)}
              className={cn(
                'inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50',
                pressed ? 'bg-primary text-on-primary' : 'bg-surface-container text-primary hover:bg-surface-container-high'
              )}
            >
              {Icon && <Icon className="h-3.5 w-3.5" aria-hidden />}
              {label}
            </button>
          );
        })}
      </div>

      {chips.length > 0 && (
        <div className="flex flex-wrap items-center gap-2" aria-label="Active filters" role="group">
          {chips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              aria-label={`Remove filter ${chip.label}`}
              onClick={() => onChange(chip.key, '')}
              className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary hover:bg-primary/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
            >
              <span className="truncate">{chip.label}</span>
              <X className="h-3 w-3 shrink-0" aria-hidden />
            </button>
          ))}
          <button
            type="button"
            onClick={onClear}
            className="rounded px-1 text-xs font-semibold text-primary underline underline-offset-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
          >
            Clear all
          </button>
        </div>
      )}
    </div>
  );
}
