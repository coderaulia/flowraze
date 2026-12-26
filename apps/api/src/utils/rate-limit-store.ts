import { MemoryStore, type IncrementResponse, type Options, type Store } from 'express-rate-limit';
import { getRuntime } from '../runtime.js';

const DEFAULT_WINDOW_MS = 60_000;

/**
 * express-rate-limit v8 Store that delegates to the Cloudflare Workers runtime
 * (Durable Object) when present, and otherwise falls back to express-rate-limit's
 * MemoryStore created lazily on first Node use.
 *
 * Workers forbid timers and I/O at module scope, so init() only records options
 * and defers MemoryStore creation (and its cleanup interval) until a Node request
 * actually touches the store.
 */
export class RuntimeRateLimitStore implements Store {
  readonly localKeys = false;
  readonly prefix: string;

  private windowMs = DEFAULT_WINDOW_MS;
  private initOptions?: Options;
  private memoryStore?: MemoryStore;

  constructor(prefix: string) {
    this.prefix = prefix;
  }

  init(options: Options): void {
    this.initOptions = options;
    this.windowMs = options.windowMs;
    if (this.memoryStore) {
      this.memoryStore.init(options);
    }
  }

  private prefixedKey(key: string): string {
    return `${this.prefix}${key}`;
  }

  private getMemoryStore(): MemoryStore {
    if (!this.memoryStore) {
      const store = new MemoryStore();
      store.init(this.initOptions ?? ({ windowMs: this.windowMs } as Options));
      this.memoryStore = store;
    }
    return this.memoryStore;
  }

  async increment(key: string): Promise<IncrementResponse> {
    const fullKey = this.prefixedKey(key);
    const runtimeRateLimit = getRuntime()?.rateLimit;
    if (runtimeRateLimit) {
      return runtimeRateLimit.increment(fullKey, this.windowMs);
    }
    return this.getMemoryStore().increment(fullKey);
  }

  async decrement(key: string): Promise<void> {
    const fullKey = this.prefixedKey(key);
    const runtimeRateLimit = getRuntime()?.rateLimit;
    if (runtimeRateLimit) {
      await runtimeRateLimit.decrement(fullKey);
      return;
    }
    if (!this.memoryStore) {
      return;
    }
    await this.memoryStore.decrement(fullKey);
  }

  async resetKey(key: string): Promise<void> {
    const fullKey = this.prefixedKey(key);
    const runtimeRateLimit = getRuntime()?.rateLimit;
    if (runtimeRateLimit) {
      await runtimeRateLimit.reset(fullKey);
      return;
    }
    if (!this.memoryStore) {
      return;
    }
    await this.memoryStore.resetKey(fullKey);
  }

  shutdown(): void {
    if (this.memoryStore) {
      this.memoryStore.shutdown();
      this.memoryStore = undefined;
    }
  }
}
