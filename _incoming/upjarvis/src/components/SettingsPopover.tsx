import { useEffect, useRef } from "react";
import { SlidersHorizontal, X } from "lucide-react";
import { OrbPaletteMode, OrbQualityLevel } from "./GoldenSandCircle3D";
import { LanguageMode, VoiceMode, VoicePersona } from "../types/jarvis";
import { GlassButton } from "./ui/GlassButton";

interface SettingsPopoverProps {
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  language: "en" | "fr";
  languageMode: LanguageMode;
  onChangeLanguageMode: (mode: LanguageMode) => void;
  voiceMode: VoiceMode;
  onChangeVoiceMode: (mode: VoiceMode) => void;
  voicePersona: VoicePersona;
  onChangeVoicePersona: (persona: VoicePersona) => void;
  orbQuality: OrbQualityLevel;
  onChangeOrbQuality: (quality: OrbQualityLevel) => void;
  paletteMode: OrbPaletteMode;
  onChangePaletteMode: (mode: OrbPaletteMode) => void;
}

export function SettingsPopover({
  open,
  onToggle,
  onClose,
  language,
  languageMode,
  onChangeLanguageMode,
  voiceMode,
  onChangeVoiceMode,
  voicePersona,
  onChangeVoicePersona,
  orbQuality,
  onChangeOrbQuality,
  paletteMode,
  onChangePaletteMode,
}: SettingsPopoverProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const isFr = language === "fr";

  useEffect(() => {
    if (!open) return;
    const handlePointer = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        onClose();
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("mousedown", handlePointer);
    window.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handlePointer);
      window.removeEventListener("keydown", handleKey);
    };
  }, [open, onClose]);

  return (
    <div ref={containerRef} className="relative inline-flex shrink-0">
      <GlassButton
        variant="icon"
        size="icon"
        className="h-8 w-8 rounded-lg"
        active={open}
        onClick={onToggle}
        aria-label={isFr ? "Paramètres de l'orbe et voix" : "Orb & voice settings"}
        aria-expanded={open}
        tooltip={isFr ? "Réglages" : "Settings"}
      >
        <SlidersHorizontal className="h-3.5 w-3.5" />
      </GlassButton>

      {open && (
        <div
          role="dialog"
          aria-label={isFr ? "Paramètres Jarvis" : "Jarvis Settings"}
          className="animate-modal-in glass-surface-elevated glass-overlay-blur absolute right-0 top-10 z-40 w-72 rounded-2xl p-4 space-y-4 text-left"
        >
          <div className="flex items-center justify-between border-b border-white/[0.08] pb-2.5">
            <span className="font-display text-xs font-semibold text-white">
              {isFr ? "Réglages audio & 3D" : "Orb & Voice Settings"}
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label={isFr ? "Fermer" : "Close"}
              className="rounded-md p-1 text-slate-400 hover:bg-white/[0.08] hover:text-white transition-colors"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="space-y-1.5">
            <p className="text-[11px] font-medium text-slate-400">
              {isFr ? "Palette visuelle de l'orbe" : "Orb & Button Palette"}
            </p>
            <div className="grid grid-cols-2 gap-1 rounded-xl border border-white/[0.09] bg-[#070A10]/85 p-1">
              {(
                [
                  { id: "sapphire", label: isFr ? "Bleu saphir" : "Sapphire Blue" },
                  { id: "champagne", label: isFr ? "Or champagne" : "Champagne Gold" },
                ] as const
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onChangePaletteMode(p.id)}
                  className={`rounded-lg py-1.5 text-[11px] font-medium transition-all whitespace-nowrap ${
                    paletteMode === p.id
                      ? p.id === "sapphire"
                        ? "border border-sky-300/45 bg-sky-500/20 text-sky-100"
                        : "border border-amber-200/35 bg-amber-300/14 text-amber-100"
                      : "border border-transparent text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <p className="text-[11px] font-medium text-slate-400">
              {isFr ? "Densité de particules 3D" : "3D Orb Particle Density"}
            </p>
            <div className="grid grid-cols-3 gap-1 rounded-xl border border-white/[0.09] bg-[#070A10]/85 p-1">
              {(
                [
                  { id: "low", label: isFr ? "Léger" : "Low" },
                  { id: "medium", label: isFr ? "Équilibré" : "Balanced" },
                  { id: "high", label: isFr ? "Dense" : "High" },
                ] as const
              ).map((q) => (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => onChangeOrbQuality(q.id)}
                  className={`rounded-lg py-1.5 text-[11px] font-medium transition-all whitespace-nowrap ${
                    orbQuality === q.id
                      ? "border border-amber-200/35 bg-amber-300/14 text-amber-100"
                      : "border border-transparent text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {q.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <p className="text-[11px] font-medium text-slate-400">
              {isFr ? "Langue" : "Language"}
            </p>
            <div className="grid grid-cols-3 gap-1 rounded-xl border border-white/[0.09] bg-[#070A10]/85 p-1">
              {(
                [
                  { id: "auto", label: "Auto" },
                  { id: "en", label: "EN" },
                  { id: "fr", label: "FR" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeLanguageMode(opt.id)}
                  className={`rounded-lg py-1.5 text-[11px] font-medium transition-all ${
                    languageMode === opt.id
                      ? "border border-amber-200/35 bg-amber-300/14 text-amber-100"
                      : "border border-transparent text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <p className="text-[11px] font-medium text-slate-400">
              {isFr ? "Synthèse vocale" : "Voice Output"}
            </p>
            <div className="grid grid-cols-3 gap-1 rounded-xl border border-white/[0.09] bg-[#070A10]/85 p-1">
              {(
                [
                  { id: "gemini", label: "Gemini" },
                  { id: "browser", label: isFr ? "Local" : "Browser" },
                  { id: "muted", label: isFr ? "Muet" : "Muted" },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onChangeVoiceMode(m.id)}
                  className={`rounded-lg py-1.5 text-[11px] font-medium transition-all ${
                    voiceMode === m.id
                      ? "border border-amber-200/35 bg-amber-300/14 text-amber-100"
                      : "border border-transparent text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="popover-voice-persona"
              className="block text-[11px] font-medium text-slate-400"
            >
              {isFr ? "Timbre de voix" : "Voice Persona"}
            </label>
            <select
              id="popover-voice-persona"
              value={voicePersona}
              onChange={(e) => onChangeVoicePersona(e.target.value as VoicePersona)}
              className="glass-input w-full rounded-xl px-3 py-2 text-xs text-slate-200"
            >
              <option value="Charon">Charon · Composed Baritone</option>
              <option value="Fenrir">Fenrir · Deep Studio</option>
              <option value="Kore">Kore · Crisp Neutral</option>
              <option value="Zephyr">Zephyr · Warm Conversational</option>
              <option value="Puck">Puck · Bright & Energetic</option>
            </select>
          </div>
        </div>
      )}
    </div>
  );
}
