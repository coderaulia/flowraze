import type { Prisma, WebhookEvent } from '@prisma/client';
import prisma from '../prisma/index.js';
import { runInBackground } from '../runtime.js';
import { signWebhookPayload } from './security.js';

const MAX_RETRIES = 5;
// How long a claimed delivery is hidden from other processors. Must exceed the 10 s
// fetch timeout; a delivery whose processor was killed is retried once it expires.
const CLAIM_LEASE_MS = 2 * 60 * 1000;

function getNextRetryAt(retryCount: number): Date {
  const baseDelayMs = 60 * 1000; // 1 minute
  const delayMs = baseDelayMs * Math.pow(5, retryCount);
  return new Date(Date.now() + delayMs);
}

export async function processWebhookDelivery(deliveryId: string) {
  // Atomic claim: only one caller can move a due delivery's nextRetryAt into the future.
  const now = Date.now();
  const claim = await prisma.webhookDelivery.updateMany({
    where: { id: deliveryId, status: 'pending', nextRetryAt: { lte: new Date(now) } },
    data: { nextRetryAt: new Date(now + CLAIM_LEASE_MS) },
  });
  if (claim.count !== 1) return;

  const delivery = await prisma.webhookDelivery.findUnique({
    where: { id: deliveryId },
    include: { endpoint: true },
  });

  if (!delivery) return;

  const endpoint = delivery.endpoint;
  const body = JSON.stringify({
    event: delivery.event,
    payload: delivery.payload,
    createdAt: delivery.createdAt.toISOString(),
  });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);

  try {
    const response = await fetch(endpoint.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept-Encoding': 'identity', // Defense-in-depth against CVE-2026-111497 Brotli decoder RCE
        'X-FlowRaze-Event': delivery.event,
        'X-FlowRaze-Signature': signWebhookPayload(endpoint.secret, body),
      },
      body,
      signal: controller.signal,
    });

    if (response.ok) {
      await prisma.$transaction([
        prisma.webhookDelivery.update({
          where: { id: delivery.id },
          data: {
            status: 'success',
            responseStatus: response.status,
            error: null,
            nextRetryAt: null,
          },
        }),
        prisma.webhookEndpoint.update({
          where: { id: endpoint.id },
          data: { lastTriggeredAt: new Date() },
        }),
      ]);
    } else {
      throw new Error(`HTTP ${response.status}`);
    }
  } catch (error) {
    // Use atomic increment for retryCount
    const updated = await prisma.webhookDelivery.update({
      where: { id: delivery.id },
      data: { retryCount: { increment: 1 } },
      select: { retryCount: true },
    });

    const shouldRetry = updated.retryCount < MAX_RETRIES;
    await prisma.webhookDelivery.update({
      where: { id: delivery.id },
      data: {
        status: shouldRetry ? 'pending' : 'failed',
        error: error instanceof Error ? error.message : 'Webhook request failed',
        responseStatus: null,
        nextRetryAt: shouldRetry ? getNextRetryAt(updated.retryCount) : null,
      },
    });
  } finally {
    clearTimeout(timeout);
  }
}

export async function processPendingWebhooks() {
  const pendingDeliveries = await prisma.webhookDelivery.findMany({
    where: {
      status: 'pending',
      nextRetryAt: {
        lte: new Date(),
      },
    },
    take: 20, // Process in batches
  });

  for (const delivery of pendingDeliveries) {
    // Process them asynchronously but serially or fire-and-forget
    await processWebhookDelivery(delivery.id);
  }
}

export async function dispatchWebhookEvent(event: WebhookEvent, payload: Prisma.InputJsonValue, companyId?: string) {
  const endpoints = await prisma.webhookEndpoint.findMany({
    where: {
      ...(companyId ? { companyId } : {}),
      event,
      isActive: true,
    },
  });

  if (endpoints.length === 0) {
    return;
  }

  // Create pending deliveries
  const deliveries = await Promise.all(
    endpoints.map((endpoint) =>
      prisma.webhookDelivery.create({
        data: {
          endpointId: endpoint.id,
          event,
          payload,
          status: 'pending',
          nextRetryAt: new Date(), // Immediate first try
        },
      })
    )
  );

  // Trigger processing asynchronously in the background
  for (const delivery of deliveries) {
    runInBackground(`Webhook delivery ${delivery.id}`, processWebhookDelivery(delivery.id));
  }
}

export function toWebhookPayload(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}
