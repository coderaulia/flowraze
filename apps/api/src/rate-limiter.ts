import { DurableObject } from 'cloudflare:workers';

interface WindowState {
  totalHits: number;
  resetTime: number;
}

const STATE_KEY = 'state';

/**
 * Per-key fixed-window rate limiter backed by a Cloudflare Durable Object.
 * One object instance exists per prefixed limiter key (e.g. "auth:<ip>").
 *
 * Workers-only module — never import from Node code.
 */
export class RateLimiter extends DurableObject {
  async increment(windowMs: number): Promise<WindowState> {
    const now = Date.now();
    const existing = await this.ctx.storage.get<WindowState>(STATE_KEY);

    if (!existing || existing.resetTime <= now) {
      const next: WindowState = {
        totalHits: 1,
        resetTime: now + windowMs,
      };
      await this.ctx.storage.put(STATE_KEY, next);
      await this.ctx.storage.setAlarm(next.resetTime);
      return next;
    }

    const next: WindowState = {
      totalHits: existing.totalHits + 1,
      resetTime: existing.resetTime,
    };
    await this.ctx.storage.put(STATE_KEY, next);
    return next;
  }

  async decrement(): Promise<void> {
    const now = Date.now();
    const existing = await this.ctx.storage.get<WindowState>(STATE_KEY);
    if (!existing || existing.resetTime <= now || existing.totalHits <= 0) {
      return;
    }

    await this.ctx.storage.put(STATE_KEY, {
      totalHits: existing.totalHits - 1,
      resetTime: existing.resetTime,
    });
  }

  async reset(): Promise<void> {
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  async alarm(): Promise<void> {
    const existing = await this.ctx.storage.get<WindowState>(STATE_KEY);
    if (!existing || existing.resetTime <= Date.now()) {
      await this.ctx.storage.deleteAll();
      return;
    }
    await this.ctx.storage.setAlarm(existing.resetTime);
  }
}
