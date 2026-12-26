import { useId, useMemo, useState, type KeyboardEvent } from 'react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import type { Lead } from '@/types';

const MAX_RESULTS = 30;

const leadLabel = (lead: Lead) => (lead.companyName ? `${lead.fullName} — ${lead.companyName}` : lead.fullName);

/** Type-to-search combobox. The list is in the flow so it works inside dialogs and columns. */
export function LeadPicker({
  id,
  leads,
  value,
  onChange,
  autoFocus,
}: {
  id?: string;
  leads: Lead[] | null;
  value: string;
  onChange: (leadId: string) => void;
  autoFocus?: boolean;
}) {
  const listId = useId();
  const [query, setQuery] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [active, setActive] = useState(0);
  const selected = leads?.find((lead) => lead.id === value);

  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (leads ?? []).filter((lead) => leadLabel(lead).toLowerCase().includes(needle));
  }, [leads, query]);
  const shown = matches.slice(0, MAX_RESULTS);

  const choose = (lead: Lead) => {
    onChange(lead.id);
    setIsOpen(false);
    setQuery('');
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setIsOpen(true);
      const step = event.key === 'ArrowDown' ? 1 : -1;
      const next = Math.max(0, Math.min(shown.length - 1, active + step));
      setActive(next);
      document.getElementById(`${listId}-${next}`)?.scrollIntoView({ block: 'nearest' });
    } else if (event.key === 'Enter' && isOpen) {
      event.preventDefault();
      const lead = shown[active];
      if (lead) choose(lead);
    } else if (event.key === 'Escape' && isOpen) {
      event.preventDefault();
      event.stopPropagation();
      setIsOpen(false);
    }
  };

  return (
    <div>
      <Input
        id={id}
        role="combobox"
        aria-label="Lead"
        aria-expanded={isOpen}
        aria-controls={listId}
        aria-activedescendant={isOpen && shown[active] ? `${listId}-${active}` : undefined}
        autoComplete="off"
        autoFocus={autoFocus}
        placeholder={leads ? 'Search leads…' : 'Loading leads…'}
        value={isOpen ? query : selected ? leadLabel(selected) : query}
        onFocus={() => {
          setIsOpen(true);
          setActive(0);
        }}
        onClick={() => setIsOpen(true)}
        onBlur={() => setIsOpen(false)}
        onChange={(event) => {
          setQuery(event.target.value);
          setIsOpen(true);
          setActive(0);
          if (value) onChange('');
        }}
        onKeyDown={handleKeyDown}
      />
      {isOpen && leads && (
        <ul
          id={listId}
          role="listbox"
          className="mt-1 max-h-44 overflow-y-auto rounded-lg bg-surface-container-lowest p-1 text-sm ring-1 ring-outline-variant/40"
        >
          {shown.map((lead, index) => (
            <li
              key={lead.id}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={lead.id === value}
              className={cn('cursor-pointer rounded px-2 py-2 text-primary', index === active && 'bg-surface-container-high')}
              // Keep focus on the input so blur does not close the list before the click.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(lead)}
            >
              {leadLabel(lead)}
            </li>
          ))}
          {shown.length === 0 && <li className="px-2 py-2 text-on-surface-variant">No leads found</li>}
          {matches.length > MAX_RESULTS && (
            <li className="px-2 py-1 text-xs text-on-surface-variant">
              {matches.length - MAX_RESULTS} more. Keep typing to narrow down.
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
