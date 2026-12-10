import { useEffect, useMemo, useState } from "react";
import { History, RotateCcw, Search, X } from "lucide-react";
import { ActiveTab, ChatMessage } from "../types/jarvis";
import { ActionCards } from "./ActionCards";
import { GlassButton } from "./ui/GlassButton";
import { MarkdownRenderer } from "./ui/MarkdownRenderer";

interface HistoryDrawerProps {
  open: boolean;
  onClose: () => void;
  messages: ChatMessage[];
  language: "en" | "fr";
  onClearSession: () => void;
  onNavigateTab: (tab: ActiveTab) => void;
  onCopySuccess?: (label: string) => void;
}

export function HistoryDrawer({
  open,
  onClose,
  messages,
  language,
  onClearSession,
  onNavigateTab,
  onCopySuccess,
}: HistoryDrawerProps) {
  const [query, setQuery] = useState("");
  const isFr = language === "fr";

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return messages;
    return messages.filter((m) => m.text.toLowerCase().includes(q));
  }, [messages, query]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isFr ? "Historique de conversation" : "Conversation History"}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex justify-end bg-black/60 glass-overlay-blur"
    >
      <aside className="animate-drawer-in flex h-full w-full max-w-lg flex-col border-l border-white/[0.12] bg-[#090D16]/94 shadow-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] px-5 py-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <History className="h-4 w-4 text-amber-300 shrink-0" />
            <h2 className="font-display text-base font-semibold text-white truncate">
              {isFr ? "Historique de session" : "Conversation History"}
            </h2>
            <span className="text-xs text-slate-400 tabular-nums">
              · {messages.length}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <GlassButton
              variant="secondary"
              size="sm"
              onClick={() => {
                onClearSession();
                onClose();
              }}
              tooltip={isFr ? "Nouvelle session" : "Start fresh session"}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{isFr ? "Effacer" : "Clear"}</span>
            </GlassButton>
            <GlassButton
              variant="icon"
              size="icon"
              onClick={onClose}
              aria-label={isFr ? "Fermer l'historique" : "Close history"}
            >
              <X className="h-4 w-4" />
            </GlassButton>
          </div>
        </div>

        <div className="border-b border-white/[0.07] px-5 py-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                isFr ? "Filtrer l'historique..." : "Search past turns..."
              }
              className="glass-input h-9 w-full rounded-xl pl-9 pr-3 text-xs text-slate-100 placeholder:text-slate-500"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {filtered.length === 0 ? (
            <div className="glass-surface rounded-2xl p-8 text-center">
              <p className="text-sm font-medium text-slate-300">
                {isFr ? "Aucun message trouvé" : "No matching messages"}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {isFr
                  ? "Essayez un autre mot-clé ou démarrez une commande."
                  : "Try a different keyword or clear the search filter."}
              </p>
            </div>
          ) : (
            filtered.map((msg) => {
              const isUser = msg.role === "user";
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isUser ? "items-end" : "items-start"}`}
                >
                  <div className="mb-1 flex items-center gap-2 text-[11px] text-slate-500 tabular-nums">
                    <span>
                      {isUser ? (isFr ? "Vous" : "You") : "Jarvis"}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{msg.language.toUpperCase()}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {new Date(msg.timestamp).toLocaleTimeString(
                        isFr ? "fr-FR" : "en-US",
                        { hour: "2-digit", minute: "2-digit" }
                      )}
                    </span>
                  </div>

                  <div
                    className={`w-full rounded-2xl px-4 py-3 text-sm ${
                      isUser
                        ? "glass-surface-gold text-amber-50"
                        : msg.error
                          ? "border border-rose-400/35 bg-rose-500/10 text-rose-200"
                          : "glass-surface text-slate-100"
                    }`}
                  >
                    <MarkdownRenderer content={msg.text} />
                  </div>

                  {!isUser && (msg.actions?.length || msg.screenshotUrl) && (
                    <div className="w-full">
                      <ActionCards
                        actions={msg.actions ?? []}
                        screenshotUrl={msg.screenshotUrl}
                        language={msg.language}
                        onNavigateTab={(tab) => {
                          onNavigateTab(tab);
                          onClose();
                        }}
                        onCopySuccess={onCopySuccess}
                      />
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
}
