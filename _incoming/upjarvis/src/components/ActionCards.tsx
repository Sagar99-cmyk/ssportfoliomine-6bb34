import { useState } from "react";
import {
  BookOpen,
  Check,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Globe,
  Monitor,
  Music2,
  Terminal,
} from "lucide-react";
import {
  ActiveTab,
  ControlMusicPayload,
  JarvisAction,
  OpenWebsitePayload,
  SaveNotePayload,
  ScheduledTaskPayload,
  StructuredReportPayload,
  SystemCommandPayload,
  VirtualComputerActionPayload,
  WikipediaActionPayload,
} from "../types/jarvis";
import { GlassButton } from "./ui/GlassButton";
import { MarkdownRenderer } from "./ui/MarkdownRenderer";

interface ActionCardsProps {
  actions: JarvisAction[];
  screenshotUrl?: string;
  language: "en" | "fr";
  onNavigateTab: (tab: ActiveTab) => void;
  onCopySuccess?: (label: string) => void;
}

export function ActionCards({
  actions,
  screenshotUrl,
  language,
  onNavigateTab,
  onCopySuccess,
}: ActionCardsProps) {
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState<Record<string, boolean>>({});

  const copyCommand = async (cmd: string) => {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedCmd(cmd);
      onCopySuccess?.(
        language === "fr" ? "Commande copiée" : "Command copied"
      );
      setTimeout(() => setCopiedCmd(null), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  if (actions.length === 0 && !screenshotUrl) return null;

  return (
    <div className="mt-3 space-y-2.5">
      {actions.map((action, idx) => {
        if (action.type === "wikipedia") {
          const wiki = action.payload as unknown as WikipediaActionPayload;
          const thumbKey = `${wiki.title}-${idx}`;
          return (
            <div
              key={thumbKey}
              className="glass-surface flex flex-col sm:flex-row gap-4 rounded-xl p-4"
            >
              {wiki.thumbnail && !imgFailed[thumbKey] && (
                <img
                  src={wiki.thumbnail}
                  alt={wiki.title}
                  referrerPolicy="no-referrer"
                  onError={() =>
                    setImgFailed((prev) => ({ ...prev, [thumbKey]: true }))
                  }
                  className="h-24 w-24 shrink-0 rounded-lg border border-white/[0.1] object-cover bg-[#070A10]"
                />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <BookOpen className="h-4 w-4 shrink-0 text-amber-300" />
                    <h4 className="font-display text-sm font-semibold text-white truncate">
                      {wiki.title}
                    </h4>
                  </div>
                  <a
                    href={wiki.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-200 hover:text-amber-100 whitespace-nowrap shrink-0"
                  >
                    <span>{language === "fr" ? "Lire" : "Read article"}</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
                {wiki.description && (
                  <p className="mt-1 text-xs text-slate-400">
                    {wiki.description}
                  </p>
                )}
                <p className="mt-2 text-xs leading-relaxed text-slate-200 line-clamp-4">
                  {wiki.extract}
                </p>
              </div>
            </div>
          );
        }

        if (action.type === "open_website") {
          const site = action.payload as unknown as OpenWebsitePayload;
          return (
            <div
              key={`${site.url}-${idx}`}
              className="glass-surface flex items-center justify-between gap-4 rounded-xl px-4 py-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <Globe className="h-4 w-4 shrink-0 text-amber-300" />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-white truncate">
                    {site.siteName}
                  </p>
                  <p className="font-mono text-xs text-slate-400 truncate">
                    {site.url}
                  </p>
                </div>
              </div>
              <a
                href={site.url}
                target="_blank"
                rel="noopener noreferrer"
                className="glass-sheen inline-flex h-8 items-center gap-1.5 rounded-lg border border-amber-200/45 bg-gradient-to-b from-amber-200/95 to-amber-400/90 px-3 text-xs font-semibold text-slate-950 transition-all hover:from-amber-100 hover:to-amber-300 active:scale-[0.98] whitespace-nowrap shrink-0"
              >
                <span>{language === "fr" ? "Ouvrir" : "Open"}</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          );
        }

        if (action.type === "save_note") {
          const note = action.payload as unknown as SaveNotePayload;
          return (
            <div
              key={`note-${idx}`}
              className="glass-surface flex items-center justify-between gap-4 rounded-xl px-4 py-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <FileText className="h-4 w-4 shrink-0 text-amber-300" />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-white truncate">
                    {note.title}
                  </p>
                  <p className="text-xs text-slate-400 truncate">
                    {note.content}
                  </p>
                </div>
              </div>
              <GlassButton
                variant="secondary"
                size="sm"
                onClick={() => onNavigateTab("notes")}
              >
                {language === "fr" ? "Voir les notes" : "View Notes"}
              </GlassButton>
            </div>
          );
        }

        if (action.type === "control_music") {
          const music = action.payload as unknown as ControlMusicPayload;
          return (
            <div
              key={`music-${idx}`}
              className="glass-surface flex items-center justify-between gap-4 rounded-xl px-4 py-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <Music2 className="h-4 w-4 shrink-0 text-amber-300" />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-white capitalize">
                    {language === "fr"
                      ? `Lecteur · ${music.action}`
                      : `Audio Player · ${music.action}`}
                  </p>
                  {music.trackHint && (
                    <p className="text-xs text-slate-400 truncate">
                      {music.trackHint}
                    </p>
                  )}
                </div>
              </div>
              <GlassButton
                variant="secondary"
                size="sm"
                onClick={() => onNavigateTab("media")}
              >
                {language === "fr" ? "Ouvrir média" : "Open Media"}
              </GlassButton>
            </div>
          );
        }

        if (action.type === "system_command") {
          const sys = action.payload as unknown as SystemCommandPayload;
          return (
            <div
              key={`sys-${idx}`}
              className="glass-surface rounded-xl p-4 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Terminal className="h-4 w-4 text-amber-300" />
                  <p className="text-sm font-medium text-white">
                    {language === "fr"
                      ? `Commande système (${sys.command})`
                      : `System Command (${sys.command})`}
                  </p>
                </div>
                <GlassButton
                  variant="ghost"
                  size="sm"
                  onClick={() => onNavigateTab("desktop")}
                >
                  {language === "fr" ? "Script Python" : "Desktop Setup"}
                </GlassButton>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {[
                  { label: "Linux", cmd: sys.linuxCmd },
                  { label: "Win", cmd: sys.winCmd },
                ].map((entry) => (
                  <div
                    key={entry.label}
                    className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.08] bg-[#070A10]/80 px-3 py-2"
                  >
                    <span className="font-mono text-xs text-slate-300 truncate">
                      {entry.label} · {entry.cmd}
                    </span>
                    <button
                      type="button"
                      onClick={() => void copyCommand(entry.cmd)}
                      aria-label={`Copy ${entry.label} command`}
                      className="text-slate-400 hover:text-amber-200 transition-colors shrink-0"
                    >
                      {copiedCmd === entry.cmd ? (
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          );
        }

        if (action.type === "virtual_computer") {
          const vc = action.payload as unknown as VirtualComputerActionPayload;
          const title = vc.pageData?.title || vc.target || "Virtual Computer";
          const url = vc.pageData?.url || "";
          return (
            <div
              key={`vc-${idx}`}
              className="glass-surface-gold flex items-center justify-between gap-4 rounded-xl px-4 py-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <Monitor className="h-4 w-4 shrink-0 text-amber-300" />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-white truncate">
                    {title}
                  </p>
                  <p className="font-mono text-xs text-slate-400 truncate">
                    {vc.mode === "search"
                      ? `${language === "fr" ? "Recherche" : "Search"} · ${vc.target}`
                      : url}
                  </p>
                </div>
              </div>
              <GlassButton
                variant="primary"
                size="sm"
                onClick={() => onNavigateTab("virtual")}
              >
                {language === "fr" ? "Ouvrir PC virtuel" : "Open Virtual PC"}
              </GlassButton>
            </div>
          );
        }

        if (action.type === "schedule") {
          const sched = action.payload as unknown as ScheduledTaskPayload;
          return (
            <div
              key={`sched-${sched.id || idx}`}
              className="glass-surface flex items-center justify-between gap-4 rounded-xl px-4 py-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <Clock className="h-4 w-4 shrink-0 text-amber-300" />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-white truncate">
                    {sched.title}
                  </p>
                  <p className="font-mono text-xs text-slate-400 truncate">
                    {sched.dueLocalLabel} · {sched.timezone}
                  </p>
                </div>
              </div>
              <span className="text-xs font-medium text-amber-200 whitespace-nowrap shrink-0">
                {language === "fr" ? "Planifié" : "Scheduled"}
              </span>
            </div>
          );
        }

        if (action.type === "report") {
          const report = action.payload as unknown as StructuredReportPayload;
          const markdownLines = [
            `# ${report.title}`,
            "",
            report.executiveSummary,
            "",
            ...(report.keyFindings?.length
              ? [
                  "## Key Findings",
                  ...report.keyFindings.map((f) => `- ${f}`),
                  "",
                ]
              : []),
            ...(report.sources?.length
              ? [
                  "## Sources",
                  ...report.sources.map((s) => `- [${s.title}](${s.url})`),
                  "",
                ]
              : []),
            ...(report.nextSteps?.length
              ? [
                  "## Next Steps",
                  ...report.nextSteps.map((n) => `- ${n}`),
                  "",
                ]
              : []),
          ].join("\n");
          const downloadHref = `data:text/markdown;charset=utf-8,${encodeURIComponent(
            markdownLines
          )}`;

          return (
            <div
              key={`report-${idx}`}
              className="glass-surface-gold rounded-xl p-4 space-y-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <FileSpreadsheet className="h-4 w-4 shrink-0 text-amber-300" />
                  <h4 className="font-display text-sm font-semibold text-white truncate">
                    {report.title}
                  </h4>
                </div>
                <a
                  href={downloadHref}
                  download={`${
                    report.title.toLowerCase().replace(/[^a-z0-9]+/g, "-") ||
                    "jarvis-report"
                  }.md`}
                  className="glass-sheen inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/[0.12] bg-white/[0.06] px-2.5 text-xs font-medium text-slate-100 hover:border-amber-200/40 hover:text-white transition-all whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>{language === "fr" ? "Exporter" : "Export"}</span>
                </a>
              </div>

              <div className="text-xs text-slate-200">
                <MarkdownRenderer content={report.executiveSummary} />
              </div>

              {report.keyFindings?.length > 0 && (
                <ul className="space-y-1 text-xs text-slate-300 list-disc pl-4">
                  {report.keyFindings.map((finding, fIdx) => (
                    <li key={fIdx}>{finding}</li>
                  ))}
                </ul>
              )}

              {report.sources?.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-2 border-t border-white/[0.08]">
                  {report.sources.map((src, sIdx) => (
                    <a
                      key={sIdx}
                      href={src.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-white/[0.1] bg-[#070A10]/70 px-2.5 py-1 text-[11px] text-amber-200 hover:border-amber-300/40 hover:text-amber-100 max-w-xs truncate transition-colors"
                    >
                      <span className="truncate">{src.title}</span>
                      <ExternalLink className="h-3 w-3 shrink-0" />
                    </a>
                  ))}
                </div>
              )}
            </div>
          );
        }

        return null;
      })}

      {screenshotUrl && (
        <div className="glass-surface rounded-xl p-3 space-y-2.5">
          <img
            src={screenshotUrl}
            alt="Jarvis captured workspace snapshot"
            className="w-full max-h-56 rounded-lg border border-white/[0.09] object-cover bg-[#070A10]"
          />
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-slate-400">
              {language === "fr" ? "Capture PNG prête" : "PNG capture ready"}
            </span>
            <div className="flex items-center gap-2">
              <GlassButton
                variant="secondary"
                size="sm"
                onClick={() => onNavigateTab("media")}
              >
                {language === "fr" ? "Galerie" : "Gallery"}
              </GlassButton>
              <a
                href={screenshotUrl}
                download={`jarvis-capture-${Date.now()}.png`}
                className="glass-sheen inline-flex h-8 items-center gap-1.5 rounded-lg border border-amber-200/45 bg-gradient-to-b from-amber-200/95 to-amber-400/90 px-3 text-xs font-semibold text-slate-950 hover:from-amber-100 hover:to-amber-300 transition-all whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{language === "fr" ? "Télécharger" : "Download"}</span>
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
