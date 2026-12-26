import assert from 'node:assert/strict';
import test from 'node:test';
import type { BoardDeal, BoardStage } from '../types/crm-views';
import {
  boardQuery,
  createBoardStore,
  filterChips,
  groupByStage,
  initials,
  moveDeal,
  resolvePipeline,
  singular,
  type MoveInput,
  type SendResult,
} from './deal-board';

const stage = (id: string, extra: Partial<BoardStage> = {}): BoardStage => ({
  id, name: id, color: '#000000', isWon: false, isLost: false, order: 0, ...extra,
});
const open = stage('open');
const next = stage('next');
const won = stage('won', { isWon: true });

const deal = (id: string, extra: Partial<BoardDeal> = {}) =>
  ({
    id, value: 100, pipelineStageId: 'open', pipelineStage: open, isWon: false, isLost: false,
    closedAt: null, daysInStage: 5, isOverdue: true, isStalled: true, ...extra,
  }) as BoardDeal;

function harness() {
  const calls: { input: MoveInput; resolve: (result: SendResult) => void }[] = [];
  const store = createBoardStore((input) => new Promise((resolve) => calls.push({ input, resolve })));
  store.load([deal('a')], store.mark());
  const tick = () => new Promise((resolve) => setImmediate(resolve));
  const stageOf = () => store.getDeals()[0]?.pipelineStageId;
  return { store, calls, tick, stageOf };
}

test('moveDeal closes a won deal and clears its flags', () => {
  const moved = moveDeal(deal('a'), won, 250);
  assert.equal(moved.value, 250);
  assert.equal(moved.isWon, true);
  assert.equal(moved.isOverdue, false);
  assert.equal(moved.isStalled, false);
  assert.equal(moved.daysInStage, 0);
  assert.ok(moved.closedAt);
});

test('groupByStage keeps empty columns and totals', () => {
  const columns = groupByStage([deal('a'), deal('b', { value: 50 })], [open, next]);
  assert.deepEqual(columns.map((c) => [c.stage.id, c.deals.length, c.value]), [['open', 2, 150], ['next', 0, 0]]);
});

test('a move shows at once and is confirmed by the server', async () => {
  const { store, calls, tick, stageOf } = harness();
  const result = store.move(deal('a'), next);
  assert.equal(stageOf(), 'next');
  await tick();
  calls[0]!.resolve({ ok: true, deal: deal('a', { pipelineStageId: 'next', pipelineStage: next }) });
  assert.equal((await result).status, 'moved');
  assert.equal(stageOf(), 'next');
  assert.equal(store.getPending('a'), undefined);
});

test('a failed move rolls back', async () => {
  const { store, calls, tick, stageOf } = harness();
  const result = store.move(deal('a'), next);
  await tick();
  calls[0]!.resolve({ ok: false, error: 'No' });
  assert.deepEqual(await result, { status: 'failed', error: 'No', conflict: false });
  assert.equal(stageOf(), 'open');
});

test('rapid moves are sent in order and only the last one reports', async () => {
  const { store, calls, tick, stageOf } = harness();
  const first = store.move(deal('a'), next);
  const second = store.move(store.getDeals()[0]!, won);
  await tick();
  assert.equal(calls.length, 1);
  calls[0]!.resolve({ ok: true, deal: deal('a', { pipelineStageId: 'next', pipelineStage: next }) });
  assert.equal((await first).status, 'superseded');
  assert.equal(stageOf(), 'won');
  await tick();
  assert.equal(calls[1]!.input.fromStageId, 'next');
  calls[1]!.resolve({ ok: false, error: 'No' });
  assert.equal((await second).status, 'failed');
  assert.equal(stageOf(), 'next');
});

test('a conflict drops queued moves', async () => {
  const { store, calls, tick, stageOf } = harness();
  const first = store.move(deal('a'), next);
  const second = store.move(store.getDeals()[0]!, won);
  await tick();
  calls[0]!.resolve({ ok: false, error: 'Moved', status: 409 });
  assert.deepEqual(await first, { status: 'failed', error: 'Moved', conflict: true });
  assert.equal((await second).status, 'superseded');
  assert.equal(calls.length, 1);
  assert.equal(stageOf(), 'open');
});

test('a list response older than a confirmed change does not undo it', async () => {
  const { store, calls, tick, stageOf } = harness();
  const since = store.mark();
  const result = store.move(deal('a'), next);
  await tick();
  calls[0]!.resolve({ ok: true, deal: deal('a', { pipelineStageId: 'next', pipelineStage: next }) });
  await result;
  store.load([deal('a')], since);
  assert.equal(stageOf(), 'next');
  store.load([deal('a')], store.mark());
  assert.equal(stageOf(), 'open');
});

test('a removed deal is not restored by an older response', () => {
  const { store } = harness();
  const since = store.mark();
  store.remove('a');
  store.load([deal('a')], since);
  assert.equal(store.getDeals().length, 0);
});

test('resolvePipeline follows the url, then a linked stage, then the default', () => {
  const pipelines = [
    { id: 'p1', isDefault: false, stages: [{ id: 's1' }] },
    { id: 'p2', isDefault: true, stages: [{ id: 's2' }] },
  ];
  assert.equal(resolvePipeline(pipelines, new URLSearchParams('pipeline=p1'))?.id, 'p1');
  assert.equal(resolvePipeline(pipelines, new URLSearchParams('reachedStage=s1'))?.id, 'p1');
  assert.equal(resolvePipeline(pipelines, new URLSearchParams('pipeline=gone'))?.id, 'p2');
});

test('boardQuery forwards filters and drops the panel param', () => {
  const query = boardQuery(new URLSearchParams('status=active&deal=a&search=x&stage=all'), 'p1');
  assert.equal(query.toString(), 'pipeline=p1&search=x&status=active');
});

test('filterChips labels links from the dashboard', () => {
  const chips = filterChips(new URLSearchParams('reachedStage=s1&createdFrom=2026-12-01&minValue=5'), {
    stageName: () => 'Proposal',
    ownerName: () => undefined,
    money: (value) => `Rp ${value}`,
  });
  assert.deepEqual(chips.map((c) => c.label), ['Reached Proposal', 'Value from Rp 5', 'Created from 1 Dec 2026']);
});

test('initials and singular labels', () => {
  assert.equal(initials('Ada Byron Lovelace'), 'AL');
  assert.equal(initials('ada'), 'A');
  assert.equal(singular('Opportunities'), 'Opportunity');
  assert.equal(singular('Deals'), 'Deal');
});
