import { PrismaClient } from '@prisma/client';
import { getRuntime } from '../runtime.js';

let nodeClient: PrismaClient | undefined;

function currentClient(): PrismaClient {
  const runtime = getRuntime();
  if (runtime) return runtime.prisma;
  if (globalThis.navigator?.userAgent === 'Cloudflare-Workers') {
    throw new Error('Missing Worker invocation context');
  }

  return nodeClient ??= new PrismaClient({
    log: process.env.NODE_ENV === 'production' ? ['error'] : ['query', 'error', 'warn'],
    datasources: { db: { url: process.env.DATABASE_URL } },
  });
}

// Return delegates unchanged so PrismaPromises and test overrides retain their identity.
const prisma = new Proxy({} as PrismaClient, {
  get(_target, key) {
    const client = currentClient();
    const value = Reflect.get(client, key);
    return typeof value === 'function' ? value.bind(client) : value;
  },
  set(_target, key, value) {
    return Reflect.set(currentClient(), key, value);
  },
});

export async function disconnectPrisma() {
  await nodeClient?.$disconnect();
}

export default prisma;
