import { useState, type FormEvent } from 'react';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { post } from '@/lib/api';
import { isPositiveNumber } from '@/lib/form-validation';
import type { Lead } from '@/types';
import type { BoardDeal, BoardStage } from '@/types/crm-views';
import { LeadPicker } from './lead-picker';

export interface QuickDraft {
  leadId: string;
  title: string;
  value: string;
}

export function QuickAdd({
  stage,
  entity,
  leads,
  onCreated,
  onFullForm,
}: {
  stage: BoardStage;
  entity: string;
  leads: Lead[] | null;
  onCreated: (deal: BoardDeal) => void;
  onFullForm: (stageId: string, draft?: QuickDraft) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [draft, setDraft] = useState<QuickDraft>({ leadId: '', title: '', value: '' });
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const close = () => {
    setIsOpen(false);
    setDraft({ leadId: '', title: '', value: '' });
    setError('');
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (isSaving) return;
    if (!draft.leadId || !draft.title.trim() || !isPositiveNumber(Number(draft.value))) {
      setError('Choose a lead, and add a title and a value above zero.');
      return;
    }
    setIsSaving(true);
    const response = await post<BoardDeal>('/deals', {
      leadId: draft.leadId,
      title: draft.title.trim(),
      value: Number(draft.value),
      pipelineStageId: stage.id,
    });
    setIsSaving(false);
    if (response.success && response.data) {
      close();
      onCreated(response.data);
    } else {
      setError(response.error || 'Unable to add');
    }
  };

  if (!isOpen) {
    return (
      <button
        type="button"
        aria-label={`Add ${entity.toLowerCase()} to ${stage.name}`}
        className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-sm font-medium text-on-surface-variant hover:bg-surface-container-high focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        onClick={() => setIsOpen(true)}
      >
        <Plus className="h-4 w-4" aria-hidden />
        Add {entity.toLowerCase()}
      </button>
    );
  }

  return (
    <form
      onSubmit={submit}
      onKeyDown={(event) => {
        if (event.key === 'Escape') close();
      }}
      aria-label={`Add ${entity.toLowerCase()} to ${stage.name}`}
      className="space-y-2 rounded-lg bg-surface-container-high p-2"
    >
      <LeadPicker autoFocus leads={leads} value={draft.leadId} onChange={(leadId) => setDraft((d) => ({ ...d, leadId }))} />
      <Input
        aria-label="Title"
        placeholder="Title"
        value={draft.title}
        onChange={(event) => setDraft((d) => ({ ...d, title: event.target.value }))}
      />
      <Input
        aria-label="Value (IDR)"
        placeholder="Value (IDR)"
        type="number"
        min="0"
        inputMode="numeric"
        value={draft.value}
        onChange={(event) => setDraft((d) => ({ ...d, value: event.target.value }))}
      />
      {error && <p role="alert" className="text-xs font-medium text-error">{error}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" disabled={isSaving}>
          {isSaving ? 'Adding…' : 'Add'}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={close}>
          Cancel
        </Button>
        <Button
          type="button"
          size="sm"
          variant="link"
          onClick={() => {
            onFullForm(stage.id, draft);
            close();
          }}
        >
          Full form
        </Button>
      </div>
    </form>
  );
}
