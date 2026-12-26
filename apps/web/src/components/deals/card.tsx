import { memo, type KeyboardEvent, type SyntheticEvent } from 'react';
import { useDraggable } from '@dnd-kit/core';
import { AlertCircle, Check, MoreHorizontal, PauseCircle, Pencil, Trash2 } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { initials } from '@/lib/deal-board';
import { cn, formatCurrency } from '@/lib/utils';
import type { BoardDeal, BoardStage } from '@/types/crm-views';
import { daysLabel, formatDay } from './format';

export interface CardActions {
  onOpen: (deal: BoardDeal) => void;
  onMove: (deal: BoardDeal, stage: BoardStage) => void;
  onEdit: (deal: BoardDeal) => void;
  onDelete: (deal: BoardDeal) => void;
}

export function DealTags({ deal }: { deal: BoardDeal }) {
  if (!deal.isOverdue && !deal.isStalled) return null;
  return (
    <div className="flex flex-wrap gap-1">
      {deal.isOverdue && (
        <span className="inline-flex items-center gap-1 rounded-full bg-error/10 px-2 py-0.5 text-xs font-semibold text-error">
          <AlertCircle className="h-3 w-3" aria-hidden />
          Overdue
        </span>
      )}
      {deal.isStalled && (
        <span className="inline-flex items-center gap-1 rounded-full bg-tertiary/10 px-2 py-0.5 text-xs font-semibold text-tertiary">
          <PauseCircle className="h-3 w-3" aria-hidden />
          Stalled
        </span>
      )}
    </div>
  );
}

export const CardBody = memo(function CardBody({ deal, hasMenu }: { deal: BoardDeal; hasMenu?: boolean }) {
  return (
    <div className="space-y-1.5">
      <h4 className={cn('line-clamp-2 break-words text-sm font-semibold text-primary', hasMenu && 'pr-8')}>
        {deal.title}
      </h4>
      <p className="truncate text-xs text-on-surface-variant">
        {[deal.lead.fullName, deal.lead.companyName].filter(Boolean).join(' · ')}
      </p>
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-bold text-on-surface">{formatCurrency(deal.value)}</span>
        <span
          role="img"
          aria-label={`Owner: ${deal.owner.name}`}
          title={deal.owner.name}
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[10px] font-bold text-primary"
        >
          {initials(deal.owner.name)}
        </span>
      </div>
      <p className="text-xs text-on-surface-variant">
        {deal.daysInStage <= 0 ? 'Entered stage today' : `${daysLabel(deal.daysInStage)} in stage`}
        {deal.expectedCloseDate && ` · Close ${formatDay(deal.expectedCloseDate)}`}
      </p>
      <DealTags deal={deal} />
    </div>
  );
});

/** Keeps the menu's events, portal included, away from the card's drag and click handlers. */
const stop = (event: SyntheticEvent) => event.stopPropagation();

const CardMenu = memo(function CardMenu({
  deal,
  stages,
  onMove,
  onEdit,
  onDelete,
}: { deal: BoardDeal; stages: BoardStage[] } & Omit<CardActions, 'onOpen'>) {
  return (
    <div
      className="absolute right-1.5 top-1.5 cursor-default"
      onClick={stop}
      onMouseDown={stop}
      onTouchStart={stop}
      onKeyDown={stop}
    >
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger
          aria-label={`Actions for ${deal.title}`}
          className="rounded p-1.5 text-on-surface-variant hover:bg-surface-container focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <MoreHorizontal className="h-4 w-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuLabel>Move to</DropdownMenuLabel>
          {stages.map((stage) => (
            <DropdownMenuItem
              key={stage.id}
              disabled={stage.id === deal.pipelineStageId}
              onSelect={() => onMove(deal, stage)}
            >
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: stage.color }} aria-hidden />
              <span className="flex-1">{stage.name}</span>
              {stage.id === deal.pipelineStageId && <Check className="h-4 w-4" aria-label="current stage" />}
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => onEdit(deal)}>
            <Pencil className="h-4 w-4" aria-hidden />
            Edit
          </DropdownMenuItem>
          <DropdownMenuItem className="text-error" onSelect={() => onDelete(deal)}>
            <Trash2 className="h-4 w-4" aria-hidden />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
});

export const DealCard = memo(function DealCard({
  deal,
  stages,
  onOpen,
  onMove,
  onEdit,
  onDelete,
}: { deal: BoardDeal; stages: BoardStage[] } & CardActions) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: deal.id,
    attributes: { role: 'group', roleDescription: 'draggable card' },
  });

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === 'Enter' && !isDragging) {
      event.preventDefault();
      onOpen(deal);
      return;
    }
    listeners?.onKeyDown?.(event);
  };

  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      data-deal-id={deal.id}
      aria-label={`${deal.title}, ${deal.lead.fullName}, ${formatCurrency(deal.value)}`}
      onKeyDown={handleKeyDown}
      onClick={() => onOpen(deal)}
      className={cn(
        'relative cursor-pointer touch-manipulation select-none rounded-lg bg-surface-container-lowest p-3 [-webkit-touch-callout:none] hover:bg-surface focus:outline-none focus-visible:ring-2 focus-visible:ring-primary',
        isDragging && 'opacity-40'
      )}
    >
      <CardBody deal={deal} hasMenu />
      <CardMenu deal={deal} stages={stages} onMove={onMove} onEdit={onEdit} onDelete={onDelete} />
    </div>
  );
});
