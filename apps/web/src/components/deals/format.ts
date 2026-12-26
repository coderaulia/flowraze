/** Close dates are calendar days stored at UTC midnight. */
export function formatDay(value: string): string {
  return new Date(value).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function daysLabel(days: number): string {
  if (days <= 0) return 'Today';
  return `${days} day${days === 1 ? '' : 's'}`;
}

/** The app-wide `.glass` class on select menus is dark, so lighten ours. */
export const SELECT_MENU = '!bg-surface-container-lowest shadow-editorial';
export const DIALOG = 'max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto text-on-surface';
