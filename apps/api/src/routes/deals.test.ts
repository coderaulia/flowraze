import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import jwt from 'jsonwebtoken';
import { createApp } from '../app.js';
import prisma from '../prisma/index.js';
import { attentionWhere, boardDeals, DAY, followUpWhere } from '../utils/board.js';
import { previousWindow } from '../utils/date.js';
import { createFunnel } from '../utils/funnel.js';
import type { Deal } from '@prisma/client';

const companyId = 'tenant';
const user = { id: 'alice', companyId, role: 'employee', isActive: true };
process.env.JWT_SECRET = 'board-test-secret';

function mockDelegate(t: TestContext, delegate: object, method: string, implementation: () => unknown) {
  const target = delegate as Record<string, unknown>;
  const original = target[method];
  target[method] = implementation;
  t.after(() => { target[method] = original; });
}

test('PUT enforces the owner scope, records transitions atomically and restores the prior stay', async t => {
  const initial = new Date(Date.now() - DAY);
  let deal = { id: 'deal', ownerId: 'bob', companyId, pipelineStageId: 'open', stageEnteredAt: initial,
    isWon: false, isLost: false, closedAt: null as Date | null };
  let race = false;
  const stays = [{ id: 'first', stageId: 'open', enteredAt: initial, leftAt: null as Date | null }];
  let writes = 0;
  const tx = {
    deal: {
      findFirst: ({ where }: { where: { companyId: string; ownerId: { in: string[] } } }) => {
        assert.equal(where.companyId, companyId);
        return where.ownerId.in.includes(deal.ownerId) ? deal : null;
      },
      updateMany: ({ where, data }: { where: typeof deal; data: Partial<typeof deal> }) => {
        assert.equal(where.pipelineStageId, deal.pipelineStageId);
        assert.equal(where.stageEnteredAt, deal.stageEnteredAt);
        writes++;
        if (race) return { count: 0 };
        deal = { ...deal, ...data };
        return { count: 1 };
      },
      findFirstOrThrow: () => deal,
    },
    pipelineStage: { findFirst: ({ where: { id } }: { where: { id: string } }) => ({
      id, name: id, pipelineId: 'pipeline', isWon: id === 'won', isLost: id === 'lost',
    }) },
    dealStageHistory: {
      findMany: () => stays.slice(0, 2),
      updateMany: ({ data }: { data: { leftAt: Date } }) => { stays[0]!.leftAt = data.leftAt; },
      create: ({ data }: { data: typeof stays[number] }) => { stays.unshift({ ...data, id: 'next' }); },
      delete: () => stays.shift(),
      update: () => { stays[0]!.leftAt = null; },
    },
  };
  mockDelegate(t, prisma.user, 'findUnique', () => user);
  mockDelegate(t, prisma.webhookEndpoint, 'findMany', () => []);
  mockDelegate(t, prisma.automationRule, 'findMany', () => []);
  const client = prisma as unknown as Record<string, unknown>;
  const original = client.$transaction;
  client.$transaction = (fn: (arg: typeof tx) => unknown) => fn(tx);
  t.after(() => { client.$transaction = original; });
  const server = createApp().listen(0);
  t.after(() => { server.close(); });
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  async function move(pipelineStageId: string, expected = 200, expectedStageId?: string) {
    const response = await fetch(`http://127.0.0.1:${address.port}/api/deals/deal`, {
      method: 'PUT', body: JSON.stringify({ pipelineStageId, expectedStageId }),
      headers: { 'Content-Type': 'application/json',
        Authorization: 'Bearer ' + jwt.sign({ userId: user.id }, process.env.JWT_SECRET!) },
    });
    assert.equal(response.status, expected, await response.text());
  }
  await move('won', 404);
  deal.ownerId = user.id;
  await move('open');
  await move('lost', 409, 'other');
  assert.equal(writes, 0);
  await move('lost', 200, 'open');
  assert.ok(deal.closedAt);
  assert.equal(stays[1]?.leftAt, stays[0]?.enteredAt);
  await move('open');
  assert.equal(deal.closedAt, null);
  assert.equal(deal.stageEnteredAt, initial);
  assert.equal(stays.length, 1);
  assert.equal(stays[0]?.leftAt, null);
  await move('won');
  const wonAt = deal.closedAt;
  await move('lost');
  assert.ok(deal.closedAt);
  assert.notEqual(deal.closedAt, wonAt);
  await move('other', 200);
  assert.equal(deal.closedAt, null);
  race = true;
  const before = structuredClone(stays);
  await move('won', 409);
  assert.deepEqual(stays, before);
});

test('funnel counts skips, regression, wins and untracked losses without zero division', () => {
  const funnel = createFunnel(['a','b','c','won'].map(id => ({ id, name: id, color: '', isWon: id === 'won' })));
  assert.equal(funnel.result().overallConversion, 0);
  const base = { value: 10, pipelineStageId: 'lost', isLost: true, isWon: false, stageHistory: [] };
  funnel.add(base);
  assert.deepEqual(funnel.result().funnel.map(s => s.conversionFromPrev), [null, 0, null, null]);
  funnel.add({ ...base, pipelineStageId: 'won', isWon: true, isLost: false });
  const stay = { stageId: 'c', isLost: false, estimated: false, enteredAt: new Date(0), leftAt: new Date(DAY) };
  funnel.add({ ...base, stageHistory: [stay] });
  funnel.add({ ...base, isLost: false, pipelineStageId: 'a', stageHistory: [{ ...stay, estimated: true, leftAt: new Date(5 * DAY) }] });
  const result = funnel.result();
  assert.deepEqual(result.funnel.map(s => s.reached), [4,3,3,1]);
  assert.deepEqual(result.funnel.map(s => s.lostHere), [1,0,1,0]);
  assert.equal(result.funnel[2]?.avgDays, 1);
  assert.equal(result.biggestDropStageId, 'won');
  assert.equal(result.overallConversion, 0.25);
  assert.equal(result.hasEstimates, true);
});

test('attention includes exactly 14/7 days, excludes recent activities and due today', async t => {
  const now = Date.parse('2026-12-26T16:00Z');
  const today = new Date('2026-12-26');
  const old = new Date(now - 14 * DAY);
  mockDelegate(t, prisma.activity, 'groupBy', () => [{ leadId: 'active' }]);
  const base = { companyId, leadId: 'quiet', stageEnteredAt: old, expectedCloseDate: today } as Deal;
  const rows = await boardDeals([base, { ...base, leadId: 'active', expectedCloseDate: new Date(+today - DAY) },
    { ...base, stageEnteredAt: new Date(+old + 1) }, { ...base, isWon: true }], now);
  assert.deepEqual(rows.map(d => [d.isOverdue,d.isStalled]), [[false,true],[true,false],[false,false],[false,false]]);
  assert.deepEqual(attentionWhere(companyId, 'overdue', now).expectedCloseDate, { lt: today });
  assert.deepEqual(attentionWhere(companyId, 'stalled', now).stageEnteredAt, { lte: old });
  const cutoff = new Date(now - 7 * DAY);
  assert.deepEqual(followUpWhere(companyId, now), { status: { in: ['new','contacted'] },
    createdAt: { lte: cutoff }, activities: { none: { companyId, createdAt: { gt: cutoff } } } });
});

test('previous window ends exclusively at current start and spans the same days', () => {
  const start = new Date(2026, 11, 20);
  assert.deepEqual(previousWindow(start, new Date(2026, 11, 26, 14)), { gte: new Date(2026, 11, 13), lt: start });
});
