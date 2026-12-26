import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { PrismaClient } from '@prisma/client';
import type { Options } from 'express-rate-limit';
import { runWithRuntime, type RuntimeContext } from '../runtime.js';
import { RuntimeRateLimitStore } from './rate-limit-store.js';

function createRuntimeContext(calls: Array<{ method: string; key: string; windowMs?: number }>): RuntimeContext {
  const counts = new Map<string, { totalHits: number; resetTime: Date }>();

  return {
    prisma: {} as PrismaClient,
    waitUntil: () => {},
    rateLimit: {
      async increment(key: string, windowMs: number) {
        calls.push({ method: 'increment', key, windowMs });
        const existing = counts.get(key);
        const next = {
          totalHits: (existing?.totalHits ?? 0) + 1,
          resetTime: existing?.resetTime ?? new Date(Date.now() + windowMs),
        };
        counts.set(key, next);
        return next;
      },
      async decrement(key: string) {
        calls.push({ method: 'decrement', key });
        const existing = counts.get(key);
        if (existing && existing.totalHits > 0) {
          existing.totalHits -= 1;
        }
      },
      async reset(key: string) {
        calls.push({ method: 'reset', key });
        counts.delete(key);
      },
    },
  };
}

test('RuntimeRateLimitStore defers timer creation until first Node use', async () => {
  let intervalCalls = 0;
  const originalSetInterval = globalThis.setInterval;
  globalThis.setInterval = ((...args: Parameters<typeof setInterval>) => {
    intervalCalls += 1;
    return originalSetInterval(...args);
  }) as typeof setInterval;

  const store = new RuntimeRateLimitStore('lazy:');
  try {
    assert.equal(store.localKeys, false);
    assert.equal(store.prefix, 'lazy:');

    store.init({ windowMs: 30_000 } as Options);
    assert.equal(intervalCalls, 0, 'init() must not schedule timers at module scope');

    // Delegating to Workers runtime must also not instantiate MemoryStore or timers
    const calls: Array<{ method: string; key: string; windowMs?: number }> = [];
    const runtime = createRuntimeContext(calls);
    await runWithRuntime(runtime, async () => {
      await store.increment('198.51.100.10');
    });
    assert.equal(intervalCalls, 0, 'Workers runtime path must not start a Node interval');

    // First Node fallback call lazily creates MemoryStore
    await store.increment('198.51.100.10');
    assert.equal(intervalCalls, 1, 'First Node use should lazily initialize MemoryStore');
  } finally {
    store.shutdown();
    globalThis.setInterval = originalSetInterval;
  }
});

test('RuntimeRateLimitStore falls back to MemoryStore on Node with separate prefixes', async () => {
  const authStore = new RuntimeRateLimitStore('auth:');
  const registerStore = new RuntimeRateLimitStore('register:');

  authStore.init({ windowMs: 60_000 } as Options);
  registerStore.init({ windowMs: 60_000 } as Options);

  try {
    const first = await authStore.increment('203.0.113.50');
    assert.equal(first.totalHits, 1);
    assert.ok(first.resetTime instanceof Date);

    const second = await authStore.increment('203.0.113.50');
    assert.equal(second.totalHits, 2);

    // Different prefix tracks hits independently for the same IP
    const regFirst = await registerStore.increment('203.0.113.50');
    assert.equal(regFirst.totalHits, 1);

    await authStore.decrement('203.0.113.50');
    const afterDecrement = await authStore.increment('203.0.113.50');
    assert.equal(afterDecrement.totalHits, 2);

    await authStore.resetKey('203.0.113.50');
    const afterReset = await authStore.increment('203.0.113.50');
    assert.equal(afterReset.totalHits, 1);
  } finally {
    authStore.shutdown();
    registerStore.shutdown();
  }
});

test('RuntimeRateLimitStore delegates to runtime.rateLimit with distinct prefixes', async () => {
  const calls: Array<{ method: string; key: string; windowMs?: number }> = [];
  const runtime = createRuntimeContext(calls);

  const authStore = new RuntimeRateLimitStore('auth:');
  const registerStore = new RuntimeRateLimitStore('register:');
  authStore.init({ windowMs: 15 * 60 * 1000 } as Options);
  registerStore.init({ windowMs: 60 * 60 * 1000 } as Options);

  await runWithRuntime(runtime, async () => {
    const authHit1 = await authStore.increment('203.0.113.7');
    const authHit2 = await authStore.increment('203.0.113.7');
    const regHit1 = await registerStore.increment('203.0.113.7');

    assert.equal(authHit1.totalHits, 1);
    assert.equal(authHit2.totalHits, 2);
    assert.equal(regHit1.totalHits, 1);

    await authStore.decrement('203.0.113.7');
    await registerStore.resetKey('203.0.113.7');
  });

  assert.deepEqual(calls, [
    { method: 'increment', key: 'auth:203.0.113.7', windowMs: 15 * 60 * 1000 },
    { method: 'increment', key: 'auth:203.0.113.7', windowMs: 15 * 60 * 1000 },
    { method: 'increment', key: 'register:203.0.113.7', windowMs: 60 * 60 * 1000 },
    { method: 'decrement', key: 'auth:203.0.113.7' },
    { method: 'reset', key: 'register:203.0.113.7' },
  ]);
});
