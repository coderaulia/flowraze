import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { createApp } from '../app.js';

async function withServer(run: (baseUrl: string, port: number) => Promise<void>) {
  const server: Server = createApp().listen(0);
  try {
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Failed to obtain server test address');
    }
    await run(`http://127.0.0.1:${address.port}`, address.port);
  } finally {
    server.close();
  }
}

test('POST /api/health rejects Content-Encoding: br (CVE-2026-111497)', async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/health`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Encoding': 'br',
      },
      body: Buffer.from([0x1b, 0x03, 0x00, 0x00, 0x00]), // Dummy Brotli bytes
    });

    assert.equal(response.status, 415);
    const body = await response.json() as { code?: string };
    assert.equal(body.code, 'UNSUPPORTED_MEDIA_ENCODING');
  });
});

test('POST /api/health rejects Content-Encoding containing br variant', async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/health`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Encoding': 'gzip, br',
      },
      body: Buffer.from([0x1b, 0x03, 0x00]),
    });

    assert.equal(response.status, 415);
  });
});

test('Raw HTTP request rejects malformed Content-Encoding with encoded NUL byte (CVE-2026-105482)', async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/health`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Encoding': 'gzip%00evil',
      },
      body: JSON.stringify({ test: true }),
    });

    assert.equal(response.status, 415);
  });
});

test('GET /api/health returns 200 with normal requests', async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/health`);
    assert.equal(response.status, 200);
    const body = await response.json() as { status: string };
    assert.equal(body.status, 'ok');
  });
});
