import { DAY } from './board.js';
import type { Deal, DealStageHistory, PipelineStage } from '@prisma/client';

type CohortDeal = Pick<Deal, 'value' | 'isWon' | 'isLost' | 'pipelineStageId'> & {
  stageHistory: Pick<DealStageHistory, 'stageId' | 'isLost' | 'estimated' | 'enteredAt' | 'leftAt'>[];
};

export function createFunnel(stages: Pick<PipelineStage, 'id' | 'name' | 'color' | 'isWon'>[]) {
  const indices = new Map(stages.map((s, i) => [s.id, i]));
  const rows = stages.map(s => ({
    stageId: s.id, stage: s.name, color: s.color, isWon: s.isWon,
    reached: 0, reachedValue: 0, current: 0, currentValue: 0, lostHere: 0, days: 0, stays: 0,
  }));
  let totalDeals = 0, won = 0, lost = 0, hasEstimates = false;

  function add(deal: CohortDeal) {
    totalDeals++;
    if (deal.isWon) won++;
    if (deal.isLost) lost++;
    const current = indices.get(deal.pipelineStageId);
    if (current !== undefined) {
      rows[current]!.current++;
      rows[current]!.currentValue += deal.value;
    }
    let furthest = deal.isWon ? rows.length - 1 : current ?? 0;
    for (const stay of deal.stageHistory) {
      if (stay.estimated) hasEstimates = true;
      const index = stay.stageId && !stay.isLost ? indices.get(stay.stageId) : undefined;
      if (index === undefined) continue;
      furthest = Math.max(furthest, index);
      if (stay.leftAt && !stay.estimated) {
        rows[index]!.days += (+stay.leftAt - +stay.enteredAt) / DAY;
        rows[index]!.stays++;
      }
    }
    for (const row of rows.slice(0, furthest + 1)) {
      row.reached++;
      row.reachedValue += deal.value;
    }
    if (deal.isLost && rows[furthest]) rows[furthest]!.lostHere++;
  }

  function result() {
    let lowest = 1;
    let biggestDropStageId: string | null = null;
    const funnel = rows.map(({ days, stays, ...row }, i) => {
      const previous = rows[i - 1]?.reached;
      const conversionFromPrev = previous ? row.reached / previous : null;
      if (conversionFromPrev !== null && conversionFromPrev < lowest) {
        lowest = conversionFromPrev;
        biggestDropStageId = row.stageId;
      }
      return { ...row, conversionFromPrev, avgDays: stays ? days / stays : null };
    });
    return { funnel, totalDeals, won, lost, overallConversion: totalDeals ? won / totalDeals : 0,
      biggestDropStageId, hasEstimates };
  }
  return { add, result };
}
