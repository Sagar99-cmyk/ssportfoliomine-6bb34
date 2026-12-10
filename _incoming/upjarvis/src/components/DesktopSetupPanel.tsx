import { useEffect, useState } from "react";
import { Check, Copy, Download } from "lucide-react";
import {
  GITIGNORE_CONTENT,
  JARVIS_PYTHON_SCRIPT,
  REQUIREMENTS_CONTENT,
} from "../data/pythonJarvisBundle";
import { GlassButton } from "./ui/GlassButton";

interface DesktopSetupPanelProps {
  language: "en" | "fr";
  onCopySuccess?: (label: string) => void;
}

type OsTarget = "windows_vc" | "ubuntu" | "fedora" | "windows";
type FileTab = "jarvis.py" | "requirements.txt" | ".gitignore";

interface PythonBundleFile {
  path: string;
  content: string;
}

export function DesktopSetupPanel({
  language,
  onCopySuccess,
}: DesktopSetupPanelProps) {
  const [osTarget, setOsTarget] = useState<OsTarget>("windows_vc");
  const [fileTab, setFileTab] = useState<FileTab>("jarvis.py");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [vcFiles, setVcFiles] = useState<PythonBundleFile[]>([]);
  const [selectedVcPath, setSelectedVcPath] = useState<string>(
    "JARVIS/core/assistant.py"
  );

  const isFr = language === "fr";

  useEffect(() => {
    fetch("/api/vc/python-files")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { files?: PythonBundleFile[] } | null) => {
        if (data?.files && data.files.length > 0) {
          setVcFiles(data.files);
          const preferred = data.files.find(
            (f) => f.path === "JARVIS/core/assistant.py"
          );
          setSelectedVcPath(preferred ? preferred.path : data.files[0].path);
        }
      })
      .catch(() => {});
  }, []);

  const copyText = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      onCopySuccess?.(isFr ? "Copié dans le presse-papiers" : "Copied to clipboard");
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const downloadFile = (filename: string, content: string) => {
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const setupCommands: Record<OsTarget, { prereq: string; venv: string; run: string }> = {
    windows_vc: {
      prereq: "cd JARVIS; python -m venv .venv; .\\.venv\\Scripts\\Activate.ps1",
      venv: "pip install -r requirements.txt; playwright install chromium",
      run: "$env:GEMINI_API_KEY='YOUR_KEY'; python -m core.assistant --voice",
    },
    ubuntu: {
      prereq: "sudo apt-get install -y python3-tk python3-dev scrot portaudio19-dev",
      venv: "python3 -m venv .venv && source .venv/bin/activate && pip install -r requirements.txt",
      run: "python jarvis.py",
    },
    fedora: {
      prereq: "sudo dnf install -y python3-tkinter python3-devel scrot portaudio-devel",
      venv: "python3 -m venv .venv && source .venv/bin/activate && pip install -r requirements.txt",
      run: "python jarvis.py",
    },
    windows: {
      prereq: "pip install pipwin && pipwin install pyaudio",
      venv: "python -m venv .venv && .venv\\Scripts\\activate && pip install -r requirements.txt",
      run: "python jarvis.py",
    },
  };

  const activeFileContent =
    fileTab === "jarvis.py"
      ? JARVIS_PYTHON_SCRIPT
      : fileTab === "requirements.txt"
        ? REQUIREMENTS_CONTENT
        : GITIGNORE_CONTENT;

  const activeVcFile =
    vcFiles.find((f) => f.path === selectedVcPath) ?? vcFiles[0];

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/[0.08] pb-4">
        <div>
          <h2 className="font-display text-2xl font-semibold text-white">
            {isFr
              ? "Configuration Python & Virtual Computer"
              : "Python & Windows 11 Virtual Computer"}
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            {isFr
              ? "Code complet PySide6 + FastAPI + Playwright pour Windows 11 et script jarvis.py."
              : "Complete Windows 11 PySide6 + FastAPI + Playwright Virtual Computer codebase and standalone jarvis.py."}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <GlassButton
            variant="primary"
            size="md"
            onClick={() => downloadFile("jarvis.py", JARVIS_PYTHON_SCRIPT)}
          >
            <Download className="h-3.5 w-3.5" />
            <span>Download jarvis.py</span>
          </GlassButton>
          <GlassButton
            variant="secondary"
            size="md"
            onClick={() => downloadFile("requirements.txt", REQUIREMENTS_CONTENT)}
          >
            <Download className="h-3.5 w-3.5" />
            <span>requirements.txt</span>
          </GlassButton>
        </div>
      </div>

      <section className="glass-surface rounded-2xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <h3 className="font-display text-base font-semibold text-white">
            01. Platform Prerequisites & Launch
          </h3>
          <div className="flex flex-wrap items-center gap-1 rounded-xl bg-[#070A10]/85 p-1 border border-white/[0.09]">
            {(
              [
                { id: "windows_vc", label: "Windows 11 Virtual PC" },
                { id: "ubuntu", label: "Ubuntu / Debian" },
                { id: "fedora", label: "Fedora" },
                { id: "windows", label: "Windows CLI" },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setOsTarget(item.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-all whitespace-nowrap ${
                  osTarget === item.id
                    ? "border border-amber-200/35 bg-amber-300/12 text-amber-100"
                    : "border border-transparent text-slate-400 hover:text-slate-200"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-3">
          {[
            {
              id: "prereq",
              step:
                osTarget === "windows_vc"
                  ? "PowerShell Virtual Environment"
                  : "System Prerequisites",
              cmd: setupCommands[osTarget].prereq,
            },
            {
              id: "venv",
              step:
                osTarget === "windows_vc"
                  ? "Install PySide6, FastAPI & Playwright Chromium"
                  : "Virtual Environment & Dependencies",
              cmd: setupCommands[osTarget].venv,
            },
            {
              id: "run",
              step:
                osTarget === "windows_vc"
                  ? "Launch JARVIS Virtual Computer Window"
                  : "Run Jarvis Assistant",
              cmd: setupCommands[osTarget].run,
            },
          ].map((block) => (
            <div
              key={block.id}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#070A10]/80 px-4 py-3"
            >
              <div className="min-w-0">
                <p className="text-xs text-slate-400 mb-1">{block.step}</p>
                <code className="block font-mono text-xs text-slate-200 break-all">
                  {block.cmd}
                </code>
              </div>
              <GlassButton
                variant="secondary"
                size="sm"
                onClick={() => void copyText(block.id, block.cmd)}
              >
                {copiedId === block.id ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                    <span>{isFr ? "Copié" : "Copied"}</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>{isFr ? "Copier" : "Copy"}</span>
                  </>
                )}
              </GlassButton>
            </div>
          ))}
        </div>
      </section>

      {vcFiles.length > 0 && (
        <section className="glass-surface rounded-2xl overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] px-5 py-3.5">
            <div className="flex items-center gap-3 min-w-0">
              <h3 className="font-display text-sm font-semibold text-white whitespace-nowrap">
                02. JARVIS Virtual Computer Modules ({vcFiles.length})
              </h3>
              <select
                aria-label="Select Virtual Computer module"
                value={selectedVcPath}
                onChange={(e) => setSelectedVcPath(e.target.value)}
                className="glass-input rounded-lg px-3 py-1.5 font-mono text-xs text-slate-200"
              >
                {vcFiles.map((file) => (
                  <option key={file.path} value={file.path}>
                    {file.path}
                  </option>
                ))}
              </select>
            </div>

            {activeVcFile && (
              <div className="flex items-center gap-2 shrink-0">
                <GlassButton
                  variant="secondary"
                  size="sm"
                  onClick={() =>
                    downloadFile(
                      activeVcFile.path.split("/").pop() || "module.py",
                      activeVcFile.content
                    )
                  }
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download</span>
                </GlassButton>
                <GlassButton
                  variant="secondary"
                  size="sm"
                  onClick={() => void copyText("vc-code", activeVcFile.content)}
                >
                  {copiedId === "vc-code" ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copy</span>
                    </>
                  )}
                </GlassButton>
              </div>
            )}
          </div>

          {activeVcFile && (
            <pre className="max-h-[420px] overflow-auto p-5 font-mono text-xs leading-relaxed text-slate-300 bg-[#070A10]/85">
              <code>{activeVcFile.content}</code>
            </pre>
          )}
        </section>
      )}

      <section className="glass-surface rounded-2xl overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] px-5 py-3.5">
          <div className="flex items-center gap-1 rounded-xl bg-[#070A10]/85 p-1 border border-white/[0.09]">
            {(["jarvis.py", "requirements.txt", ".gitignore"] as const).map(
              (tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setFileTab(tab)}
                  className={`rounded-lg px-3 py-1.5 font-mono text-xs transition-all whitespace-nowrap ${
                    fileTab === tab
                      ? "border border-amber-200/35 bg-amber-300/12 text-amber-100"
                      : "border border-transparent text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {tab}
                </button>
              )
            )}
          </div>

          <GlassButton
            variant="secondary"
            size="sm"
            onClick={() => void copyText("source", activeFileContent)}
          >
            {copiedId === "source" ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400" />
                <span>{isFr ? "Copié" : "Copied"}</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                <span>{isFr ? "Copier le code" : "Copy File"}</span>
              </>
            )}
          </GlassButton>
        </div>

        <pre className="max-h-[420px] overflow-auto p-5 font-mono text-xs leading-relaxed text-slate-300 bg-[#070A10]/85">
          <code>{activeFileContent}</code>
        </pre>
      </section>
    </div>
  );
}
