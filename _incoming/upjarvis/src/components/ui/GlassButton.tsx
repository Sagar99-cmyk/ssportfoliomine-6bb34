import { ButtonHTMLAttributes, ReactNode } from "react";
import { Loader2 } from "lucide-react";

export type GlassButtonVariant =
  | "primary"
  | "secondary"
  | "icon"
  | "destructive"
  | "ghost";

export type GlassButtonSize = "sm" | "md" | "lg" | "icon";

export interface GlassButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: GlassButtonVariant;
  size?: GlassButtonSize;
  loading?: boolean;
  active?: boolean;
  tooltip?: string;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<GlassButtonVariant, string> = {
  primary:
    "glass-sheen border border-amber-200/45 bg-gradient-to-b from-amber-200/95 via-amber-300/90 to-amber-400/90 text-slate-950 font-semibold shadow-[inset_0_1px_0_rgba(255,255,255,0.55),0_8px_22px_-8px_rgba(242,184,102,0.45)] hover:from-amber-100 hover:via-amber-200 hover:to-amber-300 hover:border-amber-100/70 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.65),0_10px_28px_-8px_rgba(242,184,102,0.58)]",
  secondary:
    "glass-sheen border border-white/[0.11] bg-gradient-to-b from-white/[0.08] to-white/[0.03] text-slate-100 font-medium shadow-[inset_0_1px_0_rgba(255,255,255,0.1)] hover:border-amber-200/35 hover:from-white/[0.12] hover:to-white/[0.05] hover:text-white",
  icon:
    "glass-sheen border border-white/[0.1] bg-gradient-to-b from-white/[0.07] to-white/[0.02] text-slate-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] hover:border-amber-200/40 hover:text-amber-100 hover:from-white/[0.12] hover:to-white/[0.05]",
  destructive:
    "glass-sheen border border-rose-400/40 bg-gradient-to-b from-rose-500/85 to-rose-600/90 text-white font-semibold shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_8px_22px_-8px_rgba(244,63,94,0.42)] hover:from-rose-400/95 hover:to-rose-500/95 hover:border-rose-300/60",
  ghost:
    "border border-transparent bg-transparent text-slate-300 font-medium hover:border-white/[0.09] hover:bg-white/[0.05] hover:text-white",
};

const SIZE_CLASSES: Record<GlassButtonSize, string> = {
  sm: "h-8 px-3 text-xs rounded-lg gap-1.5",
  md: "h-10 px-4 text-xs rounded-xl gap-2",
  lg: "h-11 px-5 text-sm rounded-xl gap-2",
  icon: "h-9 w-9 p-0 rounded-xl justify-center",
};

export function GlassButton({
  variant = "secondary",
  size = variant === "icon" ? "icon" : "md",
  loading = false,
  active = false,
  tooltip,
  disabled,
  className = "",
  type = "button",
  children,
  ...rest
}: GlassButtonProps) {
  const isDisabled = Boolean(disabled || loading);

  const activeRing = active
    ? variant === "secondary" || variant === "ghost" || variant === "icon"
      ? "border-amber-300/45 bg-amber-300/12 text-amber-100 shadow-[inset_0_1px_0_rgba(248,223,182,0.22)]"
      : ""
    : "";

  const btn = (
    <button
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      title={tooltip}
      className={`group relative inline-flex items-center justify-center whitespace-nowrap shrink-0 select-none transition-all duration-150 ease-out active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/75 focus-visible:ring-offset-2 focus-visible:ring-offset-[#070A10] ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${activeRing} ${className}`}
      {...rest}
    >
      {loading && <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />}
      {children}
    </button>
  );

  if (!tooltip) {
    return btn;
  }

  return (
    <span className="group/tip relative inline-flex shrink-0">
      {btn}
      <span
        role="tooltip"
        className="pointer-events-none absolute -top-9 left-1/2 z-40 -translate-x-1/2 translate-y-1 rounded-lg border border-white/[0.12] bg-[#0D1320]/95 px-2.5 py-1 text-[11px] font-medium text-slate-100 opacity-0 shadow-lg transition-all duration-150 whitespace-nowrap group-hover/tip:translate-y-0 group-hover/tip:opacity-100 group-focus-within/tip:translate-y-0 group-focus-within/tip:opacity-100"
      >
        {tooltip}
      </span>
    </span>
  );
}
