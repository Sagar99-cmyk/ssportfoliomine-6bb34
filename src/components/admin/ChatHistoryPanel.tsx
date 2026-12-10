import React, { useMemo, useState } from 'react';
import { X, Plus, Search, Trash2, Download, MessageSquare, Check } from 'lucide-react';
import {
  ChatSession,
  groupSessions,
  searchSessions,
  latestUserPreview,
  formatSessionStamp,
} from '../../services/chatSessionStore';

interface ChatHistoryPanelProps {
  sessions: ChatSession[];
  activeSessionId: string | null;
  isDark: boolean;
  onSelect: (sessionId: string) => void;
  onNew: () => void;
  onDelete: (sessionId: string) => void;
  onExport: () => void;
  onClose: () => void;
}

export const ChatHistoryPanel: React.FC<ChatHistoryPanelProps> = ({
  sessions,
  activeSessionId,
  isDark,
  onSelect,
  onNew,
  onDelete,
  onExport,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);

  const filtered = useMemo(() => searchSessions(sessions, query), [sessions, query]);
  const groups = useMemo(() => groupSessions(filtered), [filtered]);

  const subtle = isDark ? 'text-slate-400' : 'text-slate-600';

  return (
    <div
      className={`absolute inset-0 z-40 flex flex-col overflow-hidden backdrop-blur-2xl ${
        isDark ? 'bg-[#050a14]/97 text-slate-100' : 'bg-slate-50/98 text-slate-900'
      }`}
      role="dialog"
      aria-label="Chat history"
    >
      <div
        className={`flex items-center justify-between gap-3 px-4 py-3 border-b shrink-0 ${
          isDark ? 'border-white/10' : 'border-slate-200'
        }`}
      >
        <div className="min-w-0">
          <h3 className="text-sm font-bold flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-cyan-400" />
            Chat History
          </h3>
          <p className={`text-[11px] mt-0.5 ${subtle}`}>
            {sessions.length} saved {sessions.length === 1 ? 'conversation' : 'conversations'}
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onExport}
            className={`w-8 h-8 rounded-xl grid place-items-center border transition-colors cursor-pointer ${
              isDark
                ? 'bg-white/5 hover:bg-white/10 border-white/10 text-slate-300'
                : 'bg-white hover:bg-slate-100 border-slate-200 text-slate-600'
            }`}
            title="Export history as JSON"
            aria-label="Export history"
          >
            <Download className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className={`w-8 h-8 rounded-xl grid place-items-center border transition-colors cursor-pointer ${
              isDark
                ? 'bg-white/5 hover:bg-white/10 border-white/10 text-slate-300'
                : 'bg-white hover:bg-slate-100 border-slate-200 text-slate-600'
            }`}
            aria-label="Close history"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="px-3 pt-3 shrink-0 space-y-2">
        <button
          type="button"
          onClick={onNew}
          className="w-full h-9 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
        >
          <Plus className="w-4 h-4" /> New conversation
        </button>
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-500 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search sessions and messages..."
            aria-label="Search chat history"
            className={`w-full h-8 pl-8 pr-8 rounded-lg text-xs border outline-none ${
              isDark
                ? 'bg-white/5 border-white/10 text-white placeholder-slate-500 focus:border-cyan-400/60'
                : 'bg-white border-slate-300 text-slate-900 placeholder-slate-400 focus:border-cyan-500'
            }`}
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white text-xs cursor-pointer"
              aria-label="Clear search"
            >
              ✕
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
        {groups.length === 0 && (
          <div className={`p-6 rounded-xl border border-dashed text-center ${isDark ? 'border-white/15' : 'border-slate-300'}`}>
            <MessageSquare className={`w-6 h-6 mx-auto mb-2 ${subtle}`} />
            <p className="text-xs font-semibold">{query ? 'No matching sessions' : 'No conversations yet'}</p>
            <p className={`text-[10px] mt-1 ${subtle}`}>
              {query ? 'Try a different search term.' : 'Start talking to JARVIS and it will appear here.'}
            </p>
          </div>
        )}

        {groups.map((group) => (
          <div key={group.key} className="space-y-1.5">
            <p className={`px-1 text-[10px] font-mono font-bold uppercase tracking-wider ${subtle}`}>
              {group.label}
            </p>
            {group.sessions.map((session) => {
              const isActive = session.id === activeSessionId;
              const isPending = pendingDelete === session.id;
              return (
                <div
                  key={session.id}
                  className={`group rounded-xl border px-2.5 py-2 transition-colors ${
                    isActive
                      ? isDark
                        ? 'bg-cyan-500/15 border-cyan-400/40'
                        : 'bg-cyan-50 border-cyan-300'
                      : isDark
                        ? 'bg-white/[0.03] border-white/10 hover:bg-white/[0.06]'
                        : 'bg-white border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-start gap-2">
                    <button
                      type="button"
                      onClick={() => onSelect(session.id)}
                      className="min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-xs font-semibold truncate">{session.title}</span>
                        {isActive && (
                          <span className="shrink-0 text-[9px] font-bold text-cyan-400 flex items-center gap-0.5">
                            <Check className="w-3 h-3" /> Active
                          </span>
                        )}
                      </div>
                      <p className={`text-[10px] truncate mt-0.5 ${subtle}`}>{latestUserPreview(session)}</p>
                      <p className={`text-[9px] mt-0.5 font-mono ${subtle}`}>
                        {formatSessionStamp(session.updatedAt)} · {session.messages.length} messages
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (isPending) {
                          onDelete(session.id);
                          setPendingDelete(null);
                        } else {
                          setPendingDelete(session.id);
                        }
                      }}
                      onBlur={() => setPendingDelete((prev) => (prev === session.id ? null : prev))}
                      className={`shrink-0 h-7 rounded-lg text-[10px] font-semibold flex items-center gap-1 px-1.5 border transition-colors cursor-pointer ${
                        isPending
                          ? 'bg-rose-600 text-white border-rose-500'
                          : isDark
                            ? 'bg-white/5 hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 border-white/10'
                            : 'bg-white hover:bg-rose-50 text-slate-500 hover:text-rose-600 border-slate-200'
                      }`}
                      title={isPending ? 'Click again to confirm deletion' : 'Delete conversation'}
                      aria-label={isPending ? 'Confirm delete conversation' : 'Delete conversation'}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      {isPending && <span>Confirm</span>}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ))}
      </div>

      <div className={`px-4 py-2.5 border-t shrink-0 text-[10px] ${isDark ? 'border-white/10 text-slate-500' : 'border-slate-200 text-slate-500'}`}>
        Deletion is permanent. Click the bin twice to confirm.
      </div>
    </div>
  );
};

export default ChatHistoryPanel;
