import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { request } from '@/components/deals/api';
import { Board } from '@/components/deals/board';
import { DealFormDialog, type FormTarget } from '@/components/deals/deal-form-dialog';
import { DealPanel } from '@/components/deals/deal-panel';
import { BoardFilters } from '@/components/deals/filters';
import { DIALOG, SELECT_MENU } from '@/components/deals/format';
import { QuickAdd, type QuickDraft } from '@/components/deals/quick-add';
import { StageConfirmDialog, type PendingClose } from '@/components/deals/stage-confirm-dialog';
import { useBoardData, useDealList, useOtherMatches } from '@/components/deals/use-board-data';
import { ExportControls } from '@/components/export-controls';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from '@/components/ui/toast';
import { useAuthStore } from '@/hooks/useAuthStore';
import { del } from '@/lib/api';
import {
  BOARD_FILTERS,
  boardQuery,
  filterChips,
  hasActiveFilters,
  resolvePipeline,
  singular,
} from '@/lib/deal-board';
import { formatCurrency } from '@/lib/utils';
import type { BoardDeal, BoardStage } from '@/types/crm-views';

export function DealsPage() {
  const { user } = useAuthStore();
  const dealLabel = user?.entitlements?.dealLabel ?? 'Deals';
  const entity = singular(dealLabel);
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const data = useBoardData(user?.role === 'admin');
  const { store, deals, pipelines, leads, owners } = data;

  const pipeline = pipelines ? resolvePipeline(pipelines, searchParams) : null;
  const stages: BoardStage[] = useMemo(() => pipeline?.stages ?? [], [pipeline]);
  const query = useMemo(() => boardQuery(searchParams, pipeline?.id ?? null), [searchParams, pipeline?.id]);
  const list = useDealList(data, pipelines ? query.toString() : null);
  const { reload } = list;
  // Dashboard totals cover every pipeline, so point to matches this board can't show.
  const spansPipelines =
    !!pipelines && pipelines.length > 1 && hasActiveFilters(searchParams) &&
    !searchParams.get('stage') && !searchParams.get('reachedStage');
  const otherMatches = useOtherMatches(
    spansPipelines ? boardQuery(searchParams, null).toString() : null,
    pipeline?.id
  );

  const [formTarget, setFormTarget] = useState<FormTarget | null>(null);
  const [pendingClose, setPendingClose] = useState<PendingClose | null>(null);
  const [deletingDeal, setDeletingDeal] = useState<BoardDeal | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [panelReloads, setPanelReloads] = useState(0);

  // Card callbacks stay stable so typing in a filter doesn't re-render every card.
  const latest = useRef({ searchParams, state: location.state, stages });
  useLayoutEffect(() => {
    latest.current = { searchParams, state: location.state, stages };
  });

  const setParam = useCallback(
    (key: string, value: string) => {
      const next = new URLSearchParams(latest.current.searchParams);
      if (!value || value === 'all') next.delete(key);
      else next.set(key, value);
      if (key === 'pipeline') {
        next.delete('stage');
        next.delete('reachedStage');
      }
      latest.current.searchParams = next;
      setSearchParams(next, { replace: true });
    },
    [setSearchParams]
  );

  const clearFilters = () => {
    const next = new URLSearchParams(searchParams);
    BOARD_FILTERS.forEach((key) => next.delete(key));
    // Keep the board that a stage link was showing.
    if (pipeline) next.set('pipeline', pipeline.id);
    setSearchParams(next, { replace: true });
  };

  const openPanel = useCallback(
    (deal: BoardDeal) => {
      const next = new URLSearchParams(latest.current.searchParams);
      next.set('deal', deal.id);
      setSearchParams(next, { state: { fromBoard: true } });
    },
    [setSearchParams]
  );

  const closePanel = useCallback(() => {
    if ((latest.current.state as { fromBoard?: boolean } | null)?.fromBoard) {
      navigate(-1);
      return;
    }
    const next = new URLSearchParams(latest.current.searchParams);
    next.delete('deal');
    setSearchParams(next, { replace: true });
  }, [navigate, setSearchParams]);

  const commitMove = useCallback(
    async (deal: BoardDeal, stage: BoardStage, options: { value?: number; reason?: string; isUndo?: boolean } = {}) => {
      const moving = store.move(deal, stage, options.value);
      const result = await moving;
      if (result.status === 'superseded') return;
      if (result.status === 'failed') {
        toast({
          tone: 'error',
          message: result.conflict
            ? `Someone else moved ${deal.title}. The board has been refreshed.`
            : `Couldn't move ${deal.title}: ${result.error}`,
        });
        if (result.conflict) {
          reload();
          setPanelReloads((n) => n + 1);
        }
        return;
      }

      const { fromStage, deal: moved } = result;
      if (options.reason) {
        const note = await request('post', '/activities', {
          leadId: moved.lead.id,
          type: 'note',
          content: options.reason,
        });
        // 409 means the same note is already on the lead.
        if (note.error && note.status !== 409) {
          toast({ tone: 'error', message: `Moved, but the reason wasn't saved: ${note.error}` });
        }
      }
      toast({
        message: options.isUndo ? `${moved.title} is back in ${stage.name}` : `${moved.title} moved to ${stage.name}`,
        action: options.isUndo
          ? undefined
          : {
              label: 'Undo',
              onClick: () => {
                const current = store.getPending(moved.id) ?? store.getDeals().find((d) => d.id === moved.id) ?? moved;
                // A later move wins over an old Undo button.
                if (current.pipelineStageId !== stage.id) return;
                const value = options.value === undefined ? undefined : deal.value;
                void commitMove(current, fromStage, { value, isUndo: true });
              },
            },
      });
    },
    [store, reload]
  );

  const requestMove = useCallback(
    (deal: BoardDeal, stage: BoardStage) => {
      if (deal.pipelineStageId === stage.id) return;
      if (stage.isWon || stage.isLost) setPendingClose({ deal, stage });
      else void commitMove(deal, stage);
    },
    [commitMove, setPendingClose]
  );

  const openForm = useCallback((stageId: string, draft?: QuickDraft) => {
    setFormTarget({
      deal: null,
      initial: {
        leadId: draft?.leadId ?? '',
        title: draft?.title ?? '',
        value: Number(draft?.value ?? 0),
        pipelineStageId: stageId,
        expectedCloseDate: '',
        notes: '',
      },
    });
  }, [setFormTarget]);

  const openEdit = useCallback((deal: BoardDeal) => {
    setFormTarget({
      deal,
      initial: {
        leadId: deal.lead.id,
        title: deal.title,
        value: deal.value,
        pipelineStageId: deal.pipelineStageId,
        expectedCloseDate: deal.expectedCloseDate?.slice(0, 10) ?? '',
        notes: deal.notes ?? '',
      },
    });
  }, [setFormTarget]);

  const panelId = searchParams.get('deal');
  const stagesFor = useCallback(
    (pipelineId: string): BoardStage[] => pipelines?.find((p) => p.id === pipelineId)?.stages ?? [],
    [pipelines]
  );

  const handleSaved = (deal: BoardDeal, stageChange: BoardStage | null) => {
    toast({ message: formTarget?.deal ? `${deal.title} saved` : `${deal.title} added` });
    setFormTarget(null);
    setPanelReloads((n) => n + 1);
    list.reload();
    if (stageChange) requestMove(deal, stageChange);
  };

  const handleDelete = async () => {
    if (!deletingDeal) return;
    setIsDeleting(true);
    const response = await del(`/deals/${deletingDeal.id}`);
    setIsDeleting(false);
    if (response.success) {
      store.remove(deletingDeal.id);
      toast({ message: `${deletingDeal.title} deleted` });
      if (panelId === deletingDeal.id) closePanel();
      setDeletingDeal(null);
      list.reload();
    } else {
      toast({ tone: 'error', message: response.error || `Couldn't delete ${deletingDeal.title}` });
    }
  };

  const chips = filterChips(searchParams, {
    stageName: (id) => pipelines?.flatMap((p) => p.stages).find((s) => s.id === id)?.name,
    ownerName: (id) => owners.find((o) => o.id === id)?.name,
    money: formatCurrency,
  });
  const filtered = hasActiveFilters(searchParams);
  const isFirstLoad = !list.hasLoaded;

  return (
    <div className="min-w-0 space-y-6 text-on-surface">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-primary">{dealLabel}</h1>
          <p className="mt-1 text-on-surface-variant">
            {pipeline?.name ?? 'Track your sales pipeline'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {pipelines && pipelines.length > 1 && pipeline && (
            <Select value={pipeline.id} onValueChange={(id) => setParam('pipeline', id)}>
              <SelectTrigger aria-label="Pipeline" className="w-52">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className={SELECT_MENU}>
                {pipelines.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <ExportControls entity="deals" queryParams={query} />
          <Button disabled={!stages.length} onClick={() => openForm(stages[0]?.id ?? '')}>
            <Plus className="mr-2 h-4 w-4" />
            Add {entity.toLowerCase()}
          </Button>
        </div>
      </div>

      <BoardFilters
        params={searchParams}
        stages={stages}
        owners={owners}
        chips={chips}
        onChange={setParam}
        onClear={clearFilters}
      />

      {otherMatches.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-on-surface-variant">
          <span>More matches in other pipelines:</span>
          {otherMatches.map(([id, count]) => (
            <Button key={id} size="sm" variant="secondary" onClick={() => setParam('pipeline', id)}>
              {pipelines?.find((p) => p.id === id)?.name ?? 'Other'} ({count})
            </Button>
          ))}
        </div>
      )}

      <p role="status" className="sr-only">{list.isBusy && !isFirstLoad ? 'Updating' : ''}</p>

      {data.error && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-error/10 px-4 py-3">
          <p className="text-sm font-medium text-error">
            Couldn&apos;t load {dealLabel.toLowerCase()}: {data.error}
          </p>
          <Button size="sm" variant="secondary" onClick={data.retry}>
            Retry
          </Button>
        </div>
      )}

      {isFirstLoad ? (
        !data.error && (
          <div className="flex gap-4 overflow-hidden" aria-busy="true" aria-label={`Loading ${dealLabel.toLowerCase()}`}>
            {[0, 1, 2, 3].map((column) => (
              <div key={column} className="w-72 shrink-0 animate-pulse space-y-2 rounded-xl bg-surface-container-low p-3">
                <div className="h-4 w-24 rounded bg-surface-container-highest" />
                {[0, 1, 2].map((card) => (
                  <div key={card} className="h-28 rounded-lg bg-surface-container" />
                ))}
              </div>
            ))}
          </div>
        )
      ) : (
        <>
          {deals.length === 0 && stages.length > 0 && !list.isBusy && !data.error && (
            <div className="rounded-xl bg-surface-container-low p-6 text-center">
              <p className="font-semibold text-primary">
                {filtered ? `No ${dealLabel.toLowerCase()} match these filters` : `No ${dealLabel.toLowerCase()} yet`}
              </p>
              <p className="mt-1 text-sm text-on-surface-variant">
                {filtered ? 'Remove a filter to see more.' : 'Add your first one to start tracking it.'}
              </p>
              <Button
                className="mt-3"
                size="sm"
                variant="secondary"
                onClick={filtered ? clearFilters : () => openForm(stages[0]?.id ?? '')}
              >
                {filtered ? 'Clear all' : `Add ${entity.toLowerCase()}`}
              </Button>
            </div>
          )}
          <Board
            deals={deals}
            stages={stages}
            isBusy={list.isBusy}
            onOpen={openPanel}
            onMove={requestMove}
            onEdit={openEdit}
            onDelete={setDeletingDeal}
            renderFooter={(stage) => (
              <QuickAdd
                stage={stage}
                entity={entity}
                leads={leads}
                onFullForm={openForm}
                onCreated={(deal) => {
                  toast({ message: `${deal.title} added` });
                  list.reload();
                }}
              />
            )}
          />
        </>
      )}

      <DealPanel
        dealId={panelId}
        pendingDeal={panelId ? store.getPending(panelId) : undefined}
        revision={(panelId ? store.getRevision(panelId) : 0) + panelReloads}
        stages={stagesFor}
        onClose={closePanel}
        onMove={requestMove}
        onEdit={openEdit}
        onDelete={setDeletingDeal}
        onActivity={list.reload}
      />

      <DealFormDialog
        target={formTarget}
        entity={entity}
        stages={formTarget?.deal ? stagesFor(formTarget.deal.pipelineId) : stages}
        leads={leads}
        onClose={() => setFormTarget(null)}
        onSaved={handleSaved}
      />

      <StageConfirmDialog
        pending={pendingClose}
        onCancel={() => setPendingClose(null)}
        onConfirm={(options) => {
          if (pendingClose) void commitMove(pendingClose.deal, pendingClose.stage, options);
          setPendingClose(null);
        }}
      />

      <Dialog open={!!deletingDeal} onOpenChange={(open) => !open && setDeletingDeal(null)}>
        <DialogContent className={DIALOG}>
          <DialogHeader>
            <DialogTitle>Delete {entity.toLowerCase()}</DialogTitle>
            <DialogDescription>
              Delete {deletingDeal?.title}? This can&apos;t be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setDeletingDeal(null)}>
              Cancel
            </Button>
            <Button disabled={isDeleting} onClick={handleDelete}>
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
