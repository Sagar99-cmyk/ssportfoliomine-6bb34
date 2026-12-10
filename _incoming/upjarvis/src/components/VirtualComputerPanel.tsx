import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  ExternalLink,
  Globe,
  Pause,
  Play,
  Power,
  RefreshCw,
  RotateCw,
  Search,
  ShieldAlert,
  Square,
  Trash2,
} from "lucide-react";
import {
  VirtualActivityEntry,
  VirtualComputerActionPayload,
  VirtualPageData,
} from "../types/jarvis";
import { GlassButton } from "./ui/GlassButton";
import { GlassModal } from "./ui/GlassModal";

interface VirtualComputerPanelProps {
  language: "en" | "fr";
  incomingPayload: VirtualComputerActionPayload | null;
  onCaptureSnapshot: (label: string) => void;
}

interface PendingConfirmation {
  title: string;
  url: string;
  reason: string;
}

const SLEEP = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function VirtualComputerPanel({
  language,
  incomingPayload,
  onCaptureSnapshot,
}: VirtualComputerPanelProps) {
  const isFr = language === "fr";

  const [computerStatus, setComputerStatus] = useState<
    "stopped" | "starting" | "ready" | "paused"
  >("ready");
  const [isLoading, setIsLoading] = useState(false);
  const [currentTask, setCurrentTask] = useState<string>("Idle");
  const [currentAction, setCurrentAction] = useState<string>("Browser ready");
  const [taskDuration, setTaskDuration] = useState<number>(0);
  const [lastScreenshotTime, setLastScreenshotTime] = useState<string>("—");

  const [addressInput, setAddressInput] = useState<string>(
    "https://www.google.com"
  );
  const [commandInput, setCommandInput] = useState<string>("");
  const [typedPreview, setTypedPreview] = useState<string>("");

  const [historyStack, setHistoryStack] = useState<VirtualPageData[]>([]);
  const [historyIndex, setHistoryIndex] = useState<number>(-1);
  const currentPage =
    historyIndex >= 0 && historyIndex < historyStack.length
      ? historyStack[historyIndex]
      : null;

  const [cursorPos, setCursorPos] = useState<{ x: number; y: number }>({
    x: 512,
    y: 260,
  });
  const [cursorClicking, setCursorClicking] = useState(false);

  const [activities, setActivities] = useState<VirtualActivityEntry[]>(() => [
    {
      id: "vc-init-1",
      timestamp: new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }),
      action: "Isolated browser ready",
      detail: "1024×600 sandboxed viewport initialized",
    },
  ]);

  const [pendingConfirm, setPendingConfirm] =
    useState<PendingConfirmation | null>(null);

  const viewportScrollRef = useRef<HTMLDivElement>(null);
  const pausedRef = useRef(false);
  const stoppedRef = useRef(false);

  const appendLog = useCallback((action: string, detail = "") => {
    const entry: VirtualActivityEntry = {
      id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }),
      action,
      detail,
    };
    setCurrentAction(action);
    setActivities((prev) => [...prev.slice(-80), entry]);
  }, []);

  const waitCheckpoint = useCallback(async () => {
    if (stoppedRef.current) {
      throw new Error("Task stopped by user.");
    }
    while (pausedRef.current) {
      if (stoppedRef.current) {
        throw new Error("Task stopped by user.");
      }
      await SLEEP(150);
    }
  }, []);

  const animateCursorTo = useCallback(
    async (x: number, y: number, click = false) => {
      await waitCheckpoint();
      setCursorPos({ x, y });
      await SLEEP(340);
      if (click) {
        setCursorClicking(true);
        await SLEEP(180);
        setCursorClicking(false);
      }
    },
    [waitCheckpoint]
  );

  const pushPage = useCallback((page: VirtualPageData) => {
    setHistoryStack((prev) => {
      const next = [...prev.slice(0, historyIndex + 1), page];
      setHistoryIndex(next.length - 1);
      return next;
    });
    setAddressInput(page.url);
    setLastScreenshotTime(
      new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      })
    );
  }, [historyIndex]);

  // Apply commands routed from Voice Call / Chat assistant automatically
  useEffect(() => {
    if (!incomingPayload) return;
    setComputerStatus("ready");
    setCurrentTask(
      incomingPayload.mode === "search"
        ? `Search: ${incomingPayload.target}`
        : `Open: ${incomingPayload.target}`
    );
    appendLog(
      incomingPayload.mode === "search" ? "Voice search executed" : "Voice navigation executed",
      incomingPayload.target
    );
    pushPage(incomingPayload.pageData);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incomingPayload]);

  const executeSearch = useCallback(
    async (query: string) => {
      const startTs = Date.now();
      stoppedRef.current = false;
      pausedRef.current = false;
      setComputerStatus("ready");
      setIsLoading(true);
      setCurrentTask(`Search: ${query}`);

      try {
        appendLog("Opening Google", "https://www.google.com");
        setAddressInput("https://www.google.com");
        await animateCursorTo(512, 220, false);

        appendLog("Moving cursor", "Targeting search input box");
        await animateCursorTo(480, 255, true);

        appendLog("Typing search query", query);
        setTypedPreview("");
        for (let i = 1; i <= query.length; i++) {
          await waitCheckpoint();
          setTypedPreview(query.slice(0, i));
          await SLEEP(26);
        }

        appendLog("Pressing Enter", "Submitting search");
        await SLEEP(180);
        appendLog("Waiting for website", "Fetching live search results");

        const res = await fetch("/api/vc/search", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query }),
        });
        const data = (await res.json()) as VirtualPageData & { error?: string };
        if (!res.ok) {
          throw new Error(data.error || "Search request failed.");
        }

        await waitCheckpoint();
        pushPage(data);
        appendLog(
          "Reading search results",
          `Loaded ${data.results?.length ?? 0} live links`
        );
        setTaskDuration(Number(((Date.now() - startTs) / 1000).toFixed(1)));
        appendLog("Task completed", data.title);
      } catch (err) {
        appendLog(
          "Task stopped",
          err instanceof Error ? err.message : "Operation aborted"
        );
      } finally {
        setIsLoading(false);
        setTypedPreview("");
      }
    },
    [animateCursorTo, appendLog, pushPage, waitCheckpoint]
  );

  const executeOpenUrl = useCallback(
    async (url: string, bypassGate = false) => {
      const isSensitive = /\b(login|signin|checkout|buy|purchase|delete|download|\.exe|\.msi)\b/i.test(
        url
      );
      if (isSensitive && !bypassGate) {
        setPendingConfirm({
          title: isFr ? "Confirmation requise" : "Permission Required",
          url,
          reason: isFr
            ? "Cette URL semble contenir une action sensible (connexion, paiement ou téléchargement). Confirmez-vous la navigation ?"
            : "This destination appears to involve sign-in, checkout, or file downloads. Approve opening it?",
        });
        return;
      }

      const startTs = Date.now();
      stoppedRef.current = false;
      pausedRef.current = false;
      setComputerStatus("ready");
      setIsLoading(true);
      setCurrentTask(`Open: ${url}`);

      try {
        appendLog("Moving cursor", "Targeting address bar");
        await animateCursorTo(360, 48, true);
        appendLog("Opening website", url);
        setAddressInput(url);

        const res = await fetch("/api/vc/navigate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url }),
        });
        const data = (await res.json()) as VirtualPageData & { error?: string };
        if (!res.ok) {
          throw new Error(data.error || "Failed to load website.");
        }

        await waitCheckpoint();
        pushPage(data);
        setTaskDuration(Number(((Date.now() - startTs) / 1000).toFixed(1)));
        appendLog("Task completed", data.title);
      } catch (err) {
        appendLog(
          "Navigation error",
          err instanceof Error ? err.message : "Could not open URL"
        );
      } finally {
        setIsLoading(false);
      }
    },
    [animateCursorTo, appendLog, isFr, pushPage, waitCheckpoint]
  );

  const handleRunCommand = async (raw: string) => {
    const cmd = raw.trim();
    if (!cmd) return;
    setCommandInput("");
    setIsLoading(true);
    setCurrentTask(cmd);
    appendLog("Planning task", cmd);

    try {
      const res = await fetch("/api/vc/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          command: cmd,
          currentUrl: currentPage?.url,
          currentTitle: currentPage?.title,
          pageText: currentPage?.summaryText,
        }),
      });
      const plan = (await res.json()) as {
        action?: string;
        target?: string;
        narration?: string;
        error?: string;
      };
      if (!res.ok) throw new Error(plan.error || "Planning failed.");

      if (plan.action === "open_url" && plan.target) {
        await executeOpenUrl(plan.target);
      } else if (plan.action === "scroll") {
        const dir = plan.target === "up" ? -320 : 320;
        appendLog("Scrolling page", plan.target || "down");
        viewportScrollRef.current?.scrollBy({ top: dir, behavior: "smooth" });
        setIsLoading(false);
      } else if (plan.action === "summarize") {
        appendLog("Page summary", plan.narration || currentPage?.title || "Summarized");
        setIsLoading(false);
      } else {
        await executeSearch(plan.target || cmd);
      }
    } catch (err) {
      appendLog("Planner fallback", err instanceof Error ? err.message : "Running direct search");
      await executeSearch(cmd);
    }
  };

  const handleStartComputer = () => {
    stoppedRef.current = false;
    pausedRef.current = false;
    setComputerStatus("ready");
    appendLog("Initializing browser", "Isolated virtual computer started");
  };

  const handlePause = () => {
    pausedRef.current = true;
    setComputerStatus("paused");
    appendLog("Automation paused", "Waiting for Resume");
  };

  const handleResume = () => {
    pausedRef.current = false;
    setComputerStatus("ready");
    appendLog("Automation resumed", "Continuing execution");
  };

  const handleEmergencyStop = () => {
    stoppedRef.current = true;
    pausedRef.current = false;
    setIsLoading(false);
    setPendingConfirm(null);
    setComputerStatus("ready");
    appendLog("EMERGENCY STOP", "All automation halted immediately");
  };

  const handleRestartBrowser = () => {
    handleEmergencyStop();
    setHistoryStack([]);
    setHistoryIndex(-1);
    setAddressInput("https://www.google.com");
    setCursorPos({ x: 512, y: 260 });
    appendLog("Restarting browser", "Fresh isolated browser session ready");
  };

  const handleTakeSnapshot = () => {
    const label = currentPage?.title
      ? `VC: ${currentPage.title.slice(0, 32)}`
      : "Virtual Computer Snapshot";
    setLastScreenshotTime(
      new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      })
    );
    appendLog("Screenshot captured", label);
    onCaptureSnapshot(label);
  };

  const handleBack = () => {
    if (historyIndex > 0) {
      const idx = historyIndex - 1;
      setHistoryIndex(idx);
      setAddressInput(historyStack[idx].url);
      appendLog("Navigating back", historyStack[idx].url);
    }
  };

  const handleForward = () => {
    if (historyIndex < historyStack.length - 1) {
      const idx = historyIndex + 1;
      setHistoryIndex(idx);
      setAddressInput(historyStack[idx].url);
      appendLog("Navigating forward", historyStack[idx].url);
    }
  };

  const handleRefresh = () => {
    if (currentPage?.kind === "search" && currentPage.query) {
      void executeSearch(currentPage.query);
    } else if (currentPage?.url) {
      void executeOpenUrl(currentPage.url, true);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {/* Automation Controls Toolbar */}
      <section className="glass-surface rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <GlassButton
              variant="primary"
              size="sm"
              onClick={handleStartComputer}
            >
              <Power className="h-3.5 w-3.5" />
              <span>{isFr ? "Démarrer" : "Start Computer"}</span>
            </GlassButton>
            <GlassButton
              variant="secondary"
              size="sm"
              active={computerStatus === "paused"}
              onClick={handlePause}
            >
              <Pause className="h-3.5 w-3.5" />
              <span>{isFr ? "Pause" : "Pause"}</span>
            </GlassButton>
            <GlassButton
              variant="secondary"
              size="sm"
              onClick={handleResume}
            >
              <Play className="h-3.5 w-3.5" />
              <span>{isFr ? "Reprendre" : "Resume"}</span>
            </GlassButton>
            <GlassButton
              variant="destructive"
              size="sm"
              onClick={handleEmergencyStop}
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              <span>{isFr ? "ARRÊT D'URGENCE" : "EMERGENCY STOP"}</span>
            </GlassButton>
            <GlassButton
              variant="secondary"
              size="sm"
              onClick={handleRestartBrowser}
            >
              <RotateCw className="h-3.5 w-3.5" />
              <span>{isFr ? "Redémarrer" : "Restart Browser"}</span>
            </GlassButton>
            <GlassButton
              variant="secondary"
              size="sm"
              onClick={handleTakeSnapshot}
            >
              <Camera className="h-3.5 w-3.5" />
              <span>{isFr ? "Capture" : "Screenshot"}</span>
            </GlassButton>
          </div>

          <GlassButton
            variant="ghost"
            size="sm"
            onClick={() => setActivities([])}
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>{isFr ? "Effacer l'historique" : "Clear History"}</span>
          </GlassButton>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleRunCommand(commandInput);
          }}
          className="flex items-center gap-2"
        >
          <input
            type="text"
            value={commandInput}
            onChange={(e) => setCommandInput(e.target.value)}
            placeholder={
              isFr
                ? "Donnez une tâche au Virtual Computer (ex. « Cherche Three.js particle animations »)"
                : "Instruct JARVIS Virtual Computer (e.g. 'Search for Python automation tutorials' or 'Open wikipedia.org')"
            }
            className="glass-input h-10 flex-1 rounded-xl px-4 text-sm text-slate-100 placeholder:text-slate-500"
          />
          <GlassButton
            type="submit"
            variant="primary"
            size="md"
            loading={isLoading}
            disabled={!commandInput.trim() || isLoading}
          >
            {isFr ? "Exécuter" : "Run Task"}
          </GlassButton>
        </form>
      </section>

      {/* Main Split: Live Browser Viewport + Status & Activity Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Main Browser View */}
        <section className="glass-surface lg:col-span-8 rounded-2xl overflow-hidden">
          {/* Browser Chrome */}
          <div className="flex items-center gap-2 border-b border-white/[0.08] px-3 py-2.5">
            <GlassButton
              variant="icon"
              size="icon"
              className="h-8 w-8 rounded-lg"
              onClick={handleBack}
              disabled={historyIndex <= 0}
              aria-label="Back"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
            </GlassButton>
            <GlassButton
              variant="icon"
              size="icon"
              className="h-8 w-8 rounded-lg"
              onClick={handleForward}
              disabled={historyIndex >= historyStack.length - 1}
              aria-label="Forward"
            >
              <ArrowRight className="h-3.5 w-3.5" />
            </GlassButton>
            <GlassButton
              variant="icon"
              size="icon"
              className="h-8 w-8 rounded-lg"
              onClick={handleRefresh}
              aria-label="Refresh"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isLoading ? "animate-spin text-amber-200" : ""}`}
              />
            </GlassButton>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (addressInput.trim()) {
                  void executeOpenUrl(addressInput.trim());
                }
              }}
              className="flex flex-1 items-center gap-2"
            >
              <input
                type="text"
                value={addressInput}
                onChange={(e) => setAddressInput(e.target.value)}
                aria-label="Browser address bar"
                className="glass-input h-8 flex-1 rounded-lg px-3 font-mono text-xs text-slate-200"
              />
              <GlassButton type="submit" variant="secondary" size="sm">
                Go
              </GlassButton>
            </form>

            <span className="hidden sm:inline text-xs text-amber-200/85 whitespace-nowrap">
              {computerStatus === "paused" ? "Paused" : "Isolated"}
            </span>
          </div>

          {/* Page Title & Loading Bar */}
          <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] bg-[#080C14]/80 px-4 py-2 text-xs">
            <span className="font-medium text-slate-200 truncate">
              {currentPage?.title || "JARVIS Virtual Browser — Ready"}
            </span>
            <span className="font-mono text-[11px] text-slate-500 tabular-nums whitespace-nowrap">
              1024×600
            </span>
          </div>

          {isLoading && (
            <div className="h-0.5 w-full bg-white/[0.06] overflow-hidden">
              <div className="h-full w-1/3 bg-gradient-to-r from-amber-200/40 via-amber-300 to-amber-200/40" />
            </div>
          )}

          {/* 1024x600 Aspect-Ratio Live Virtual Viewport with Animated Cursor */}
          <div
            className="relative w-full bg-[#060911] overflow-hidden"
            style={{ aspectRatio: "1024 / 600" }}
          >
            {/* Visible Virtual Cursor Overlay */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute z-20 transition-all duration-300 ease-out"
              style={{
                left: `${(cursorPos.x / 1024) * 100}%`,
                top: `${(cursorPos.y / 600) * 100}%`,
                transform: "translate(-50%, -50%)",
              }}
            >
              <div
                className={`h-6 w-6 rounded-full border-2 border-amber-300 transition-transform duration-150 ${
                  cursorClicking
                    ? "scale-75 bg-rose-500/40"
                    : "scale-100 bg-amber-300/15"
                }`}
              />
              <div className="absolute left-1/2 top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-rose-500 ring-1 ring-white" />
            </div>

            {/* Viewport Content */}
            <div
              ref={viewportScrollRef}
              className="h-full w-full overflow-y-auto p-6 space-y-5"
            >
              {!currentPage ? (
                <div className="flex h-full flex-col items-center justify-center text-center max-w-md mx-auto space-y-4">
                  <div className="flex items-center gap-2 text-amber-200">
                    <Globe className="h-5 w-5" />
                    <span className="font-display text-lg font-semibold">
                      {isFr
                        ? "Navigateur virtuel isolé"
                        : "Isolated Virtual Browser"}
                    </span>
                  </div>
                  <div className="glass-surface w-full rounded-xl px-4 py-3 flex items-center gap-2.5 text-left">
                    <Search className="h-4 w-4 text-slate-400 shrink-0" />
                    <span className="text-sm text-slate-200 truncate">
                      {typedPreview ||
                        (isFr
                          ? "En attente d'une commande vocale ou écrite..."
                          : "Awaiting voice or text browser instruction...")}
                    </span>
                  </div>
                  <div className="flex flex-wrap justify-center gap-2">
                    {[
                      {
                        label: "Search Python Automation",
                        fn: () => void executeSearch("Python browser automation"),
                      },
                      {
                        label: "Search Three.js Particles",
                        fn: () => void executeSearch("Three.js particle shaders"),
                      },
                      {
                        label: "Open Wikipedia",
                        fn: () =>
                          void executeOpenUrl(
                            "https://en.wikipedia.org/wiki/Main_Page"
                          ),
                      },
                    ].map((ex) => (
                      <GlassButton
                        key={ex.label}
                        variant="secondary"
                        size="sm"
                        onClick={ex.fn}
                      >
                        {ex.label}
                      </GlassButton>
                    ))}
                  </div>
                </div>
              ) : currentPage.kind === "search" ? (
                <div className="space-y-4">
                  <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
                    <p className="text-xs text-slate-400">
                      Search results for{" "}
                      <span className="font-medium text-white">
                        “{currentPage.query}”
                      </span>
                    </p>
                    <span className="text-xs text-slate-500 tabular-nums">
                      {currentPage.results?.length ?? 0} results
                    </span>
                  </div>

                  {!currentPage.results || currentPage.results.length === 0 ? (
                    <p className="text-sm text-slate-400">
                      No direct search snippets returned. Try opening a specific
                      URL in the address bar.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {currentPage.results.map((item, idx) => (
                        <div
                          key={`${item.url}-${idx}`}
                          className="glass-surface rounded-xl p-4 hover:border-amber-200/35 transition-colors"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <button
                              type="button"
                              onClick={() => void executeOpenUrl(item.url)}
                              className="text-left font-display text-sm font-semibold text-amber-200 hover:text-amber-100"
                            >
                              {item.title}
                            </button>
                            <a
                              href={item.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label="Open external page"
                              className="text-slate-400 hover:text-white shrink-0"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          </div>
                          <p className="mt-0.5 font-mono text-[11px] text-slate-400 truncate">
                            {item.url}
                          </p>
                          <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                            {item.snippet}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <article className="space-y-4">
                  {currentPage.hasForms && (
                    <div className="glass-surface-gold flex items-center justify-between gap-3 rounded-xl px-3.5 py-2 text-xs text-amber-200">
                      <span className="inline-flex items-center gap-2">
                        <ShieldAlert className="h-4 w-4 shrink-0" />
                        Interactive form detected — form submissions require
                        confirmation.
                      </span>
                    </div>
                  )}

                  {currentPage.headings && currentPage.headings.length > 0 && (
                    <div className="space-y-1.5 border-b border-white/[0.08] pb-3">
                      <h3 className="font-display text-lg font-semibold text-white">
                        {currentPage.headings[0]}
                      </h3>
                      {currentPage.headings.slice(1, 4).map((h, i) => (
                        <p
                          key={i}
                          className="text-xs font-medium text-slate-400"
                        >
                          {h}
                        </p>
                      ))}
                    </div>
                  )}

                  <div className="space-y-3 text-sm leading-relaxed text-slate-200">
                    {(currentPage.paragraphs && currentPage.paragraphs.length > 0
                      ? currentPage.paragraphs
                      : [currentPage.summaryText || ""]
                    ).map((p, idx) => (
                      <p key={idx}>{p}</p>
                    ))}
                  </div>

                  {currentPage.links && currentPage.links.length > 0 && (
                    <div className="border-t border-white/[0.08] pt-4 space-y-2">
                      <p className="text-xs font-medium text-slate-400">
                        Extracted Page Links
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {currentPage.links.slice(0, 10).map((lnk, idx) => (
                          <button
                            key={`${lnk.url}-${idx}`}
                            type="button"
                            onClick={() => void executeOpenUrl(lnk.url)}
                            className="glass-sheen flex items-center justify-between gap-2 rounded-xl border border-white/[0.09] bg-white/[0.03] px-3 py-2 text-left text-xs text-amber-100 hover:border-amber-200/35 hover:bg-white/[0.06] transition-all"
                          >
                            <span className="truncate">{lnk.title}</span>
                            {lnk.sensitive && (
                              <ShieldAlert className="h-3.5 w-3.5 text-amber-300 shrink-0" />
                            )}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </article>
              )}
            </div>
          </div>
        </section>

        {/* Status & Activity Panel */}
        <aside className="lg:col-span-4 space-y-4">
          <div className="glass-surface rounded-2xl p-4 space-y-3">
            <h3 className="font-display text-sm font-semibold text-white">
              {isFr ? "État du système" : "Status Information"}
            </h3>
            <dl className="space-y-2 text-xs">
              <div className="flex justify-between gap-3">
                <dt className="text-slate-400">Current Task</dt>
                <dd className="text-slate-100 text-right truncate max-w-[190px]">
                  {currentTask}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-400">Current Website</dt>
                <dd className="font-mono text-slate-300 text-right truncate max-w-[190px]">
                  {currentPage?.url || "—"}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-400">Browser Status</dt>
                <dd className="text-amber-200 capitalize">{computerStatus}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-400">Current Action</dt>
                <dd className="text-amber-100 text-right truncate max-w-[190px]">
                  {currentAction}
                </dd>
              </div>
              <div className="flex justify-between gap-3 tabular-nums">
                <dt className="text-slate-400">Task Duration</dt>
                <dd className="font-mono text-slate-200">{taskDuration}s</dd>
              </div>
              <div className="flex justify-between gap-3 tabular-nums">
                <dt className="text-slate-400">Last Screenshot</dt>
                <dd className="font-mono text-slate-200">
                  {lastScreenshotTime}
                </dd>
              </div>
            </dl>
          </div>

          <div className="glass-surface rounded-2xl p-4 space-y-3">
            <h3 className="font-display text-sm font-semibold text-white">
              {isFr ? "Journal d'activité" : "Activity Feed"}
            </h3>
            <div className="max-h-80 overflow-y-auto space-y-2 pr-1">
              {activities.length === 0 ? (
                <p className="text-xs text-slate-400">Activity log cleared.</p>
              ) : (
                activities.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-white/[0.07] bg-[#070A10]/75 px-3 py-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-200">
                        {item.action}
                      </span>
                      <span className="font-mono text-[11px] text-slate-500 tabular-nums shrink-0">
                        {item.timestamp}
                      </span>
                    </div>
                    {item.detail && (
                      <p className="mt-0.5 text-slate-400 truncate">
                        {item.detail}
                      </p>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </aside>
      </div>

      {/* Permission & Safety Confirmation Modal */}
      <GlassModal
        open={Boolean(pendingConfirm)}
        title={pendingConfirm?.title || (isFr ? "Confirmation" : "Permission")}
        onClose={() => {
          if (pendingConfirm) appendLog("Action denied", pendingConfirm.url);
          setPendingConfirm(null);
        }}
      >
        {pendingConfirm && (
          <div className="space-y-4">
            <div className="flex items-start gap-2.5 text-amber-200">
              <ShieldAlert className="h-5 w-5 shrink-0 mt-0.5" />
              <p className="text-sm text-slate-200">{pendingConfirm.reason}</p>
            </div>
            <p className="rounded-xl border border-white/[0.09] bg-[#070A10]/85 px-3 py-2 font-mono text-xs text-slate-300 break-all">
              {pendingConfirm.url}
            </p>
            <div className="flex justify-end gap-2.5 pt-1">
              <GlassButton
                variant="secondary"
                size="md"
                onClick={() => {
                  appendLog("Action denied", pendingConfirm.url);
                  setPendingConfirm(null);
                }}
              >
                {isFr ? "Refuser" : "Deny"}
              </GlassButton>
              <GlassButton
                variant="primary"
                size="md"
                onClick={() => {
                  const url = pendingConfirm.url;
                  setPendingConfirm(null);
                  void executeOpenUrl(url, true);
                }}
              >
                {isFr ? "Autoriser" : "Approve"}
              </GlassButton>
            </div>
          </div>
        )}
      </GlassModal>
    </div>
  );
}
