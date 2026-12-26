import { useEffect } from 'react';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import { create } from 'zustand';
import { cn } from '@/lib/utils';

export interface ToastOptions {
  message: string;
  tone?: 'success' | 'error';
  action?: { label: string; onClick: () => void };
}

type Toast = ToastOptions & { id: number };

let nextId = 0;
const useToasts = create<{ toasts: Toast[]; dismiss: (id: number) => void }>((set) => ({
  toasts: [],
  dismiss: (id) => set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) })),
}));

export function toast(options: ToastOptions) {
  useToasts.setState((state) => ({ toasts: [...state.toasts.slice(-2), { ...options, id: ++nextId }] }));
}

function ToastItem({ toast: item }: { toast: Toast }) {
  const dismiss = useToasts((state) => state.dismiss);
  const isError = item.tone === 'error';
  const Icon = isError ? AlertCircle : CheckCircle2;

  useEffect(() => {
    const timer = window.setTimeout(() => dismiss(item.id), isError || item.action ? 8000 : 4000);
    return () => window.clearTimeout(timer);
  }, [dismiss, isError, item]);

  return (
    <div className="pointer-events-auto flex w-full items-center gap-3 rounded-xl bg-on-surface px-4 py-3 text-sm text-surface shadow-editorial">
      <Icon className={cn('h-4 w-4 shrink-0', isError ? 'text-red-300' : 'text-secondary')} aria-hidden />
      <span className="min-w-0 flex-1 break-words">
        {isError && <span className="sr-only">Error: </span>}
        {item.message}
      </span>
      {item.action && (
        <button
          type="button"
          className="shrink-0 rounded px-2 py-1 font-semibold underline underline-offset-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-surface"
          onClick={() => {
            item.action?.onClick();
            dismiss(item.id);
          }}
        >
          {item.action.label}
        </button>
      )}
      <button
        type="button"
        aria-label="Dismiss"
        className="shrink-0 rounded p-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-surface"
        onClick={() => dismiss(item.id)}
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}

export function Toaster() {
  const toasts = useToasts((state) => state.toasts);

  return (
    <div
      data-toaster
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-4 bottom-24 z-[70] flex flex-col gap-2 sm:left-auto sm:right-28 sm:bottom-8 sm:w-96"
    >
      {toasts.map((item) => (
        <ToastItem key={item.id} toast={item} />
      ))}
    </div>
  );
}
