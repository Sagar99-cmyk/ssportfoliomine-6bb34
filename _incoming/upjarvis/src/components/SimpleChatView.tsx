import { FormEvent, RefObject } from "react";
import {
  Activity,
  ArrowUp,
  History,
  Phone,
  RotateCcw,
  ShieldAlert,
} from "lucide-react";
import { OrbPaletteMode } from "./GoldenSandCircle3D";
import { VoiceOrb } from "./VoiceOrb";
import { ActionCards } from "./ActionCards";
import { GlassButton } from "./ui/GlassButton";
import { MarkdownRenderer } from "./ui/MarkdownRenderer";
import { ActiveTab, ChatMessage } from "../types/jarvis";

interface SimpleChatViewProps {
  messages: ChatMessage[];
  inputValue: string;
  onChangeInput: (val: string) => void;
  onSubmitCommand: (text: string, confirmSensitive?: boolean) => void;
  onApproveConfirmation: (messageId: string, command: string) => void;
  onDismissConfirmation: (messageId: string) => void;
  voiceStatus: "idle" | "listening" | "processing" | "speaking";
  onToggleListen: () => void;
  statusNotice: string | null;
  language: "en" | "fr";
  paletteMode: OrbPaletteMode;
  quickCommands: string[];
  isCallOpen: boolean;
  onSwitchToLiveCall: () => void;
  onOpenHistory: () => void;
  onOpenEfficiency: () => void;
  onClearSession: () => void;
  onNavigateTab: (tab: ActiveTab) => void;
  onCopySuccess: (label: string) => void;
  messagesEndRef: RefObject<HTMLDivElement | null>;
}

export function SimpleChatView({
  messages,
  inputValue,
  onChangeInput,
  onSubmitCommand,
  onApproveConfirmation,
  onDismissConfirmation,
  voiceStatus,
  onToggleListen,
  statusNotice,
  language,
  paletteMode,
  quickCommands,
  isCallOpen,
  onSwitchToLiveCall,
  onOpenHistory,
  onOpenEfficiency,
  onClearSession,
  onNavigateTab,
  onCopySuccess,
  messagesEndRef,
}: SimpleChatViewProps) {
  const isFr = language === "fr";
  const isSapphire = paletteMode === "sapphire";

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!inputValue.trim() || voiceStatus === "processing") return;
    onSubmitCommand(inputValue);
  };

  const statusLabel =
    voiceStatus === "processing"
      ? isFr
        ? "Traitement en cours"
        : "Thinking"
      : voiceStatus === "speaking"
        ? isFr
          ? "Lecture vocale"
          : "Speaking"
        : voiceStatus === "listening"
          ? isFr
            ? "À l'écoute"
            : "Listening"
          : isFr
            ? "Conversation simple · FR / EN"
            : "Simple Chat · Bilingual EN / FR";

  return (
    <div className="flex flex-1 flex-col min-h-0 overflow-hidden">
      {/* Compact Top Chat Toolbar */}
      <div className="shrink-0 border-b border-white/[0.07] bg-[#090D16]/72 px-4 sm:px-8 py-3">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 text-xs min-w-0">
            <span className="font-display text-sm font-semibold text-white whitespace-nowrap">
              {isFr ? "Discussion Jarvis" : "Simple Chat"}
            </span>
            <span aria-hidden="true" className="text-slate-600">
              ·
            </span>
            <span className="text-slate-400 truncate">{statusLabel}</span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <GlassButton
              variant="ghost"
              size="sm"
              onClick={onOpenEfficiency}
              tooltip={isFr ? "Moniteur d'efficacité" : "Open efficiency monitor"}
            >
              <Activity className="h-3.5 w-3.5 text-sky-300" />
              <span className="hidden sm:inline">
                {isFr ? "Efficacité" : "Efficiency"}
              </span>
            </GlassButton>

            <GlassButton
              variant="secondary"
              size="sm"
              onClick={onOpenHistory}
              tooltip={isFr ? "Historique complet" : "Conversation history"}
            >
              <History className="h-3.5 w-3.5 text-amber-200" />
              <span>
                <span className="hidden sm:inline">
                  {isFr ? "Historique" : "History"} ·{" "}
                </span>
                <span className="font-mono tabular-nums">{messages.length}</span>
              </span>
            </GlassButton>

            <GlassButton
              variant="ghost"
              size="sm"
              onClick={onClearSession}
              tooltip={isFr ? "Nouvelle discussion" : "Clear chat"}
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </GlassButton>

            <GlassButton
              variant="secondary"
              size="sm"
              onClick={onSwitchToLiveCall}
              className={
                isSapphire
                  ? "border-sky-300/40 bg-sky-500/14 text-sky-100 hover:border-sky-300/70"
                  : ""
              }
              tooltip={isFr ? "Passer à l'appel vocal 3D" : "Switch to 3D Live Call"}
            >
              <Phone className="h-3.5 w-3.5 text-sky-300" />
              <span>{isFr ? "Appel 3D" : "Live Call"}</span>
            </GlassButton>
          </div>
        </div>
      </div>

      {/* Scrollable Message Thread */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-8 py-6">
        <div className="mx-auto max-w-3xl space-y-5">
          {messages.map((msg) => {
            const isUser = msg.role === "user";
            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isUser ? "items-end" : "items-start"}`}
              >
                <div className="mb-1.5 flex items-center gap-2 text-xs text-slate-500 tabular-nums">
                  <span>{isUser ? (isFr ? "Vous" : "You") : "Jarvis"}</span>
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
                  className={`max-w-[94%] sm:max-w-[88%] rounded-2xl px-4 py-3.5 text-[15px] leading-relaxed ${
                    isUser
                      ? "glass-surface-gold text-amber-50 font-medium"
                      : msg.error
                        ? "border border-rose-400/40 bg-rose-500/12 text-rose-200"
                        : "glass-surface text-slate-100"
                  }`}
                >
                  <MarkdownRenderer content={msg.text} />

                  {msg.requiresConfirmation &&
                    msg.pendingCommand &&
                    !msg.confirmationHandled && (
                      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-white/[0.08] pt-3">
                        <span className="inline-flex items-center gap-1.5 text-xs text-amber-200 mr-auto">
                          <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                          <span>
                            {isFr
                              ? "Confirmation requise"
                              : "Approval required"}
                          </span>
                        </span>
                        <GlassButton
                          variant="ghost"
                          size="sm"
                          onClick={() => onDismissConfirmation(msg.id)}
                        >
                          {isFr ? "Annuler" : "Cancel"}
                        </GlassButton>
                        <GlassButton
                          variant="primary"
                          size="sm"
                          onClick={() =>
                            onApproveConfirmation(msg.id, msg.pendingCommand!)
                          }
                        >
                          {isFr ? "Confirmer" : "Approve & Run"}
                        </GlassButton>
                      </div>
                    )}
                </div>

                {!isUser && (msg.actions?.length || msg.screenshotUrl) && (
                  <div className="w-full max-w-[94%] sm:max-w-[88%]">
                    <ActionCards
                      actions={msg.actions ?? []}
                      screenshotUrl={msg.screenshotUrl}
                      language={msg.language}
                      onNavigateTab={onNavigateTab}
                      onCopySuccess={onCopySuccess}
                    />
                  </div>
                )}
              </div>
            );
          })}

          {messages.length <= 1 && (
            <div className="pt-2 space-y-2.5">
              <p className="text-xs font-medium text-slate-400">
                {isFr ? "Suggestions rapides" : "Suggested prompts"}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {quickCommands.slice(0, 4).map((cmd) => (
                  <button
                    key={cmd}
                    type="button"
                    onClick={() => onSubmitCommand(cmd)}
                    className="glass-surface rounded-xl px-3.5 py-2.5 text-left text-xs text-slate-300 hover:border-amber-200/35 hover:text-amber-50 transition-all truncate"
                    title={cmd}
                  >
                    {cmd}
                  </button>
                ))}
              </div>
            </div>
          )}

          {voiceStatus === "processing" && (
            <div className="glass-surface inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs text-amber-200/90">
              <span>
                {isFr
                  ? "Jarvis analyse et optimise la réponse..."
                  : "Jarvis is processing your request..."}
              </span>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* Anchored Simple Chat Composer */}
      <div className="glass-overlay-blur shrink-0 border-t border-white/[0.08] bg-[#090D16]/88 px-4 sm:px-8 py-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
        <div className="mx-auto max-w-3xl space-y-2">
          {statusNotice && (
            <p className="text-xs text-amber-200">{statusNotice}</p>
          )}
          <form onSubmit={handleSubmit} className="flex items-center gap-3">
            {!isCallOpen && (
              <VoiceOrb
                status={voiceStatus}
                onToggleListen={onToggleListen}
                language={language}
                paletteMode={paletteMode}
              />
            )}

            <input
              type="text"
              value={inputValue}
              onChange={(e) => onChangeInput(e.target.value)}
              placeholder={
                isCallOpen
                  ? isFr
                    ? "Envoyer un message texte pendant l'appel..."
                    : "Send a text message during the active call..."
                  : voiceStatus === "listening"
                    ? isFr
                      ? "Écoute en cours..."
                      : "Listening..."
                    : isFr
                      ? "Posez une question ou donnez une instruction..."
                      : "Message Jarvis or tap the microphone..."
              }
              className="glass-input h-11 flex-1 rounded-xl px-4 text-sm text-slate-100 placeholder:text-slate-500"
            />

            <GlassButton
              type="submit"
              variant="primary"
              size="lg"
              loading={voiceStatus === "processing"}
              disabled={!inputValue.trim() || voiceStatus === "processing"}
              aria-label="Send message"
            >
              <span className="hidden sm:inline">
                {isFr ? "Envoyer" : "Send"}
              </span>
              <ArrowUp className="h-4 w-4" />
            </GlassButton>
          </form>
        </div>
      </div>
    </div>
  );
}
