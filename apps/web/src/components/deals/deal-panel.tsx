import { useEffect, useState } from 'react';
import { Mail, MessageCircle, Pencil, Phone, Trash2 } from 'lucide-react';
import { ActivityFeed } from '@/components/activity-feed';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { formatCurrency } from '@/lib/utils';
import { createWhatsAppChatUrl } from '@/lib/whatsapp';
import type { BoardDeal, BoardStage, DealDetail } from '@/types/crm-views';
import { request } from './api';
import { DealTags } from './card';
import { formatDay, SELECT_MENU } from './format';

type Loaded = { id: string; detail?: DealDetail; error?: string; missing?: boolean };

const dateTime = (value: string) =>
  new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

function toBoardDeal(detail: DealDetail): BoardDeal {
  const { lead, ...deal } = detail;
  return {
    ...deal,
    lead: { id: lead.id, fullName: lead.fullName, companyName: lead.companyName, phone: lead.phone },
  };
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-semibold text-on-surface-variant">{label}</dt>
      <dd className="text-sm text-on-surface">{children}</dd>
    </div>
  );
}

export function DealPanel({
  dealId,
  pendingDeal,
  revision,
  stages,
  onClose,
  onMove,
  onEdit,
  onDelete,
  onActivity,
}: {
  dealId: string | null;
  /** Optimistic version while a move is in flight. */
  pendingDeal: BoardDeal | undefined;
  /** Bumped when the server confirms a change, to reload the history. */
  revision: number;
  stages: (pipelineId: string) => BoardStage[];
  onClose: () => void;
  onMove: (deal: BoardDeal, stage: BoardStage) => void;
  onEdit: (deal: BoardDeal) => void;
  onDelete: (deal: BoardDeal) => void;
  onActivity: () => void;
}) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!dealId) return;
    let stale = false;
    request<DealDetail>('get', `/deals/${dealId}`).then((response) => {
      if (stale) return;
      const missing = response.status === 404 || response.status === 403;
      setLoaded((previous) => ({
        id: dealId,
        detail: response.data ?? (previous?.id === dealId && !missing ? previous.detail : undefined),
        error: response.error,
        missing,
      }));
    });
    return () => {
      stale = true;
    };
  }, [dealId, revision, attempt]);

  const current = loaded?.id === dealId ? loaded : null;
  const detail = current?.detail;
  const deal = detail ? pendingDeal ?? toBoardDeal(detail) : null;
  const lead = detail?.lead;
  const whatsapp = lead?.phone ? createWhatsAppChatUrl(lead.phone) : null;

  return (
    <Sheet open={!!dealId} onOpenChange={(open) => !open && onClose()}>
      <SheetContent>
        {!detail || !deal || !lead ? (
          <div className="space-y-3 pr-10">
            <SheetTitle className="text-lg font-semibold text-primary">
              {current?.missing ? 'Not found' : current?.error ? 'Could not load' : 'Loading…'}
            </SheetTitle>
            <SheetDescription className="text-sm text-on-surface-variant">
              {current?.missing
                ? "This record doesn't exist or you don't have access to it."
                : current?.error ?? 'Fetching the details.'}
            </SheetDescription>
            {current?.error && !current.missing && (
              <Button variant="secondary" onClick={() => setAttempt((n) => n + 1)}>
                Retry
              </Button>
            )}
          </div>
        ) : (
          <div className="space-y-6">
            <div className="space-y-2 pr-10">
              <SheetTitle className="break-words text-xl font-bold text-primary">{deal.title}</SheetTitle>
              <SheetDescription className="text-sm text-on-surface-variant">
                {[lead.fullName, lead.companyName].filter(Boolean).join(' · ')}
              </SheetDescription>
              <DealTags deal={deal} />
            </div>

            <div className="space-y-1">
              <span className="text-xs font-semibold text-on-surface-variant" id="panel-stage-label">Stage</span>
              <Select
                value={deal.pipelineStageId}
                onValueChange={(id) => {
                  const stage = stages(deal.pipelineId).find((s) => s.id === id);
                  if (stage) onMove(deal, stage);
                }}
              >
                <SelectTrigger aria-labelledby="panel-stage-label">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className={SELECT_MENU}>
                  {stages(deal.pipelineId).map((stage) => (
                    <SelectItem key={stage.id} value={stage.id}>
                      {stage.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <dl className="grid grid-cols-2 gap-3 rounded-xl bg-surface-container-low p-4">
              <Field label="Value">{formatCurrency(deal.value)}</Field>
              <Field label="Owner">{deal.owner.name}</Field>
              <Field label="Expected close">{deal.expectedCloseDate ? formatDay(deal.expectedCloseDate) : 'Not set'}</Field>
              <Field label="Created">{dateTime(deal.createdAt)}</Field>
              {deal.closedAt && <Field label="Closed">{dateTime(deal.closedAt)}</Field>}
              <div className="col-span-2">
                <Field label="Notes">
                  <span className="whitespace-pre-wrap break-words">{deal.notes || 'No notes'}</span>
                </Field>
              </div>
            </dl>

            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={() => onEdit(deal)}>
                <Pencil className="mr-2 h-4 w-4" />
                Edit
              </Button>
              <Button size="sm" variant="ghost" className="text-error" onClick={() => onDelete(deal)}>
                <Trash2 className="mr-2 h-4 w-4" />
                Delete
              </Button>
            </div>

            <section className="space-y-2">
              <h3 className="text-sm font-semibold text-primary">Contact</h3>
              <p className="text-sm text-on-surface">{lead.fullName}</p>
              {lead.email && (
                <a className="flex items-center gap-2 break-all text-sm text-primary underline-offset-4 hover:underline" href={`mailto:${lead.email}`}>
                  <Mail className="h-4 w-4 shrink-0" aria-hidden />
                  {lead.email}
                </a>
              )}
              {lead.phone && (
                <a className="flex items-center gap-2 text-sm text-primary underline-offset-4 hover:underline" href={`tel:${lead.phone}`}>
                  <Phone className="h-4 w-4 shrink-0" aria-hidden />
                  {lead.phone}
                </a>
              )}
              {whatsapp && (
                <Button asChild size="sm" variant="secondary">
                  <a href={whatsapp} target="_blank" rel="noopener noreferrer">
                    <MessageCircle className="mr-2 h-4 w-4" />
                    Chat on WhatsApp
                  </a>
                </Button>
              )}
            </section>

            <section className="space-y-2">
              <h3 className="text-sm font-semibold text-primary">Stage history</h3>
              {detail.stageHistory.length === 0 && <p className="text-sm text-on-surface-variant">No history yet</p>}
              <ol className="space-y-2">
                {[...detail.stageHistory]
                  .sort((a, b) => b.enteredAt.localeCompare(a.enteredAt))
                  .map((entry) => (
                    <li key={entry.id} className="flex gap-2 text-sm">
                      <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: entry.color }} aria-hidden />
                      <span className="text-on-surface">
                        {entry.stageName}
                        <span className="block text-xs text-on-surface-variant">
                          {dateTime(entry.enteredAt)} – {entry.leftAt ? dateTime(entry.leftAt) : 'now'}
                          {entry.estimated && ' (estimated)'}
                        </span>
                      </span>
                    </li>
                  ))}
              </ol>
            </section>

            <ActivityFeed
              // A new key reloads the feed after a change, such as a saved lost reason.
              key={`${lead.id}-${revision}-${attempt}`}
              leadId={lead.id}
              title="Lead activity"
              className="shrink-0 bg-surface-container-low p-4"
              hideExport
              onLogged={onActivity}
            />
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
