import { ReactNode, useEffect } from "react";
import { X } from "lucide-react";

interface GlassModalProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  maxWidthClass?: string;
}

export function GlassModal({
  open,
  title,
  onClose,
  children,
  maxWidthClass = "max-w-md",
}: GlassModalProps) {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/72 glass-overlay-blur p-4"
    >
      <div
        className={`animate-modal-in w-full ${maxWidthClass} glass-surface-elevated rounded-2xl p-6 space-y-4`}
      >
        <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
          <h3 className="font-display text-base font-semibold text-white">
            {title}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded-lg border border-white/[0.08] bg-white/[0.04] p-1.5 text-slate-400 hover:border-white/[0.16] hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/70"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
