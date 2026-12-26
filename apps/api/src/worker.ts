import { createServer } from 'node:http';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import { httpServerHandler } from 'cloudflare:node';
import pg from 'pg';
import { createApp } from './app.js';
import { runFrequentJobs, runRenewalJob } from './jobs.js';
import { RateLimiter } from './rate-limiter.js';
import { getRuntime, runWithRuntime } from './runtime.js';
import type { RuntimeContext } from './runtime.js';

export { RateLimiter };

interface Env {
  HYPERDRIVE: Hyperdrive;
  RATE_LIMITER: DurableObjectNamespace<RateLimiter>;
  JWT_SECRET: string;
}

const app = createApp({ worker: true });
const server = createServer((req, res) => {
  // The bridge can return response headers before Express finishes streaming.
  getRuntime()!.waitUntil(new Promise<void>((resolve) => {
    res.once('finish', resolve);
    res.once('close', resolve);
  }));
  app(req, res);
});
server.listen(8080);
const bridge = httpServerHandler({ port: 8080 });

async function invoke<T>(env: Env, ctx: ExecutionContext, work: () => Promise<T> | T) {
  if (!env.JWT_SECRET) throw new Error('Missing required Worker secret JWT_SECRET');

  const pool = new pg.Pool({ connectionString: env.HYPERDRIVE.connectionString, max: 2 });
  const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });
  const pending: Promise<unknown>[] = [];
  const limiter = (key: string) => env.RATE_LIMITER.get(env.RATE_LIMITER.idFromName(key));
  const runtime: RuntimeContext = {
    prisma,
    waitUntil(promise) {
      pending.push(promise.catch((error) => console.error('Background task failed', error)));
    },
    rateLimit: {
      async increment(key, windowMs) {
        const { totalHits, resetTime } = await limiter(key).increment(windowMs);
        return { totalHits, resetTime: new Date(resetTime) };
      },
      decrement: (key) => limiter(key).decrement(),
      reset: (key) => limiter(key).reset(),
    },
  };

  async function cleanup() {
    // Tasks can enqueue more work even after the HTTP response has finished.
    while (pending.length) await Promise.all(pending.splice(0));
    try {
      await prisma.$disconnect();
    } finally {
      await pool.end();
    }
  }

  try {
    return await runWithRuntime(runtime, work);
  } finally {
    ctx.waitUntil(cleanup());
  }
}

export default {
  fetch(request, env, ctx) {
    const forwarded = new Request<unknown, IncomingRequestCfProperties>(request);
    forwarded.headers.set('X-Forwarded-For', request.headers.get('CF-Connecting-IP') || '127.0.0.1');
    return invoke(env, ctx, () => bridge.fetch!(forwarded, env, ctx));
  },
  async scheduled(controller, env, ctx) {
    switch (controller.cron) {
      case '* * * * *':
        return invoke(env, ctx, runFrequentJobs);
      case '0 * * * *':
        return invoke(env, ctx, runRenewalJob);
    }
  },
} satisfies ExportedHandler<Env>;
