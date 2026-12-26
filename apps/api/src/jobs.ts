/**
 * Scheduled jobs shared by the Node server (intervals) and the Workers cron trigger.
 * Overlapping or multi-instance runs are safe: each unit of work is claimed in the
 * database before it is processed.
 */
import { processPendingAutomationRuns } from './utils/automation.js';
import { processSubscriptionRenewals } from './utils/subscription.js';
import { processPendingWebhooks } from './utils/webhooks.js';

async function runJob(label: string, job: () => Promise<unknown>) {
  try {
    await job();
  } catch (error) {
    console.error(`${label} error:`, error);
  }
}

export async function runFrequentJobs(): Promise<void> {
  await Promise.all([
    runJob('Webhook retry processor', processPendingWebhooks),
    runJob('Automation retry processor', processPendingAutomationRuns),
  ]);
}

export async function runRenewalJob(): Promise<void> {
  await runJob('Subscription renewal processor', processSubscriptionRenewals);
}
