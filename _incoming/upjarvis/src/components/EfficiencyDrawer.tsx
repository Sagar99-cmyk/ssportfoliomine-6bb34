import { useCallback, useEffect, useState } from "react";
import { Activity, RefreshCw, ShieldCheck, Trash2, X } from "lucide-react";
import { EfficiencySnapshot } from "../types/jarvis";
import { GlassButton } from "./ui/GlassButton";

interface EfficiencyDrawerProps {
  open: boolean;
  onClose: () => void;
  language: "en" | "fr";
  onStatusToast?: (msg: string, tone?: "success" | "info" | "error") => void;
}

export function EfficiencyDrawer({
  open,
  onClose,
  language,
  onStatusToast,
}: EfficiencyDrawerProps) {
  const [snapshot, setSnapshot] = useState<EfficiencySnapshot | null>(null);
  const [cacheSize, setCacheSize] = useState(0);
  const [loading, setLoading] = useState(false);
  const [clearing, setClearing] = useState(false);
  const isFr = language === "fr";

  const fetchMetrics = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/jarvis/efficiency");
      if (res.ok) {
        const data = (await res.json()) as {
          snapshot: EfficiencySnapshot;
          cache?: { size: number };
        };
        setSnapshot(data.snapshot);
        setCacheSize(data.cache?.size ?? 0);
      }
    } catch {
      // Ignore transient telemetry fetch errors
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    void fetchMetrics();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, fetchMetrics, onClose]);

  const handleClearCache = async () => {
    setClearing(true);
    try {
      const res = await fetch("/api/jarvis/cache/clear", { method: "POST" });
      if (res.ok) {
        await fetchMetrics();
        onStatusToast?.(
          isFr ? "Cache sémantique vidé" : "Response cache cleared",
          "info"
        );
      }
    } finally {
      setClearing(false);
    }
  };

  if (!open) return null;

  const modelEntries = Object.entries(snapshot?.modelBreakdown ?? {});

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isFr ? "Moniteur d'efficacité" : "Efficiency & Telemetry"}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex justify-end bg-black/60 glass-overlay-blur"
    >
      <aside className="animate-drawer-in flex h-full w-full max-w-md flex-col border-l border-white/[0.12] bg-[#090D16]/95 shadow-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] px-5 py-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <Activity className="h-4 w-4 text-sky-300 shrink-0" />
            <h2 className="font-display text-base font-semibold text-white truncate">
              {isFr ? "Efficacité & Optimisation" : "System Efficiency"}
            </h2>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <GlassButton
              variant="icon"
              size="icon"
              onClick={() => void fetchMetrics()}
              disabled={loading}
              aria-label={isFr ? "Actualiser" : "Refresh metrics"}
              tooltip={isFr ? "Actualiser" : "Refresh"}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            </GlassButton>
            <GlassButton
              variant="icon"
              size="icon"
              onClick={onClose}
              aria-label={isFr ? "Fermer" : "Close"}
            >
              <X className="h-4 w-4" />
            </GlassButton>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-6">
          {/* Primary Efficiency Grid */}
          <div className="grid grid-cols-2 gap-3">
            <div className="glass-surface rounded-xl p-3.5">
              <p className="text-[11px] text-slate-400">
                {isFr ? "Jetons économisés" : "Tokens Saved"}
              </p>
              <p className="mt-1 font-mono text-xl font-semibold text-amber-200 tabular-nums">
                {snapshot?.totalSavedTokens ?? 0}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                {snapshot?.totalOptimizedTokens ?? 0} {isFr ? "envoyés" : "sent"}
              </p>
            </div>

            <div className="glass-surface rounded-xl p-3.5">
              <p className="text-[11px] text-slate-400">
                {isFr ? "Taux de cache" : "Cache Hit Rate"}
              </p>
              <p className="mt-1 font-mono text-xl font-semibold text-sky-200 tabular-nums">
                {snapshot?.cacheHitRate ?? 0}%
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                {snapshot?.semanticCacheHits ?? 0}{" "}
                {isFr ? "sémantiques" : "semantic hits"}
              </p>
            </div>

            <div className="glass-surface rounded-xl p-3.5">
              <p className="text-[11px] text-slate-400">
                {isFr ? "Latence moyenne" : "Avg Latency"}
              </p>
              <p className="mt-1 font-mono text-xl font-semibold text-slate-100 tabular-nums">
                {snapshot?.avgLatencyMs ?? 0} ms
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                {isFr ? "Dernière :" : "Last:"} {snapshot?.lastLatencyMs ?? 0} ms
              </p>
            </div>

            <div className="glass-surface rounded-xl p-3.5">
              <p className="text-[11px] text-slate-400">
                {isFr ? "Mémoires & Sécurité" : "Memory & Privacy"}
              </p>
              <p className="mt-1 font-mono text-xl font-semibold text-slate-100 tabular-nums">
                {snapshot?.memoryCount ?? 0}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                {snapshot?.privacyRedactions ?? 0}{" "}
                {isFr ? "masquages" : "redactions"}
              </p>
            </div>
          </div>

          {/* Model & Cache Routing Breakdown */}
          <div className="border-t border-white/[0.08] pt-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-slate-200">
                {isFr ? "Routage des modèles" : "Model & Fast-Path Routing"}
              </h3>
              <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                {cacheSize} {isFr ? "entrées en cache" : "cached entries"}
              </span>
            </div>

            {modelEntries.length === 0 ? (
              <p className="text-xs text-slate-500">
                {isFr
                  ? "Envoyez une commande pour voir la répartition des modèles."
                  : "Send a command to inspect live model and cache routing."}
              </p>
            ) : (
              <div className="divide-y divide-white/[0.06] border border-white/[0.08] rounded-xl bg-[#070A10]/60">
                {modelEntries.map(([model, count]) => (
                  <div
                    key={model}
                    className="flex items-center justify-between px-3.5 py-2.5 text-xs"
                  >
                    <span className="font-mono text-slate-200 truncate">{model}</span>
                    <span className="font-mono text-amber-200 tabular-nums">
                      {count}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div className="flex justify-end">
              <GlassButton
                variant="secondary"
                size="sm"
                onClick={() => void handleClearCache()}
                disabled={clearing || cacheSize === 0}
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{isFr ? "Vider le cache" : "Clear Safe Cache"}</span>
              </GlassButton>
            </div>
          </div>

          {/* Recent Task Checkpoints */}
          {snapshot && snapshot.recentCheckpoints.length > 0 && (
            <div className="border-t border-white/[0.08] pt-5 space-y-3">
              <h3 className="text-xs font-semibold text-slate-200">
                {isFr ? "Points de contrôle" : "Task Checkpoints"}
              </h3>
              <div className="divide-y divide-white/[0.06] border border-white/[0.08] rounded-xl bg-[#070A10]/60">
                {snapshot.recentCheckpoints.slice(0, 5).map((cp) => (
                  <div key={cp.id} className="px-3.5 py-2.5 space-y-0.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-200 truncate">
                        {cp.taskType} · {cp.stage}
                      </span>
                      <span className="text-[11px] text-sky-200 capitalize shrink-0">
                        {cp.status}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 truncate">{cp.detail}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Recent Audit Trail */}
          <div className="border-t border-white/[0.08] pt-5 space-y-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-3.5 w-3.5 text-amber-300" />
              <h3 className="text-xs font-semibold text-slate-200">
                {isFr ? "Journal d'exécution" : "Recent Execution Audit"}
              </h3>
            </div>

            {!snapshot || snapshot.recentAudit.length === 0 ? (
              <p className="text-xs text-slate-500">
                {isFr
                  ? "Aucune action enregistrée dans cette session."
                  : "No orchestrated turns recorded yet in this session."}
              </p>
            ) : (
              <div className="divide-y divide-white/[0.06] border border-white/[0.08] rounded-xl bg-[#070A10]/60">
                {snapshot.recentAudit.slice(0, 8).map((item) => (
                  <div key={item.id} className="px-3.5 py-2.5 space-y-1 text-xs">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-mono text-slate-300 truncate">
                        {item.category} · {item.model}
                      </span>
                      <span className="font-mono text-slate-400 tabular-nums shrink-0">
                        {item.latencyMs} ms
                      </span>
                    </div>
                    <p className="text-slate-400 line-clamp-1">{item.summary}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}
