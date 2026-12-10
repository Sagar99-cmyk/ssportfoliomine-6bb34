import { MutableRefObject, useState } from "react";
import {
  Activity,
  History,
  MessageSquare,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  RotateCcw,
} from "lucide-react";
import { LiveCallState, LiveSpeakerState } from "../hooks/useLiveCall";
import { ButtonSandRing } from "./ButtonSandRing";
import {
  GoldenSandCircle3D,
  OrbPaletteMode,
  OrbQualityLevel,
  OrbVisualState,
} from "./GoldenSandCircle3D";
import { SettingsPopover } from "./SettingsPopover";
import { LanguageMode, VoiceMode, VoicePersona } from "../types/jarvis";
import { GlassButton } from "./ui/GlassButton";

interface LiveCallStageProps {
  callState: LiveCallState;
  speakerState: LiveSpeakerState;
  orbState?: OrbVisualState;
  quality?: OrbQualityLevel;
  paletteMode?: OrbPaletteMode;
  isMuted: boolean;
  elapsedSeconds: number;
  liveUserTranscript: string;
  liveJarvisTranscript: string;
  callError: string | null;
  language: "en" | "fr";
  languageMode: LanguageMode;
  onChangeLanguageMode: (mode: LanguageMode) => void;
  voiceMode: VoiceMode;
  onChangeVoiceMode: (mode: VoiceMode) => void;
  voicePersona: VoicePersona;
  onChangeVoicePersona: (persona: VoicePersona) => void;
  onChangeOrbQuality: (quality: OrbQualityLevel) => void;
  onChangePaletteMode: (mode: OrbPaletteMode) => void;
  historyCount: number;
  inputLevelRef: MutableRefObject<number>;
  outputLevelRef: MutableRefObject<number>;
  onStartCall: () => void;
  onToggleMute: () => void;
  onEndCall: () => void;
  onClearSession: () => void;
  onOpenHistory: () => void;
  onOpenEfficiency: () => void;
  onSwitchToChat: () => void;
}

function formatCallDuration(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function LiveCallStage({
  callState,
  speakerState,
  orbState = "idle",
  quality = "medium",
  paletteMode = "sapphire",
  isMuted,
  elapsedSeconds,
  liveUserTranscript,
  liveJarvisTranscript,
  callError,
  language,
  languageMode,
  onChangeLanguageMode,
  voiceMode,
  onChangeVoiceMode,
  voicePersona,
  onChangeVoicePersona,
  onChangeOrbQuality,
  onChangePaletteMode,
  historyCount,
  inputLevelRef,
  outputLevelRef,
  onStartCall,
  onToggleMute,
  onEndCall,
  onClearSession,
  onOpenHistory,
  onOpenEfficiency,
  onSwitchToChat,
}: LiveCallStageProps) {
  const [scatterTrigger, setScatterTrigger] = useState(0);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [startHovered, setStartHovered] = useState(false);
  const isFr = language === "fr";
  const isIdle = callState === "idle";
  const isConnecting = callState === "connecting";
  const isActive = callState === "active";
  const isSapphire = paletteMode === "sapphire";

  const statusText = isIdle
    ? orbState === "thinking"
      ? isFr
        ? "Traitement en cours"
        : "Thinking"
      : orbState === "speaking"
        ? isFr
          ? "Jarvis parle"
          : "Jarvis Speaking"
        : orbState === "listening"
          ? isFr
            ? "À l'écoute"
            : "Listening"
          : isFr
            ? "Prêt · Bilingue FR / EN"
            : "Standby · Bilingual EN / FR"
    : isConnecting
      ? isFr
        ? "Connexion en cours"
        : "Connecting"
      : callState === "error"
        ? isFr
          ? "Appel interrompu"
          : "Call Interrupted"
        : isMuted
          ? isFr
            ? "Microphone coupé"
            : "Microphone Muted"
          : speakerState === "speaking"
            ? isFr
              ? "Jarvis parle"
              : "Jarvis Speaking"
            : isFr
              ? "À l'écoute"
              : "Listening";

  const ambientGlowStyle =
    orbState === "error"
      ? "radial-gradient(circle at 50% 50%, rgba(244,63,94,0.12), transparent 64%)"
      : isSapphire
        ? orbState === "speaking"
          ? "radial-gradient(circle at 50% 50%, rgba(56,189,248,0.18), rgba(37,99,235,0.08) 46%, transparent 72%)"
          : orbState === "thinking"
            ? "radial-gradient(circle at 50% 50%, rgba(59,130,246,0.16), transparent 66%)"
            : orbState === "listening"
              ? "radial-gradient(circle at 50% 50%, rgba(125,211,252,0.15), rgba(37,99,235,0.07) 44%, transparent 68%)"
              : "radial-gradient(circle at 50% 50%, rgba(56,189,248,0.12), rgba(29,78,216,0.05) 45%, transparent 68%)"
        : orbState === "speaking"
          ? "radial-gradient(circle at 50% 50%, rgba(248,223,182,0.14), rgba(242,184,102,0.05) 45%, transparent 70%)"
          : orbState === "thinking"
            ? "radial-gradient(circle at 50% 50%, rgba(242,184,102,0.13), transparent 65%)"
            : orbState === "listening"
              ? "radial-gradient(circle at 50% 50%, rgba(203,213,225,0.11), rgba(242,184,102,0.05) 44%, transparent 68%)"
              : "radial-gradient(circle at 50% 50%, rgba(242,184,102,0.07), transparent 65%)";

  const centerOrbShellClass = isSapphire
    ? "border-sky-300/60 bg-[radial-gradient(circle_at_32%_24%,rgba(56,189,248,0.38)_0%,rgba(37,99,235,0.62)_46%,rgba(12,25,58,0.92)_100%)] shadow-[inset_0_1px_1px_rgba(224,242,254,0.42),inset_0_-10px_22px_rgba(15,23,42,0.55),0_0_40px_-6px_rgba(56,189,248,0.48),0_16px_36px_-10px_rgba(0,0,0,0.75)]"
    : "border-amber-200/40 bg-[radial-gradient(circle_at_32%_24%,rgba(248,223,182,0.18)_0%,rgba(19,25,38,0.86)_48%,rgba(7,10,16,0.94)_100%)] shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_14px_34px_-10px_rgba(0,0,0,0.72)]";

  const handleStartWithPulse = () => {
    setScatterTrigger((c) => c + 1);
    onStartCall();
  };

  const handleEndWithPulse = () => {
    setScatterTrigger((c) => c + 1);
    onEndCall();
  };

  return (
    <section className="glass-surface relative overflow-hidden rounded-2xl">
      {/* Subtle Synchronized Glass Rim Reflection (zero backdrop-blur over WebGL) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-opacity duration-500"
        style={{ background: ambientGlowStyle }}
      />

      {/* Top Metadata Strip */}
      <div className="relative z-10 flex items-center justify-between gap-4 border-b border-white/[0.07] px-5 py-3">
        <div className="flex items-center gap-2.5 text-xs min-w-0">
          <span
            className={`font-medium whitespace-nowrap ${
              isSapphire ? "text-sky-100" : "text-amber-100"
            }`}
          >
            {isIdle
              ? isFr
                ? "Orbe vocal Jarvis"
                : "Jarvis Voice Stage"
              : isFr
                ? "Appel vocal en direct"
                : "Live Voice Call"}
          </span>
          <span aria-hidden="true" className="text-slate-600">
            ·
          </span>
          <span className="text-slate-400 truncate">{statusText}</span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isActive || isConnecting ? (
            <span
              className={`font-mono text-xs tabular-nums px-1 ${
                isSapphire ? "text-sky-200/95" : "text-amber-200/90"
              }`}
            >
              {formatCallDuration(elapsedSeconds)}
            </span>
          ) : (
            <>
              <GlassButton
                variant="ghost"
                size="sm"
                onClick={onSwitchToChat}
                tooltip={isFr ? "Aller à la discussion simple" : "Switch to Simple Chat"}
              >
                <MessageSquare className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">
                  {isFr ? "Chat" : "Simple Chat"}
                </span>
              </GlassButton>
              <GlassButton
                variant="ghost"
                size="sm"
                onClick={onOpenEfficiency}
                tooltip={isFr ? "Moniteur d'efficacité" : "Efficiency telemetry"}
              >
                <Activity className="h-3.5 w-3.5 text-sky-300" />
              </GlassButton>
              <GlassButton
                variant="secondary"
                size="sm"
                onClick={onOpenHistory}
                tooltip={isFr ? "Ouvrir l'historique complet" : "Open full history"}
              >
                <History
                  className={`h-3.5 w-3.5 ${
                    isSapphire ? "text-sky-300" : "text-amber-200"
                  }`}
                />
                <span>
                  {isFr ? "Historique" : "History"} ·{" "}
                  <span className="font-mono tabular-nums">{historyCount}</span>
                </span>
              </GlassButton>
              <GlassButton
                variant="ghost"
                size="sm"
                onClick={onClearSession}
                tooltip={isFr ? "Réinitialiser la conversation" : "Reset session"}
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </GlassButton>
              <SettingsPopover
                open={settingsOpen}
                onToggle={() => setSettingsOpen((v) => !v)}
                onClose={() => setSettingsOpen(false)}
                language={language}
                languageMode={languageMode}
                onChangeLanguageMode={onChangeLanguageMode}
                voiceMode={voiceMode}
                onChangeVoiceMode={onChangeVoiceMode}
                voicePersona={voicePersona}
                onChangeVoicePersona={onChangeVoicePersona}
                orbQuality={quality}
                onChangeOrbQuality={onChangeOrbQuality}
                paletteMode={paletteMode}
                onChangePaletteMode={onChangePaletteMode}
              />
            </>
          )}
        </div>
      </div>

      {/* 3D Transparent Glass Sand Particle Orb Viewport */}
      <div className="relative h-[400px] sm:h-[480px] lg:h-[520px] w-full">
        <GoldenSandCircle3D
          isCallActive={isActive}
          isConnecting={isConnecting}
          isMuted={isMuted}
          speakerState={speakerState}
          orbState={orbState}
          quality={quality}
          paletteMode={paletteMode}
          inputLevelRef={inputLevelRef}
          outputLevelRef={outputLevelRef}
          scatterTrigger={scatterTrigger}
        />

        {/* Centered Interactive Trigger / Core Status */}
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center p-6">
          {isIdle && (
            <button
              type="button"
              onClick={handleStartWithPulse}
              onMouseEnter={() => {
                setStartHovered(true);
                setScatterTrigger((c) => c + 1);
              }}
              onMouseLeave={() => setStartHovered(false)}
              className={`pointer-events-auto glass-sheen group relative flex h-40 w-40 sm:h-44 sm:w-44 flex-col items-center justify-center gap-2 overflow-hidden rounded-full border text-center transition-all duration-200 ease-out hover:scale-[1.04] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 ${
                isSapphire
                  ? "hover:border-sky-200/90 focus-visible:ring-sky-300/80"
                  : "hover:border-amber-200/70 focus-visible:ring-amber-300/75"
              } ${centerOrbShellClass}`}
            >
              <ButtonSandRing
                hovered={startHovered}
                palette={paletteMode}
                particleCount={145}
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-6 top-2 h-8 rounded-full bg-gradient-to-b from-white/25 to-transparent blur-[2px]"
              />
              <span
                className={`relative z-10 flex h-11 w-11 items-center justify-center rounded-full border shadow-[inset_0_1px_0_rgba(255,255,255,0.3)] transition-colors ${
                  isSapphire
                    ? "border-sky-200/60 bg-gradient-to-b from-sky-300/35 to-blue-600/25 text-sky-50 group-hover:border-sky-100/85 group-hover:from-sky-200/45"
                    : "border-amber-200/40 bg-gradient-to-b from-amber-300/20 to-amber-400/5 text-amber-200 group-hover:border-amber-200/70 group-hover:from-amber-200/30 group-hover:text-amber-100"
                }`}
              >
                <Phone className="h-4.5 w-4.5" />
              </span>
              <span className="relative z-10 font-display text-sm font-semibold tracking-wide text-white whitespace-nowrap">
                {isFr ? "Démarrer l'appel" : "Start Call"}
              </span>
              <span
                className={`relative z-10 text-[11px] whitespace-nowrap ${
                  isSapphire ? "text-sky-100/85" : "text-amber-200/75"
                }`}
              >
                {isFr ? "Voix en direct" : "Tap to speak live"}
              </span>
            </button>
          )}

          {isConnecting && (
            <div
              className={`pointer-events-auto relative flex h-40 w-40 sm:h-44 sm:w-44 flex-col items-center justify-center gap-2.5 overflow-hidden rounded-full border text-center ${centerOrbShellClass}`}
            >
              <ButtonSandRing
                active
                palette={paletteMode}
                particleCount={125}
              />
              <span
                className={`relative z-10 font-display text-sm font-medium ${
                  isSapphire ? "text-sky-50" : "text-amber-100"
                }`}
              >
                {isFr ? "Connexion..." : "Connecting..."}
              </span>
              <GlassButton
                variant="secondary"
                size="sm"
                className="relative z-10"
                onClick={handleEndWithPulse}
              >
                {isFr ? "Annuler" : "Cancel"}
              </GlassButton>
            </div>
          )}

          {isActive && (
            <div
              className={`relative flex h-40 w-40 sm:h-44 sm:w-44 flex-col items-center justify-center gap-1 overflow-hidden rounded-full border text-center ${centerOrbShellClass}`}
            >
              <ButtonSandRing
                active
                levelRef={speakerState === "speaking" ? outputLevelRef : inputLevelRef}
                palette={paletteMode}
                particleCount={130}
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-6 top-2 h-7 rounded-full bg-gradient-to-b from-white/20 to-transparent blur-[2px]"
              />
              <span
                className={`relative z-10 font-mono text-lg font-medium tracking-wider tabular-nums ${
                  isSapphire ? "text-white" : "text-amber-100/95"
                }`}
              >
                {formatCallDuration(elapsedSeconds)}
              </span>
              <span
                className={`relative z-10 text-xs ${
                  isSapphire ? "text-sky-100/85" : "text-amber-200/75"
                }`}
              >
                {isMuted
                  ? isFr
                    ? "Micro coupé"
                    : "Muted"
                  : speakerState === "speaking"
                    ? isFr
                      ? "Jarvis parle"
                      : "Speaking"
                    : isFr
                      ? "Parlez librement"
                      : "Listening"}
              </span>
            </div>
          )}

          {callState === "error" && (
            <div className="pointer-events-auto flex max-w-xs flex-col items-center gap-3 text-center">
              <p className="text-xs leading-relaxed text-rose-200">
                {callError || "Live connection interrupted."}
              </p>
              <GlassButton
                variant="primary"
                size="sm"
                onClick={handleStartWithPulse}
              >
                {isFr ? "Reconnecter" : "Reconnect Call"}
              </GlassButton>
            </div>
          )}
        </div>
      </div>

      {/* Live Captions & Phone Controls Dock (Active Call Only) */}
      {(isActive || isConnecting) && (
        <div className="relative z-10 border-t border-white/[0.07] bg-[#080B12]/90 px-5 py-4 space-y-4">
          <div className="min-h-6 text-center">
            {liveJarvisTranscript ? (
              <p className="text-sm leading-relaxed text-slate-100">
                {liveJarvisTranscript}
              </p>
            ) : liveUserTranscript ? (
              <p className="text-sm leading-relaxed text-amber-200/90">
                {liveUserTranscript}
              </p>
            ) : (
              <p className="text-xs text-slate-400">
                {isFr
                  ? "Parlez naturellement en français ou en anglais. Vous pouvez interrompre Jarvis à tout moment."
                  : "Speak naturally in English or French. Move your cursor across the sand ring or interrupt anytime."}
              </p>
            )}
          </div>

          <div className="flex items-center justify-center gap-3">
            <GlassButton
              variant="secondary"
              size="md"
              active={isMuted}
              onClick={onToggleMute}
              disabled={!isActive}
            >
              {isMuted ? (
                <MicOff className="h-4 w-4 text-amber-200" />
              ) : (
                <Mic className="h-4 w-4" />
              )}
              <span>
                {isMuted
                  ? isFr
                    ? "Réactiver micro"
                    : "Unmute"
                  : isFr
                    ? "Couper micro"
                    : "Mute"}
              </span>
            </GlassButton>

            <GlassButton
              variant="destructive"
              size="md"
              onClick={handleEndWithPulse}
            >
              <PhoneOff className="h-4 w-4" />
              <span>{isFr ? "Terminer l'appel" : "End Call"}</span>
            </GlassButton>
          </div>
        </div>
      )}
    </section>
  );
}
