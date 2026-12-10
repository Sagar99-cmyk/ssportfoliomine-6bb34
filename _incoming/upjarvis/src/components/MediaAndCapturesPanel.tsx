import { useRef } from "react";
import {
  Camera,
  Download,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Trash2,
  Upload,
  Volume2,
} from "lucide-react";
import { AudioTrack, ScreenshotCapture } from "../types/jarvis";
import { GlassButton } from "./ui/GlassButton";

interface MediaAndCapturesPanelProps {
  language: "en" | "fr";
  tracks: AudioTrack[];
  currentTrackIndex: number;
  isPlaying: boolean;
  volume: number;
  onSelectTrack: (index: number) => void;
  onTogglePlay: () => void;
  onNextTrack: () => void;
  onPrevTrack: () => void;
  onVolumeChange: (val: number) => void;
  onUploadTracks: (files: FileList) => void;
  captures: ScreenshotCapture[];
  onCaptureNow: (preferDisplay: boolean) => void;
  onDeleteCapture: (id: string) => void;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function MediaAndCapturesPanel({
  language,
  tracks,
  currentTrackIndex,
  isPlaying,
  volume,
  onSelectTrack,
  onTogglePlay,
  onNextTrack,
  onPrevTrack,
  onVolumeChange,
  onUploadTracks,
  captures,
  onCaptureNow,
  onDeleteCapture,
}: MediaAndCapturesPanelProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const isFr = language === "fr";
  const currentTrack = tracks[currentTrackIndex];

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <div className="border-b border-white/[0.08] pb-4">
        <h2 className="font-display text-2xl font-semibold text-white">
          {isFr
            ? "Lecteur audio et captures d'écran"
            : "Media Library & Screen Captures"}
        </h2>
        <p className="mt-1 text-sm text-slate-400">
          {isFr
            ? "Importez votre bibliothèque audio locale ou utilisez le synthétiseur ambiant intégré."
            : "Import local audio files from your device or play built-in focus soundscapes."}
        </p>
      </div>

      <section className="glass-surface rounded-2xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-slate-400">
              {isFr ? "Piste active" : "Active Track"}
            </p>
            <h3 className="font-display text-xl font-semibold text-white mt-0.5">
              {currentTrack
                ? currentTrack.title
                : isFr
                  ? "Aucune piste"
                  : "No Track Selected"}
            </h3>
            {currentTrack && (
              <p className="text-xs text-slate-400 mt-0.5">
                {currentTrack.artist} ·{" "}
                {currentTrack.kind === "local"
                  ? isFr
                    ? "Fichier local"
                    : "Local file"
                  : isFr
                    ? "Synthèse Web Audio"
                    : "Web Audio Synth"}
              </p>
            )}
          </div>

          <div className="flex items-center gap-3">
            <input
              ref={fileInputRef}
              type="file"
              accept="audio/*"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  onUploadTracks(e.target.files);
                  e.target.value = "";
                }
              }}
            />
            <GlassButton
              variant="secondary"
              size="md"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="h-3.5 w-3.5 text-amber-200" />
              <span>{isFr ? "Importer musique" : "Add Local Audio"}</span>
            </GlassButton>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 border-t border-white/[0.08] pt-4">
          <div className="flex items-center gap-2">
            <GlassButton
              variant="icon"
              size="icon"
              onClick={onPrevTrack}
              aria-label="Previous track"
              tooltip={isFr ? "Précédent" : "Previous"}
            >
              <SkipBack className="h-4 w-4" />
            </GlassButton>
            <GlassButton
              variant="primary"
              size="md"
              onClick={onTogglePlay}
              aria-label={isPlaying ? "Pause" : "Play"}
            >
              {isPlaying ? (
                <Pause className="h-4 w-4" />
              ) : (
                <Play className="h-4 w-4" />
              )}
              <span>
                {isPlaying ? "Pause" : isFr ? "Lire" : "Play"}
              </span>
            </GlassButton>
            <GlassButton
              variant="icon"
              size="icon"
              onClick={onNextTrack}
              aria-label="Next track"
              tooltip={isFr ? "Suivant" : "Next"}
            >
              <SkipForward className="h-4 w-4" />
            </GlassButton>
          </div>

          <div className="flex items-center gap-3 w-full sm:w-56">
            <Volume2 className="h-4 w-4 text-slate-400 shrink-0" />
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={volume}
              onChange={(e) => onVolumeChange(Number(e.target.value))}
              aria-label="Volume"
              className="w-full accent-amber-300"
            />
            <span className="font-mono text-xs text-slate-400 w-9 text-right tabular-nums">
              {Math.round(volume * 100)}%
            </span>
          </div>
        </div>

        <div className="divide-y divide-white/[0.07] border-t border-white/[0.08]">
          {tracks.map((track, idx) => {
            const active = idx === currentTrackIndex;
            return (
              <button
                key={track.id}
                type="button"
                onClick={() => onSelectTrack(idx)}
                className={`flex w-full items-center justify-between gap-4 px-3.5 py-3 text-left transition-colors ${
                  active
                    ? "bg-amber-300/10 text-amber-100"
                    : "hover:bg-white/[0.04] text-slate-300"
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="font-mono text-xs text-slate-500 w-5 tabular-nums">
                    {String(idx + 1).padStart(2, "0")}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">{track.title}</p>
                    <p className="text-xs text-slate-400 truncate">
                      {track.artist}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-4 shrink-0">
                  <span className="text-xs text-amber-200/80">
                    {active && isPlaying ? (isFr ? "En lecture" : "Playing") : ""}
                  </span>
                  <span className="font-mono text-xs text-slate-400 tabular-nums">
                    {formatDuration(track.durationSeconds)}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="font-display text-lg font-semibold text-white">
              {isFr ? "Captures d'écran" : "Screen & Workspace Captures"}
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              {isFr
                ? "Capturez l'écran complet ou générez un instantané de la session."
                : "Capture your display or snapshot the active Jarvis transcript."}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <GlassButton
              variant="secondary"
              size="md"
              onClick={() => onCaptureNow(false)}
            >
              <Camera className="h-3.5 w-3.5" />
              <span>{isFr ? "Capturer la session" : "Snapshot Session"}</span>
            </GlassButton>
            <GlassButton
              variant="primary"
              size="md"
              onClick={() => onCaptureNow(true)}
            >
              <Camera className="h-3.5 w-3.5" />
              <span>{isFr ? "Capturer l'écran" : "Capture Display"}</span>
            </GlassButton>
          </div>
        </div>

        {captures.length === 0 ? (
          <div className="glass-surface rounded-2xl border-dashed p-10 text-center">
            <p className="text-sm font-medium text-slate-200">
              {isFr ? "Aucune capture enregistrée" : "No captures saved yet"}
            </p>
            <p className="mt-1 text-xs text-slate-400">
              {isFr
                ? "Cliquez sur Capturer ci-dessus ou dites « Prends une capture d'écran »."
                : "Click Capture above or tell Jarvis to 'Take a screenshot'."}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {captures.map((cap) => (
              <div
                key={cap.id}
                className="glass-surface rounded-2xl p-4 space-y-3"
              >
                <img
                  src={cap.dataUrl}
                  alt={cap.label}
                  className="w-full h-44 rounded-xl border border-white/[0.09] object-cover bg-[#070A10]"
                />
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-white truncate">
                      {cap.label}
                    </p>
                    <p className="font-mono text-xs text-slate-400 tabular-nums">
                      {cap.width}×{cap.height} ·{" "}
                      {new Date(cap.createdAt).toLocaleTimeString(
                        isFr ? "fr-FR" : "en-US",
                        {
                          hour: "2-digit",
                          minute: "2-digit",
                        }
                      )}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <a
                      href={cap.dataUrl}
                      download={`${cap.id}.png`}
                      aria-label="Download capture"
                      className="glass-sheen inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.1] bg-white/[0.05] text-slate-200 hover:border-amber-200/40 hover:text-amber-100 transition-colors"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </a>
                    <GlassButton
                      variant="icon"
                      size="icon"
                      className="h-8 w-8 rounded-lg hover:border-rose-400/45 hover:text-rose-300"
                      onClick={() => onDeleteCapture(cap.id)}
                      aria-label="Delete capture"
                      tooltip={isFr ? "Supprimer" : "Delete"}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </GlassButton>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
