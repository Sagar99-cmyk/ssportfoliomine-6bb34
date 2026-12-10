import { useState } from "react";
import { Loader2, Mic, Square, Volume2 } from "lucide-react";
import { ButtonSandRing, SandRingPalette } from "./ButtonSandRing";

interface VoiceOrbProps {
  status: "idle" | "listening" | "processing" | "speaking";
  onToggleListen: () => void;
  language: "en" | "fr";
  paletteMode?: SandRingPalette;
}

export function VoiceOrb({
  status,
  onToggleListen,
  language,
  paletteMode = "sapphire",
}: VoiceOrbProps) {
  const [hovered, setHovered] = useState(false);
  const isListening = status === "listening";
  const isProcessing = status === "processing";
  const isSpeaking = status === "speaking";
  const isSapphire = paletteMode === "sapphire";

  const label = isListening
    ? language === "fr"
      ? "Arrêter l'écoute"
      : "Stop listening"
    : isSpeaking
      ? language === "fr"
        ? "Couper la voix"
        : "Stop speaking"
      : language === "fr"
        ? "Parler à Jarvis"
        : "Speak to Jarvis";

  return (
    <button
      type="button"
      onClick={onToggleListen}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      aria-label={label}
      title={label}
      className={`glass-sheen relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border transition-all duration-150 ease-out active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[#070A10] ${
        isSapphire
          ? "focus-visible:ring-sky-300/80"
          : "focus-visible:ring-amber-300/75"
      } ${
        isListening
          ? "border-rose-400/65 bg-rose-500/20 text-rose-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_0_20px_-4px_rgba(244,63,94,0.45)] hover:bg-rose-500/30"
          : isSpeaking
            ? isSapphire
              ? "border-sky-300/70 bg-[radial-gradient(circle_at_30%_25%,rgba(56,189,248,0.45),rgba(37,99,235,0.68)_65%,rgba(12,25,58,0.92))] text-white shadow-[inset_0_1px_0_rgba(224,242,254,0.38),0_0_22px_-3px_rgba(56,189,248,0.55)]"
              : "border-amber-300/60 bg-amber-300/16 text-amber-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.24),0_0_22px_-4px_rgba(242,184,102,0.45)] hover:bg-amber-300/24"
            : isProcessing
              ? isSapphire
                ? "border-sky-300/50 bg-sky-500/20 text-sky-100"
                : "border-amber-300/40 bg-amber-300/10 text-amber-200"
              : isSapphire
                ? "border-sky-300/50 bg-[radial-gradient(circle_at_30%_25%,rgba(56,189,248,0.34),rgba(30,64,175,0.58)_62%,rgba(12,18,34,0.92))] text-sky-50 shadow-[inset_0_1px_0_rgba(224,242,254,0.28),0_0_18px_-5px_rgba(56,189,248,0.36)] hover:border-sky-200/80"
                : "border-white/[0.12] bg-gradient-to-b from-white/[0.09] to-white/[0.03] text-slate-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.1)] hover:border-amber-300/45 hover:text-amber-100"
      }`}
    >
      <ButtonSandRing
        hovered={hovered}
        active={isListening || isSpeaking || isProcessing}
        palette={paletteMode}
        particleCount={42}
        className="rounded-xl"
      />
      <span className="relative z-10 flex items-center justify-center">
        {isListening ? (
          <Square className="h-4 w-4 fill-current" />
        ) : isSpeaking ? (
          <Volume2 className="h-4.5 w-4.5" />
        ) : isProcessing ? (
          <Loader2 className="h-4.5 w-4.5 animate-spin" />
        ) : (
          <Mic className="h-4.5 w-4.5" />
        )}
      </span>
    </button>
  );
}
