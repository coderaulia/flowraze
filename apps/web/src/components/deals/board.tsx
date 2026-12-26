import { useMemo, useState, type ReactNode } from 'react';
import {
  closestCorners,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  pointerWithin,
  TouchSensor,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type KeyboardCoordinateGetter,
} from '@dnd-kit/core';
import { Trophy, XCircle } from 'lucide-react';
import { groupByStage } from '@/lib/deal-board';
import { cn, formatCurrency } from '@/lib/utils';
import type { BoardDeal, BoardStage } from '@/types/crm-views';
import { CardBody, DealCard, type CardActions } from './card';

const collision: CollisionDetection = (args) =>
  args.pointerCoordinates ? pointerWithin(args) : closestCorners(args);

/** Left and right jump a whole column; up and down do nothing to the target. */
const columnKeys: KeyboardCoordinateGetter = (event, { currentCoordinates, context }) => {
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.code)) return undefined;
  event.preventDefault();
  const { over, droppableRects, droppableContainers, collisionRect } = context;
  if (!collisionRect || (event.code !== 'ArrowLeft' && event.code !== 'ArrowRight')) return currentCoordinates;

  const columns = droppableContainers
    .getEnabled()
    .flatMap((container) => {
      const rect = droppableRects.get(container.id);
      return rect ? [{ id: container.id, rect }] : [];
    })
    .sort((a, b) => a.rect.left - b.rect.left);
  const centre = collisionRect.left + collisionRect.width / 2;
  const current = over
    ? columns.findIndex((column) => column.id === over.id)
    : columns.findIndex((column) => centre >= column.rect.left && centre <= column.rect.right);
  const target = columns[current + (event.code === 'ArrowRight' ? 1 : -1)];
  if (!target) return currentCoordinates;

  return {
    x: currentCoordinates.x + (target.rect.left + target.rect.width / 2 - centre),
    y: currentCoordinates.y + (target.rect.top + 56 - collisionRect.top),
  };
};

function Column({
  stage,
  count,
  value,
  children,
  footer,
}: {
  stage: BoardStage;
  count: number;
  value: number;
  children: ReactNode;
  footer: ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: stage.id });

  return (
    <section
      ref={setNodeRef}
      aria-label={`${stage.name}, ${count}, ${formatCurrency(value)}`}
      data-stage-id={stage.id}
      className={cn(
        'flex w-[82vw] max-w-xs shrink-0 snap-start flex-col rounded-xl bg-surface-container-low p-3 sm:w-72',
        isOver && 'bg-primary/10 ring-2 ring-inset ring-primary'
      )}
    >
      <header className="mb-3 space-y-1">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: stage.color }} aria-hidden />
          <h3 className="min-w-0 flex-1 truncate text-sm font-semibold text-primary">{stage.name}</h3>
          {stage.isWon && <Trophy className="h-3.5 w-3.5 text-on-surface-variant" aria-label="Won stage" />}
          {stage.isLost && <XCircle className="h-3.5 w-3.5 text-on-surface-variant" aria-label="Lost stage" />}
          <span className="rounded-full bg-surface-container-highest px-2 py-0.5 text-xs font-semibold text-primary" data-testid="count">
            {count}
          </span>
        </div>
        <p className="text-xs font-semibold text-on-surface-variant" data-testid="total">{formatCurrency(value)}</p>
      </header>
      <div className="max-h-[65dvh] min-h-[8rem] flex-1 space-y-2 overflow-y-auto p-0.5">{children}</div>
      <div className="mt-2">{footer}</div>
    </section>
  );
}

export function Board({
  deals,
  stages,
  isBusy,
  renderFooter,
  ...actions
}: {
  deals: BoardDeal[];
  stages: BoardStage[];
  isBusy: boolean;
  renderFooter: (stage: BoardStage) => ReactNode;
} & CardActions) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // A press delay leaves swipes free to scroll the board.
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: columnKeys,
      keyboardCodes: { start: ['Space'], cancel: ['Escape'], end: ['Space', 'Enter'] },
    })
  );
  const columns = useMemo(() => groupByStage(deals, stages), [deals, stages]);
  const activeDeal = deals.find((deal) => deal.id === activeId);

  const dealName = (id: string | number) => deals.find((deal) => deal.id === id)?.title ?? 'card';
  const stageName = (id: string | number) => stages.find((stage) => stage.id === id)?.name ?? 'no stage';

  const handleDragEnd = ({ active, over, activatorEvent }: DragEndEvent) => {
    setActiveId(null);
    const deal = deals.find((d) => d.id === active.id);
    const stage = stages.find((s) => s.id === over?.id);
    if (!deal || !stage || deal.pipelineStageId === stage.id) return;
    actions.onMove(deal, stage);
    // The card remounts in its new column, so give keyboard users their place back.
    if (activatorEvent instanceof KeyboardEvent && !stage.isWon && !stage.isLost) {
      window.setTimeout(() => document.querySelector<HTMLElement>(`[data-deal-id="${deal.id}"]`)?.focus(), 50);
    }
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collision}
      onDragStart={({ active }) => setActiveId(String(active.id))}
      onDragEnd={handleDragEnd}
      onDragCancel={() => setActiveId(null)}
      accessibility={{
        screenReaderInstructions: {
          draggable:
            'Press Enter to open. Press Space to pick up, use the left and right arrows to choose a stage, then press Space to drop or Escape to cancel.',
        },
        announcements: {
          onDragStart: ({ active }) => `Picked up ${dealName(active.id)}.`,
          onDragOver: ({ active, over }) =>
            over ? `${dealName(active.id)} is over ${stageName(over.id)}.` : `${dealName(active.id)} is not over a stage.`,
          onDragEnd: ({ active, over }) =>
            over ? `Dropped ${dealName(active.id)} in ${stageName(over.id)}.` : `Dropped ${dealName(active.id)}.`,
          onDragCancel: ({ active }) => `Move cancelled. ${dealName(active.id)} stayed in place.`,
        },
      }}
    >
      <div
        aria-busy={isBusy}
        data-testid="board"
        className={cn(
          'relative flex min-w-0 items-stretch gap-4 overflow-x-auto pb-4 transition-opacity',
          // Snapping fights the autoscroll while dragging.
          !activeId && 'snap-x snap-mandatory',
          isBusy && 'opacity-60'
        )}
      >
        {stages.length === 0 && (
          <p className="w-full rounded-xl bg-surface-container-low p-6 text-center text-sm text-on-surface-variant">
            This pipeline has no stages yet.
          </p>
        )}
        {columns.map((column) => (
          <Column
            key={column.stage.id}
            stage={column.stage}
            count={column.deals.length}
            value={column.value}
            footer={renderFooter(column.stage)}
          >
            {column.deals.map((deal) => (
              <DealCard key={deal.id} deal={deal} stages={stages} {...actions} />
            ))}
            {column.deals.length === 0 && (
              <p className="flex h-24 items-center justify-center rounded-lg bg-surface-container text-sm text-on-surface-variant">
                Nothing here yet
              </p>
            )}
          </Column>
        ))}
      </div>
      <DragOverlay>
        {activeDeal && (
          <div className="cursor-grabbing rounded-lg bg-surface-container-lowest p-3 shadow-editorial ring-2 ring-primary">
            <CardBody deal={activeDeal} />
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
}
