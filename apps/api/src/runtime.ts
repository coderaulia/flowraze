import { AsyncLocalStorage } from 'node:async_hooks';
import type { PrismaClient } from '@prisma/client';

export interface RateLimitHit {
  totalHits: number;
  resetTime: Date;
}

/**
 * Per-invocation services supplied by the Cloudflare Workers entry point.
 * On Node there is no runtime context and callers use their process-wide defaults.
 */
export interface RuntimeContext {
  /** Workers cannot share sockets between requests, so each invocation has its own client. */
  prisma: PrismaClient;
  /** Keeps the invocation, and its Prisma client, alive until the promise settles. */
  waitUntil(promise: Promise<unknown>): void;
  rateLimit: {
    increment(key: string, windowMs: number): Promise<RateLimitHit>;
    decrement(key: string): Promise<void>;
    reset(key: string): Promise<void>;
  };
}

const storage = new AsyncLocalStorage<RuntimeContext>();

export function runWithRuntime<T>(context: RuntimeContext, callback: () => T): T {
  return storage.run(context, callback);
}

export function getRuntime(): RuntimeContext | undefined {
  return storage.getStore();
}

/** Runs work that outlives the response. Failures are logged, never thrown. */
export function runInBackground(label: string, work: Promise<unknown>): void {
  const settled = work.catch((error) => {
    console.error(`${label} failed:`, error);
  });
  getRuntime()?.waitUntil(settled);
}
