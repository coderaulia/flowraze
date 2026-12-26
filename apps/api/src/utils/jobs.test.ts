import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../prisma/index.js';
import { runFrequentJobs } from '../jobs.js';
import { processWebhookDelivery } from './webhooks.js';
import { processAutomationRun, processPendingAutomationRuns } from './automation.js';

type Args = { where: Record<string, unknown>; data: Record<string, unknown> };

const restores: Array<() => void> = [];

function mock(target: object, method: string, implementation: unknown) {
  const record = target as Record<string, unknown>;
  const original = record[method];
  record[method] = implementation;
  restores.push(() => {
    record[method] = original;
  });
}

afterEach(() => {
  while (restores.length > 0) restores.pop()?.();
});

test('a delivery claimed elsewhere is not sent', async () => {
  let fetched = false;
  mock(globalThis, 'fetch', async () => {
    fetched = true;
    return new Response();
  });
  mock(prisma.webhookDelivery, 'updateMany', async () => ({ count: 0 }));

  await processWebhookDelivery('delivery-1');

  assert.equal(fetched, false);
});

test('a delivery claim leases past the fetch timeout', async () => {
  let claim: Args | undefined;
  mock(prisma.webhookDelivery, 'updateMany', async (args: Args) => {
    claim = args;
    return { count: 0 };
  });

  await processWebhookDelivery('delivery-1');

  assert.equal(claim?.where.status, 'pending');
  assert.ok((claim?.data.nextRetryAt as Date).getTime() > Date.now() + 10_000);
});

test('an automation run claimed elsewhere is not executed', async () => {
  let loaded = false;
  mock(prisma.automationRun, 'updateMany', async () => ({ count: 0 }));
  mock(prisma.automationRun, 'findUnique', async () => {
    loaded = true;
    return null;
  });

  await processAutomationRun('run-1');

  assert.equal(loaded, false);
});

test('expired running runs are requeued, or failed once out of attempts', async () => {
  const updates: Args[] = [];
  mock(prisma.automationRun, 'updateMany', async (args: Args) => {
    updates.push(args);
    return { count: 1 };
  });
  mock(prisma.automationRun, 'findMany', async () => []);

  await processPendingAutomationRuns();

  assert.deepEqual(updates.map((u) => [u.where.status, u.where.retryCount, u.data.status]), [
    ['running', { gte: 2 }, 'failed'],
    ['running', { lt: 2 }, 'pending'],
  ]);
  assert.ok(updates.every((u) => (u.where.nextRetryAt as { lte: Date }).lte <= new Date()));
});

test('a failing webhook job does not stop the automation job', async () => {
  let automationRan = false;
  const errors: unknown[] = [];
  mock(console, 'error', (message: unknown) => errors.push(message));
  mock(prisma.webhookDelivery, 'findMany', async () => {
    throw new Error('database down');
  });
  mock(prisma.automationRun, 'updateMany', async () => ({ count: 0 }));
  mock(prisma.automationRun, 'findMany', async () => {
    automationRan = true;
    return [];
  });

  await runFrequentJobs();

  assert.equal(automationRan, true);
  assert.deepEqual(errors, ['Webhook retry processor error:']);
});
