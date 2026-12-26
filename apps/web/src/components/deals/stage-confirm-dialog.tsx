import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { FieldError } from '@/components/ui/field-error';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { isPositiveNumber } from '@/lib/form-validation';
import type { BoardDeal, BoardStage } from '@/types/crm-views';
import { DIALOG } from './format';

export type PendingClose = { deal: BoardDeal; stage: BoardStage };

function CloseForm({
  pending,
  onCancel,
  onConfirm,
}: {
  pending: PendingClose;
  onCancel: () => void;
  onConfirm: (options: { value?: number; reason?: string }) => void;
}) {
  const { deal, stage } = pending;
  const [value, setValue] = useState(String(deal.value));
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (stage.isLost) {
      onConfirm({ reason: reason.trim() || undefined });
    } else if (isPositiveNumber(Number(value))) {
      onConfirm({ value: Number(value) === deal.value ? undefined : Number(value) });
    } else {
      setError('Value must be greater than zero');
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      {stage.isLost ? (
        <div className="space-y-2">
          <Label htmlFor="lost-reason">Reason (optional)</Label>
          <Textarea id="lost-reason" value={reason} onChange={(e) => setReason(e.target.value)} />
          <p className="text-xs text-on-surface-variant">Saved as a note on {deal.lead.fullName}.</p>
        </div>
      ) : (
        <div className="space-y-2">
          <Label htmlFor="won-value">Final value (IDR)</Label>
          <Input id="won-value" type="number" value={value} onChange={(e) => setValue(e.target.value)} />
          <FieldError message={error} />
        </div>
      )}
      <DialogFooter>
        <Button type="button" variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit">{stage.isLost ? 'Mark as lost' : 'Mark as won'}</Button>
      </DialogFooter>
    </form>
  );
}

export function StageConfirmDialog({
  pending,
  ...props
}: Omit<Parameters<typeof CloseForm>[0], 'pending'> & { pending: PendingClose | null }) {
  return (
    <Dialog open={!!pending} onOpenChange={(open) => !open && props.onCancel()}>
      <DialogContent className={DIALOG}>
        <DialogHeader>
          <DialogTitle>Move to {pending?.stage.name}</DialogTitle>
          <DialogDescription>{pending?.deal.title}</DialogDescription>
        </DialogHeader>
        {pending && <CloseForm pending={pending} {...props} />}
      </DialogContent>
    </Dialog>
  );
}
