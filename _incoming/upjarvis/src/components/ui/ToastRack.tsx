import { AlertTriangle, CheckCircle2, Info, X } from "lucide-react";

export type ToastTone = "success" | "info" | "error";

export interface ToastItem {
  id: string;
  message: string;
  tone: ToastTone;
}

interface ToastRackProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

export function ToastRack({ toasts, onDismiss }: ToastRackProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed bottom-24 right-4 sm:right-6 z-50 flex flex-col gap-2 max-w-xs w-full"
    >
      {toasts.map((toast) => {
        const icon =
          toast.tone === "error" ? (
            <AlertTriangle className="h-4 w-4 text-rose-300 shrink-0" />
          ) : toast.tone === "success" ? (
            <CheckCircle2 className="h-4 w-4 text-amber-300 shrink-0" />
          ) : (
            <Info className="h-4 w-4 text-slate-300 shrink-0" />
          );

        const borderClass =
          toast.tone === "error"
            ? "border-rose-400/35"
            : toast.tone === "success"
              ? "border-amber-300/35"
              : "border-white/[0.14]";

        return (
          <div
            key={toast.id}
            className={`pointer-events-auto animate-modal-in glass-surface-elevated glass-overlay-blur flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-xs text-slate-100 ${borderClass}`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              {icon}
              <span className="truncate">{toast.message}</span>
            </div>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Dismiss notification"
              className="rounded-md p-1 text-slate-400 hover:bg-white/[0.08] hover:text-white transition-colors shrink-0"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
