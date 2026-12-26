import dotenv from 'dotenv';
dotenv.config();

import { createApp } from './app.js';
import { disconnectPrisma } from './prisma/index.js';
import { runFrequentJobs, runRenewalJob } from './jobs.js';

if (process.env.NODE_ENV === 'production' && !process.env.JWT_SECRET) {
  console.error('CRITICAL: JWT_SECRET must be set in production');
  process.exit(1);
}

const app = createApp();
const PORT = process.env.PORT || 3000;

// ─── Server startup ──────────────────────────────────────────────────────────

const server = app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});

// Configure keep-alive and timeout values to coordinate with reverse proxies
// and prevent premature socket reuse / race condition issues (CVE-2026-105481)
server.keepAliveTimeout = 65000; // 65s (longer than typical 60s proxy timeouts)
server.headersTimeout = 66000;   // 66s (must be higher than keepAliveTimeout)
server.requestTimeout = 30000;   // 30s max request duration to prevent stalled sockets

// Webhook and automation retry processors — every 60 seconds
const frequentInterval = setInterval(runFrequentJobs, 60 * 1000);

// Subscription renewal processor — every hour
const renewalInterval = setInterval(runRenewalJob, 60 * 60 * 1000);

// Run once on startup (after a short delay to let DB connections settle)
const startupTimeout = setTimeout(() => {
  runRenewalJob();
}, 10_000);

// ─── Graceful shutdown ───────────────────────────────────────────────────────

async function shutdown(signal: string) {
  console.log(`\n${signal} received. Shutting down gracefully...`);

  clearInterval(frequentInterval);
  clearInterval(renewalInterval);
  clearTimeout(startupTimeout);

  server.close(async () => {
    console.log('HTTP server closed.');
    await disconnectPrisma();
    console.log('Database connections closed.');
    process.exit(0);
  });

  // Force exit after 10 seconds if graceful shutdown stalls
  setTimeout(() => {
    console.error('Forced shutdown after timeout.');
    process.exit(1);
  }, 10_000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
