import { Router } from 'express';
import type { PipelineStage } from '@prisma/client';
import prisma from '../prisma/index.js';
import { authenticate, AuthRequest, companyDataScope } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { getPagination, getPaginationArgs, paginatedResponse } from '../utils/pagination.js';
import {
  optionalDate,
  optionalNonEmptyString,
  requireAtLeastOneField,
  requireNumber,
  requireObjectBody,
  requireString,
  setIfPresent,
} from '../utils/request.js';
import { boardDeals, boardInclude, dealFilters } from '../utils/board.js';
import { dispatchWebhookEvent, toWebhookPayload } from '../utils/webhooks.js';
import { dispatchAutomationEvent, toAutomationPayload } from '../utils/automation.js';
import { assertLeadVisible, dealScope } from '../utils/data-scope.js';
import { runInBackground } from '../runtime.js';

const router = Router();
const DEAL_STATUSES = ['active', 'closed'] as const;

function notes(value: unknown) {
  if (value == null) return null;
  if (typeof value !== 'string' || value.trim().length > 5000) throw new AppError(400, 'Notes must be at most 5000 characters');
  return value.trim() || null;
}

function snapshot(stage: PipelineStage, companyId: string, changedById: string, enteredAt: Date) {
  return { companyId, changedById, enteredAt, stageId: stage.id, pipelineId: stage.pipelineId,
    stageName: stage.name, color: stage.color, order: stage.order, isWon: stage.isWon, isLost: stage.isLost };
}

router.use(authenticate, companyDataScope);

router.get('/', async (req: AuthRequest, res, next) => {
  try {
    const now = Date.now();
    const pagination = getPagination(req.query);
    const scopedWhere = await dealFilters(req, now);
    const [deals, total] = await prisma.$transaction([
      prisma.deal.findMany({
        where: scopedWhere,
        include: boardInclude,
        orderBy: { createdAt: 'desc' },
        ...getPaginationArgs(pagination),
      }),
      prisma.deal.count({ where: scopedWhere }),
    ]);

    res.json(paginatedResponse(await boardDeals(deals, now), pagination, total));
  } catch (error) {
    next(error);
  }
});

router.get('/:id', async (req: AuthRequest, res, next) => {
  try {
    const deal = await prisma.deal.findFirst({
      where: await dealScope(req, { id: req.params.id }),
      include: {
        ...boardInclude,
        lead: true,
        stageHistory: {
          where: { companyId: req.companyId! },
          orderBy: { enteredAt: 'asc' },
          select: { id: true, stageId: true, stageName: true, color: true, enteredAt: true, leftAt: true, estimated: true },
        },
      },
    });

    if (!deal) {
      throw new AppError(404, 'Deal not found');
    }

    res.json({ success: true, data: (await boardDeals([deal]))[0] });
  } catch (error) {
    next(error);
  }
});

router.post('/', async (req: AuthRequest, res, next) => {
  try {
    const body = requireObjectBody(req.body);
    const leadId = requireString(body, 'leadId', 'Lead');
    const title = requireString(body, 'title', 'Title');
    const value = requireNumber(body, 'value', 'Value');
    const expectedCloseDate = optionalDate(body.expectedCloseDate) ?? undefined;
    await assertLeadVisible(req, leadId);

    const stageRecord = await prisma.pipelineStage.findFirst({
      where: body.pipelineStageId
        ? { id: String(body.pipelineStageId), pipeline: { companyId: req.companyId! } }
        : { pipeline: { companyId: req.companyId!, isDefault: true } },
      orderBy: { order: 'asc' },
    });
    if (!stageRecord) throw new AppError(400, 'Invalid pipeline stage');
    const { id: pipelineStageId, pipelineId } = stageRecord;

    // Wrap the entire create flow in a transaction to prevent orphaned records
    const deal = await prisma.$transaction(async (tx) => {
      const existingDeal = await tx.deal.findFirst({
        where: {
          companyId: req.companyId!,
          leadId,
          ownerId: req.userId!,
          title: { equals: title, mode: 'insensitive' },
        },
        select: { id: true },
      });

      if (existingDeal) {
        throw new AppError(409, 'Deal already exists for this lead and owner', 'DUPLICATE_DEAL');
      }

      const now = new Date();
      const newDeal = await tx.deal.create({
        data: {
          companyId: req.companyId!,
          leadId,
          title,
          notes: notes(body.notes),
          createdAt: now,
          stageEnteredAt: now,
          stageHistory: { create: snapshot(stageRecord, req.companyId!, req.userId!, now) },
          value,
          pipelineId,
          pipelineStageId,
          isWon: stageRecord.isWon,
          isLost: stageRecord.isLost,
          expectedCloseDate,
          closedAt: stageRecord.isWon || stageRecord.isLost ? now : undefined,
          ownerId: req.userId!,
        },
        include: {
          lead: { select: { id: true, fullName: true, companyName: true, phone: true, serviceType: true, source: true } },
          owner: { select: { id: true, name: true } },
          pipelineStage: { select: { id: true, name: true, color: true, isWon: true, isLost: true, order: true } },
        },
      });

      const campaign = await tx.campaign.create({
        data: {
          companyId: req.companyId!,
          name: `[Project] ${newDeal.title}`,
          type: newDeal.lead.serviceType || 'Project',
          channel: newDeal.lead.source || 'organic',
          startDate: new Date(),
          salesOwnerId: newDeal.ownerId,
          cost: 0,
        },
      });

      await tx.lead.update({
        where: { id: newDeal.leadId, companyId: req.companyId! },
        data: { campaignId: campaign.id },
      });

      return newDeal;
    });

    // Fire-and-forget events outside the transaction
    runInBackground('Deal webhook dispatch', dispatchWebhookEvent('deal_created', toWebhookPayload({ deal }), req.companyId!));
    runInBackground('Deal automation dispatch', dispatchAutomationEvent(req.companyId!, 'deal_created', toAutomationPayload({ deal })));
    if (deal.isWon) {
      runInBackground('Deal won webhook dispatch', dispatchWebhookEvent('deal_won', toWebhookPayload({ deal }), req.companyId!));
      runInBackground('Deal won automation dispatch', dispatchAutomationEvent(req.companyId!, 'deal_won', toAutomationPayload({ deal })));
    }

    res.status(201).json({ success: true, data: (await boardDeals([deal]))[0] });
  } catch (error) {
    next(error);
  }
});

router.put('/:id', async (req: AuthRequest, res, next) => {
  try {
    const body = requireObjectBody(req.body);
    const data: Record<string, unknown> = {};

    setIfPresent(data, body, 'title', optionalNonEmptyString);
    setIfPresent(data, body, 'value', (value) => requireNumber({ value }, 'value', 'Value'));
    setIfPresent(data, body, 'expectedCloseDate', optionalDate);
    setIfPresent(data, body, 'notes', notes);
    if (body.status !== undefined) {
      if (!DEAL_STATUSES.includes(body.status as typeof DEAL_STATUSES[number])) throw new AppError(400, 'Invalid status');
      data.status = body.status;
    }
    requireAtLeastOneField(body.pipelineStageId === undefined ? data : { pipelineStageId: body.pipelineStageId });

    const scope = await dealScope(req, { id: req.params.id });
    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.deal.findFirst({ where: scope, include: boardInclude });
      if (!existing) throw new AppError(404, 'Deal not found');
      const moving = body.pipelineStageId !== undefined && body.pipelineStageId !== existing.pipelineStageId;
      // Lets a board that is out of date find out instead of overwriting a newer move.
      if (moving && body.expectedStageId !== undefined && body.expectedStageId !== existing.pipelineStageId) {
        throw new AppError(409, 'Deal changed, refresh and retry');
      }
      if (!moving && !Object.keys(data).length) return { deal: existing, previousState: null };

      const stage = moving ? await tx.pipelineStage.findFirst({
        where: { id: String(body.pipelineStageId), pipeline: { companyId: req.companyId! } },
      }) : null;
      if (moving && !stage) throw new AppError(400, 'Invalid pipeline stage');
      const companyId = req.companyId!;
      const dealId = existing.id;
      const now = new Date();
      const history = stage ? await tx.dealStageHistory.findMany({
        where: { companyId, dealId }, orderBy: [{ enteredAt: 'desc' }, { leftAt: { sort: 'desc', nulls: 'first' } }], take: 2,
      }) : [];
      const [current, previous] = history;
      const undo = stage && current && !current.leftAt && !current.estimated && previous?.stageId === stage.id
        && +now - +current.enteredAt <= 120000 ? previous : null;
      if (stage) {
        Object.assign(data, { pipelineStageId: stage.id, pipelineId: stage.pipelineId,
          isWon: stage.isWon, isLost: stage.isLost, stageEnteredAt: undo?.enteredAt ?? now });
        if (!stage.isWon && !stage.isLost) data.closedAt = null;
        else if (existing.isWon !== stage.isWon || existing.isLost !== stage.isLost) data.closedAt = now;
      }

      // Claim the observed stage before touching history. Postgres rechecks this after lock waits.
      const write = await tx.deal.updateMany({
        where: { ...scope, pipelineStageId: existing.pipelineStageId, stageEnteredAt: existing.stageEnteredAt },
        data,
      });
      if (!write.count) throw new AppError(409, 'Deal changed, refresh and retry');
      if (stage) {
        if (undo && current) {
          await tx.dealStageHistory.delete({ where: { companyId, id: current.id } });
          await tx.dealStageHistory.update({ where: { companyId, id: undo.id }, data: { leftAt: null } });
        } else {
          await tx.dealStageHistory.updateMany({ where: { companyId, dealId, leftAt: null }, data: { leftAt: now } });
          await tx.dealStageHistory.create({ data: { dealId, ...snapshot(stage, companyId, req.userId!, now) } });
        }
      }
      const deal = await tx.deal.findFirstOrThrow({ where: scope, include: boardInclude });
      return { deal, previousState: existing };
    });
    const { deal, previousState } = result;
    if (!previousState) {
      res.json({ success: true, data: (await boardDeals([deal]))[0] });
      return;
    }

    // Fire-and-forget events outside the transaction
    runInBackground('Deal updated webhook dispatch', dispatchWebhookEvent('deal_updated', toWebhookPayload({ deal }), req.companyId!));

    if (!previousState.isWon && deal.isWon) {
      runInBackground('Deal won webhook dispatch', dispatchWebhookEvent('deal_won', toWebhookPayload({ deal }), req.companyId!));
      runInBackground('Deal won automation dispatch', dispatchAutomationEvent(req.companyId!, 'deal_won', toAutomationPayload({ deal })));
    }

    if (!previousState.isLost && deal.isLost) {
      runInBackground('Deal lost webhook dispatch', dispatchWebhookEvent('deal_lost', toWebhookPayload({ deal }), req.companyId!));
      runInBackground('Deal lost automation dispatch', dispatchAutomationEvent(req.companyId!, 'deal_lost', toAutomationPayload({ deal })));
    }

    if (body.pipelineStageId !== undefined && previousState.pipelineStageId !== deal.pipelineStageId) {
      runInBackground('Deal stage changed webhook dispatch', dispatchWebhookEvent('deal_stage_changed', toWebhookPayload({
        deal,
        previousStageId: previousState.pipelineStageId,
      }), req.companyId!));
      runInBackground('Deal stage changed automation dispatch', dispatchAutomationEvent(req.companyId!, 'deal_stage_changed', toAutomationPayload({
        deal,
        previousStageId: previousState.pipelineStageId,
      })));
    }

    res.json({ success: true, data: (await boardDeals([deal]))[0] });
  } catch (error) {
    next(error);
  }
});

router.delete('/:id', async (req: AuthRequest, res, next) => {
  try {
    const existingDeal = await prisma.deal.findFirst({
      where: await dealScope(req, { id: req.params.id }),
      select: { id: true },
    });

    if (!existingDeal) {
      throw new AppError(404, 'Deal not found');
    }

    await prisma.deal.delete({ where: { id: existingDeal.id, companyId: req.companyId! } });
    runInBackground('Deal deleted webhook dispatch', dispatchWebhookEvent('deal_deleted', toWebhookPayload({ id: existingDeal.id }), req.companyId!));
    res.json({ success: true, data: null });
  } catch (error) {
    next(error);
  }
});

export default router;
