import prisma from '../prisma/index.js';
import { AppError } from '../middleware/errorHandler.js';
import { dealScope, requireCompanyId } from './data-scope.js';
import { getQueryDate, getQueryEndDate, getQueryNumber, getQueryString } from './query.js';
import type { AuthRequest } from '../middleware/auth.js';
import type { Deal, Prisma } from '@prisma/client';

export const DAY = 86400000;
export const STALLED_DAYS = 14;
export const FOLLOW_UP_DAYS = 7;
export const stageSelect = { id: true, name: true, color: true, isWon: true, isLost: true, order: true } as const;
export const boardInclude = {
  lead: { select: { id: true, fullName: true, companyName: true, phone: true } },
  owner: { select: { id: true, name: true } },
  pipelineStage: { select: stageSelect },
} as const;

const open = { isWon: false, isLost: false };
const today = (now: number) => new Date(Math.floor(now / DAY) * DAY);

export function attentionWhere(companyId: string, attention: string, now: number): Prisma.DealWhereInput {
  if (attention === 'overdue') return { ...open, expectedCloseDate: { lt: today(now) } };
  if (attention !== 'stalled') throw new AppError(400, 'Invalid attention');
  const cutoff = new Date(now - STALLED_DAYS * DAY);
  return { ...open, stageEnteredAt: { lte: cutoff },
    lead: { activities: { none: { companyId, createdAt: { gt: cutoff } } } } };
}

export function followUpWhere(companyId: string, now: number): Prisma.LeadWhereInput {
  const cutoff = new Date(now - FOLLOW_UP_DAYS * DAY);
  return { status: { in: ['new', 'contacted'] }, createdAt: { lte: cutoff },
    activities: { none: { companyId, createdAt: { gt: cutoff } } } };
}

export function filterLeads(req: AuthRequest, where: Prisma.LeadWhereInput) {
  const attention = getQueryString(req.query.attention);
  if (!attention) return where;
  if (attention !== 'no_follow_up') throw new AppError(400, 'Invalid attention');
  return { ...where, AND: [followUpWhere(requireCompanyId(req), Date.now())] };
}

export async function boardDeals<T extends Deal>(rows: T[], now = Date.now()) {
  const leadIds = rows.filter(d => !d.isWon && !d.isLost && +d.stageEnteredAt <= now - STALLED_DAYS * DAY)
    .map(d => d.leadId);
  const active = leadIds.length ? await prisma.activity.groupBy({
    by: ['leadId'], where: { companyId: rows[0]!.companyId, leadId: { in: leadIds },
      createdAt: { gt: new Date(now - STALLED_DAYS * DAY) } },
  }) : [];
  const recent = new Set(active.map(a => a.leadId));
  return rows.map(d => {
    const daysInStage = Math.max(0, Math.floor((now - +d.stageEnteredAt) / DAY));
    const isOpen = !d.isWon && !d.isLost;
    return { ...d, daysInStage,
      isOverdue: isOpen && !!d.expectedCloseDate && d.expectedCloseDate < today(now),
      isStalled: isOpen && daysInStage >= STALLED_DAYS && !recent.has(d.leadId) };
  });
}

export async function dealFilters(req: AuthRequest, now = Date.now()) {
  const q = req.query;
  const companyId = requireCompanyId(req);
  const status = getQueryString(q.status);
  if (status !== undefined && status !== 'active' && status !== 'closed') throw new AppError(400, 'Invalid status');
  const where: Prisma.DealWhereInput = {};
  const pipelineId = getQueryString(q.pipeline ?? q.pipelineId);
  const stage = getQueryString(q.stage ?? q.pipelineStageId);
  const owner = getQueryString(q.owner ?? q.ownerId);
  const lead = getQueryString(q.leadId);
  if (pipelineId) where.pipelineId = pipelineId;
  if (stage) where.pipelineStageId = stage;
  if (owner) where.ownerId = owner;
  if (lead) where.leadId = lead;
  if (status) where.status = status;
  const gte = getQueryNumber(q.minValue, 'minValue');
  const lte = getQueryNumber(q.maxValue, 'maxValue');
  if (gte !== undefined || lte !== undefined) where.value = { gte, lte };
  for (const [prefix, key] of [['created','createdAt'], ['closed','closedAt'], ['expectedClose','expectedCloseDate']] as const) {
    const from = getQueryDate(q[prefix+'From'], prefix+'From');
    const to = getQueryEndDate(q[prefix+'To'], prefix+'To');
    if (from || to) where[key] = { gte: from, lte: to };
  }
  const search = getQueryString(q.search);
  if (search) {
    const match = { contains: search, mode: 'insensitive' } as const;
    where.OR = [{ title: match }, { lead: { fullName: match } }, { lead: { companyName: match } }];
  }
  const filters: Prisma.DealWhereInput[] = [];
  const outcome = getQueryString(q.outcome);
  if (outcome === 'open') filters.push(open);
  else if (outcome === 'won') filters.push({ isWon: true });
  else if (outcome === 'lost') filters.push({ isLost: true });
  else if (outcome) throw new AppError(400, 'Invalid outcome');
  const attention = getQueryString(q.attention);
  if (attention) filters.push(attentionWhere(companyId, attention, now));
  const reached = getQueryString(q.reachedStage);
  if (reached) {
    const target = await prisma.pipelineStage.findFirst({
      where: { id: reached, pipelineId, isLost: false, pipeline: { companyId } },
      include: { pipeline: { select: { stages: { where: { isLost: false }, orderBy: { order: 'asc' } } } } },
    });
    if (!target) throw new AppError(400, 'Invalid reachedStage');
    where.pipelineId = target.pipelineId;
    const stages = target.pipeline.stages;
    if (target.id !== stages[0]?.id) {
      const ids = stages.filter(s => s.order >= target.order).map(s => s.id);
      filters.push({ OR: [{ isWon: true }, { pipelineStageId: { in: ids } },
        { stageHistory: { some: { companyId, pipelineId: target.pipelineId, isLost: false, stageId: { in: ids } } } }] });
    }
  }
  if (filters.length) where.AND = filters;
  return dealScope(req, where);
}
