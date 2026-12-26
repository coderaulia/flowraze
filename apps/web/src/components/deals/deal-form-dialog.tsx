import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { FieldError } from '@/components/ui/field-error';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { post, put } from '@/lib/api';
import { hasFormErrors, isPositiveNumber, isValidDateValue, type FormErrors } from '@/lib/form-validation';
import type { Lead } from '@/types';
import type { BoardDeal, BoardStage } from '@/types/crm-views';
import { DIALOG, SELECT_MENU } from './format';
import { LeadPicker } from './lead-picker';

export type DealFormData = {
  leadId: string;
  title: string;
  value: number;
  pipelineStageId: string;
  expectedCloseDate: string;
  notes: string;
};

export type FormTarget = { deal: BoardDeal | null; initial: DealFormData };

function validate(data: DealFormData): FormErrors {
  const errors: FormErrors = {};
  if (!data.leadId) errors.leadId = 'Lead is required';
  if (!data.title.trim()) errors.title = 'Title is required';
  if (!isPositiveNumber(data.value)) errors.value = 'Value must be greater than zero';
  if (data.expectedCloseDate && !isValidDateValue(data.expectedCloseDate)) {
    errors.expectedCloseDate = 'Enter a valid close date';
  }
  return errors;
}

function DealForm({
  target,
  entity,
  stages,
  leads,
  onClose,
  onSaved,
}: {
  target: FormTarget;
  entity: string;
  stages: BoardStage[];
  leads: Lead[] | null;
  onClose: () => void;
  onSaved: (deal: BoardDeal, stageChange: BoardStage | null) => void;
}) {
  const { deal } = target;
  const [data, setData] = useState(target.initial);
  const [errors, setErrors] = useState<FormErrors>({});
  const [formError, setFormError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const validation = validate(data);
    setErrors(validation);
    setFormError('');
    if (hasFormErrors(validation)) return;

    const { leadId, pipelineStageId, ...fields } = data;
    const payload = {
      title: fields.title.trim(),
      value: Number(fields.value),
      notes: fields.notes.trim(),
    };
    setIsSaving(true);
    // Stage changes of an existing deal go through the board so won and lost are confirmed.
    const response = deal
      ? await put<BoardDeal>(`/deals/${deal.id}`, { ...payload, expectedCloseDate: fields.expectedCloseDate || null })
      : await post<BoardDeal>('/deals', {
          ...payload,
          leadId,
          pipelineStageId,
          expectedCloseDate: fields.expectedCloseDate || undefined,
        });
    setIsSaving(false);

    if (response.success && response.data) {
      const moved = deal && pipelineStageId !== deal.pipelineStageId;
      onSaved(response.data, moved ? stages.find((s) => s.id === pipelineStageId) ?? null : null);
    } else {
      setFormError(response.error || 'Unable to save');
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      {formError && (
        <div role="alert" className="rounded-lg bg-error/10 px-3 py-2 text-sm font-medium text-error">
          {formError}
        </div>
      )}
      <div className="space-y-2">
        <Label htmlFor="deal-lead">Lead</Label>
        {deal ? (
          <p id="deal-lead" className="text-sm text-on-surface">{deal.lead.fullName}</p>
        ) : (
          <LeadPicker id="deal-lead" leads={leads} value={data.leadId} onChange={(leadId) => setData((d) => ({ ...d, leadId }))} />
        )}
        <FieldError message={errors.leadId} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="deal-title">Title</Label>
        <Input id="deal-title" value={data.title} onChange={(e) => setData({ ...data, title: e.target.value })} />
        <FieldError message={errors.title} />
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="deal-value">Value (IDR)</Label>
          <Input
            id="deal-value"
            type="number"
            value={data.value || ''}
            onChange={(e) => setData({ ...data, value: Number(e.target.value) })}
          />
          <FieldError message={errors.value} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="deal-stage">Stage</Label>
          <Select value={data.pipelineStageId} onValueChange={(value) => setData({ ...data, pipelineStageId: value })}>
            <SelectTrigger id="deal-stage">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className={SELECT_MENU}>
              {stages.map((stage) => (
                <SelectItem key={stage.id} value={stage.id}>
                  {stage.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="space-y-2">
        <Label htmlFor="deal-close">Expected close date</Label>
        <Input
          id="deal-close"
          type="date"
          value={data.expectedCloseDate}
          onChange={(e) => setData({ ...data, expectedCloseDate: e.target.value })}
        />
        <FieldError message={errors.expectedCloseDate} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="deal-notes">Notes</Label>
        <Textarea id="deal-notes" value={data.notes} onChange={(e) => setData({ ...data, notes: e.target.value })} />
      </div>
      <DialogFooter>
        <Button type="button" variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={isSaving}>
          {isSaving ? 'Saving…' : deal ? 'Save changes' : `Add ${entity.toLowerCase()}`}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function DealFormDialog({
  target,
  ...props
}: Omit<Parameters<typeof DealForm>[0], 'target'> & { target: FormTarget | null }) {
  return (
    <Dialog open={!!target} onOpenChange={(open) => !open && props.onClose()}>
      <DialogContent className={DIALOG} aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>
            {target?.deal ? `Edit ${props.entity.toLowerCase()}` : `Add ${props.entity.toLowerCase()}`}
          </DialogTitle>
        </DialogHeader>
        {target && <DealForm target={target} {...props} />}
      </DialogContent>
    </Dialog>
  );
}
