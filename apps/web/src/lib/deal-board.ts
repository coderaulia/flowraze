import type { BoardDeal, BoardStage, DealBoardParam } from '../types/crm-views';

/** URL params that narrow the board. `pipeline` picks the board and `deal` opens the panel. */
export const BOARD_FILTERS = [
  'search', 'stage', 'reachedStage', 'owner', 'outcome', 'attention', 'status',
  'minValue', 'maxValue', 'createdFrom', 'createdTo', 'closedFrom', 'closedTo',
] as const;

export type BoardFilter = Exclude<DealBoardParam, 'pipeline' | 'deal'> | 'status';

interface PipelineLike {
  id: string;
  isDefault: boolean;
  stages: { id: string }[];
}

/** The URL's pipeline, else the one owning a linked stage, else the default. */
export function resolvePipeline<T extends PipelineLike>(pipelines: T[], params: URLSearchParams): T | null {
  const stageId = params.get('stage') ?? params.get('reachedStage');
  return (
    pipelines.find((p) => p.id === params.get('pipeline')) ??
    pipelines.find((p) => p.stages.some((s) => s.id === stageId)) ??
    pipelines.find((p) => p.isDefault) ??
    pipelines[0] ??
    null
  );
}

export function hasActiveFilters(params: URLSearchParams): boolean {
  return BOARD_FILTERS.some((key) => params.get(key));
}

/** Query shared by GET /deals and the export. */
export function boardQuery(params: URLSearchParams, pipelineId: string | null): URLSearchParams {
  const query = new URLSearchParams();
  if (pipelineId) query.set('pipeline', pipelineId);
  for (const key of BOARD_FILTERS) {
    const value = params.get(key);
    if (value && value !== 'all') query.set(key, value);
  }
  return query;
}

export interface ChipContext {
  stageName: (id: string) => string | undefined;
  ownerName: (id: string) => string | undefined;
  money: (value: number) => string;
}

function dateLabel(value: string): string {
  // A bare date is a calendar day, so format it without a timezone shift.
  const bare = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    ...(bare ? { timeZone: 'UTC' } : {}),
  });
}

export function filterChips(params: URLSearchParams, context: ChipContext): { key: BoardFilter; label: string }[] {
  const money = (value: string) => (Number.isFinite(Number(value)) ? context.money(Number(value)) : value);
  const labels: Record<BoardFilter, (value: string) => string> = {
    search: (v) => `Search: “${v}”`,
    stage: (v) => `Stage: ${context.stageName(v) ?? 'unknown'}`,
    reachedStage: (v) => `Reached ${context.stageName(v) ?? 'unknown stage'}`,
    owner: (v) => `Owner: ${context.ownerName(v) ?? 'selected person'}`,
    outcome: (v) => `Outcome: ${v}`,
    attention: (v) => (v === 'overdue' ? 'Overdue only' : v === 'stalled' ? 'Stalled only' : `Attention: ${v}`),
    status: (v) => `Status: ${v}`,
    minValue: (v) => `Value from ${money(v)}`,
    maxValue: (v) => `Value up to ${money(v)}`,
    createdFrom: (v) => `Created from ${dateLabel(v)}`,
    createdTo: (v) => `Created until ${dateLabel(v)}`,
    closedFrom: (v) => `Closed from ${dateLabel(v)}`,
    closedTo: (v) => `Closed until ${dateLabel(v)}`,
  };
  return BOARD_FILTERS.flatMap((key) => {
    const value = params.get(key);
    return value && value !== 'all' ? [{ key, label: labels[key](value) }] : [];
  });
}

export function groupByStage<S extends { id: string }>(deals: BoardDeal[], stages: S[]) {
  const columns = new Map(stages.map((stage) => [stage.id, { stage, deals: [] as BoardDeal[], value: 0 }]));
  for (const deal of deals) {
    const column = columns.get(deal.pipelineStageId);
    if (!column) continue;
    column.deals.push(deal);
    column.value += deal.value;
  }
  return [...columns.values()];
}

export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const first = words[0]?.[0] ?? '?';
  const last = words.length > 1 ? words[words.length - 1]?.[0] ?? '' : '';
  return `${first}${last}`.toUpperCase();
}

export function singular(label: string): string {
  if (/ies$/i.test(label)) return label.replace(/ies$/i, 'y');
  return label.replace(/s$/i, '');
}

/** How the card should look while the server catches up with a move. */
export function moveDeal(deal: BoardDeal, stage: BoardStage, value?: number, now = new Date()): BoardDeal {
  const closed = stage.isWon || stage.isLost;
  return {
    ...deal,
    value: value ?? deal.value,
    pipelineStageId: stage.id,
    pipelineStage: stage,
    isWon: stage.isWon,
    isLost: stage.isLost,
    closedAt: closed ? deal.closedAt ?? now.toISOString() : null,
    stageEnteredAt: now.toISOString(),
    daysInStage: 0,
    isStalled: false,
    isOverdue: closed ? false : deal.isOverdue,
  };
}

export interface MoveInput {
  dealId: string;
  fromStageId: string;
  toStageId: string;
  value?: number;
}

export type SendResult =
  | { ok: true; deal: BoardDeal }
  | { ok: false; error: string; status?: number };

export type MoveResult =
  | { status: 'moved'; deal: BoardDeal; fromStage: BoardStage }
  | { status: 'failed'; error: string; conflict: boolean }
  /** A newer move of the same deal decides what the user sees. */
  | { status: 'superseded' };

interface Pending {
  view: BoardDeal;
  confirmedStage: BoardStage;
  latest: number;
  queue: Promise<unknown>;
  cancelled: boolean;
}

/**
 * Server deals plus optimistic moves. Moves of one deal are sent in order, and a
 * list response that started before a confirmed change cannot undo it.
 */
export function createBoardStore(send: (input: MoveInput) => Promise<SendResult>) {
  let server: BoardDeal[] = [];
  let snapshot: BoardDeal[] = [];
  let revision = 0;
  const changes = new Map<string, { revision: number; deal: BoardDeal | null }>();
  const pending = new Map<string, Pending>();
  const listeners = new Set<() => void>();

  function publish() {
    snapshot = server.map((deal) => pending.get(deal.id)?.view ?? deal);
    listeners.forEach((listener) => listener());
  }

  function record(id: string, deal: BoardDeal | null) {
    changes.set(id, { revision: ++revision, deal });
    server = deal
      ? server.map((current) => (current.id === id ? deal : current))
      : server.filter((current) => current.id !== id);
  }

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getDeals: () => snapshot,
    /** The optimistic version of a deal with a move in flight. */
    getPending: (id: string) => pending.get(id)?.view,
    /** Changes whenever the server confirms a change to this deal. */
    getRevision: (id: string) => changes.get(id)?.revision ?? 0,
    /** Call before fetching and pass the result to `load`. */
    mark: () => revision,
    load(deals: BoardDeal[], since: number) {
      server = deals.flatMap((deal) => {
        const change = changes.get(deal.id);
        if (!change || change.revision <= since) return [deal];
        return change.deal ? [change.deal] : [];
      });
      publish();
    },
    remove(id: string) {
      record(id, null);
      publish();
    },
    move(deal: BoardDeal, stage: BoardStage, value?: number): Promise<MoveResult> {
      let entry = pending.get(deal.id);
      if (!entry) {
        entry = {
          view: deal,
          confirmedStage: deal.pipelineStage,
          latest: 0,
          queue: Promise.resolve(),
          cancelled: false,
        };
        pending.set(deal.id, entry);
      }
      const item = entry;
      const sequence = ++item.latest;
      item.view = moveDeal(item.view, stage, value);
      publish();

      const run = async (): Promise<MoveResult> => {
        if (item.cancelled) return { status: 'superseded' };
        const fromStage = item.confirmedStage;
        const response = await send({ dealId: deal.id, fromStageId: fromStage.id, toStageId: stage.id, value })
          .catch((): SendResult => ({ ok: false, error: 'Unable to reach the server' }));
        const isLatest = sequence === item.latest;

        if (response.ok) {
          item.confirmedStage = response.deal.pipelineStage;
          record(deal.id, response.deal);
          if (isLatest) pending.delete(deal.id);
          publish();
          return isLatest ? { status: 'moved', deal: response.deal, fromStage } : { status: 'superseded' };
        }

        const conflict = response.status === 409;
        // After a conflict the queued moves are based on a stage that no longer holds.
        if (conflict) item.cancelled = true;
        if (conflict || isLatest) {
          pending.delete(deal.id);
          publish();
          return { status: 'failed', error: response.error, conflict };
        }
        return { status: 'superseded' };
      };

      const result = item.queue.then(run);
      item.queue = result;
      return result;
    },
  };
}
