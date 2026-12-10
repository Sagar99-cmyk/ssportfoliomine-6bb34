import React, { useCallback, useRef, useState } from 'react';
import { Send, Loader2, RotateCcw, Bot, X, Volume2, VolumeX } from 'lucide-react';
import { api } from '../../services/api';
import { useTheme } from '../../context/ThemeContext';

interface AdminChatbotProps {
  isDark?: boolean;
  portfolioContext?: {
    projectsCount?: number;
    skillsCount?: number;
    unreadMessagesCount?: number;
    subscribersCount?: number;
    projects?: Array<{ id: string; title: string; category: string; featured?: boolean }>;
    skills?: Array<{ id: string; name: string; category: string; proficiencyLevel?: string }>;
    profileName?: string;
    profileTitle?: string;
    resumeUrl?: string;
    educationCount?: number;
    achievementsCount?: number;
    dbConnected?: boolean;
    messages?: Array<{ id: string; name: string; email: string; subject: string; read?: boolean }>;
  };
  onRefreshData?: () => Promise<void> | void;
  onNavigateTab?: (tab: string) => void;
}

interface ChatMessage {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  at: string;
}

export const AdminChatbot: React.FC<AdminChatbotProps> = ({
  isDark = true,
  portfolioContext,
  onRefreshData,
  onNavigateTab,
}) => {
  const { theme } = useTheme();
  const dark = isDark !== undefined ? isDark : theme === 'dark';

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      sender: 'assistant',
      text:
        "I'm JARVIS, Sagar's admin AI copilot. I can answer questions about the portfolio, skills, projects, inbox and database. Ask me anything, or use the tabs to manage data directly.",
      at: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<() => void>(() => {});

  useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSend = useCallback(
    async (text?: string) => {
      const message = (text || input).trim();
      if (!message || loading) return;
      setLoading(true);
      const userMsg: ChatMessage = {
        id: `u-${Date.now()}`,
        sender: 'user',
        text: message,
        at: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setMessages((prev) => [...prev, userMsg]);
      setInput('');

      const controller = new AbortController();
      abortRef.current = () => controller.abort();

      try {
        const res = await fetch('/api/admin/ai/chat', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(api.getAuthToken() ? { Authorization: `Bearer ${api.getAuthToken()}` } : {}),
          },
          body: JSON.stringify({
            messages: [
              { role: 'system', content: 'You are JARVIS, Sagar Singh admin AI copilot. Answer concisely about portfolio data.' },
              { role: 'user', content: message },
            ],
          }),
          signal: controller.signal,
        });

        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }

        const reader = res.body?.getReader();
        const decoder = new TextDecoder();
        let fullText = '';
        let buffer = '';

        if (!reader) {
          throw new Error('No response body');
        }

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed.startsWith('data:')) continue;
            const dataStr = trimmed.slice(5).trim();
            if (dataStr === '[DONE]') continue;
            try {
              const parsed = JSON.parse(dataStr);
              if (parsed?.error) throw new Error(String(parsed.error));
              const delta = parsed?.choices?.[0]?.delta?.content;
              if (delta) {
                fullText += delta;
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === 'streaming'
                      ? { ...m, text: fullText }
                      : m
                                                ),
                );
                if (!messages.find((m) => m.id === 'streaming')) {
                  setMessages((prev) => [
                    ...prev,
                    {
                      id: 'streaming',
                      sender: 'assistant',
                      text: '',
                      at: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                    },
                  ]);
                }
              }
            } catch {
              // ignore partial JSON chunks
            }
          }
        }

        // Finalize streaming message
        setMessages((prev) =>
          prev.map((m) =>
            m.id === 'streaming'
              ? { ...m, text: fullText || 'No response generated.' }
              : m
          ),
        );

        if (onRefreshData) {
          try {
            await onRefreshData();
          } catch {}
        }
      } catch (err: any) {
        setMessages((prev) => [
          ...prev,
          {
            id: `e-${Date.now()}`,
            sender: 'assistant',
            text: err.message || 'The AI assistant is unavailable right now.',
            at: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          },
        ]);
      } finally {
        setLoading(false);
      }
    },
    [input, loading, onRefreshData, messages],
  );

  const handleClear = useCallback(() => {
    setMessages([
      {
        id: 'welcome',
        sender: 'assistant',
        text: 'Chat cleared. Ask me anything about the admin portfolio data.',
        at: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    ]);
    setInput('');
  }, []);

  const surface = dark
    ? {
        panel: 'bg-slate-950 border border-white/10 text-slate-100',
        header: 'bg-slate-900/80 border-b border-white/10',
        bubble: 'bg-white/[0.05] border border-white/10',
        userBubble: 'bg-gradient-to-br from-cyan-500/20 to-indigo-600/25 text-white',
        input: 'bg-black/40 border border-white/10 text-white placeholder-white/50',
        btn: 'bg-white/5 border border-white/10 text-slate-300 hover:bg-white/10',
        send: 'from-cyan-500 to-indigo-600 text-white',
        text: 'text-slate-100',
        muted: 'text-slate-400',
      }
    : {
        panel: 'bg-white border border-slate-200 text-slate-900',
        header: 'bg-white border-b border-slate-200',
        bubble: 'bg-slate-50 border border-slate-200',
        userBubble: 'bg-indigo-600 text-white',
        input: 'bg-white border border-slate-300 text-slate-900 placeholder-slate-500',
        btn: 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-50',
        send: 'from-indigo-600 to-rose-600 text-white',
        text: 'text-slate-900',
        muted: 'text-slate-500',
      };

  return (
    <div
      className={`flex flex-col h-full rounded-2xl border backdrop-blur-md shadow-xl overflow-hidden transition-colors ${surface.panel}`}
    >
      {/* Header */}
      <div className={`px-4 py-3 flex items-center justify-between ${surface.header}`}>
        <div className="flex items-center gap-2">
          <Bot className="w-5 h-5 text-indigo-500" />
          <div>
            <h3 className={`text-sm font-bold ${dark ? 'text-white' : 'text-slate-900'}`}>Admin AI Copilot</h3>
            <p className={`text-[10px] ${surface.muted}`}>JARVIS · portfolio knowledge base</p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={handleClear}
            className="p-2 rounded-lg text-xs font-mono transition-colors cursor-pointer hover:bg-white/10"
            title="Clear chat"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          <button onClick={() => onNavigateTab?.('overview')} className="p-2 rounded-lg text-xs font-mono transition-colors cursor-pointer hover:bg-white/10">
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Context chip */}
      <div className="px-4 py-1 border-b border-white/5 flex items-center gap-2">
        <span className={`text-[9px] font-mono ${surface.muted}`}>
          {portfolioContext?.profileName || 'Sagar Singh'} ·
          {portfolioContext?.projectsCount ?? 0} projects ·
          {portfolioContext?.skillsCount ?? 0} skills ·
          {portfolioContext?.unreadMessagesCount ?? 0} unread
        </span>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {messages.map((m) => (
          <div
            key={m.id}
            className={`flex ${m.sender === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            <div
              className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                m.sender === 'user' ? surface.userBubble : surface.bubble
              }`}
            >
              {m.text}
              <div className="mt-1 pt-1 border-t border-white/10 flex justify-between gap-2 text-[9px]">
                <span className={surface.muted}>{m.sender === 'user' ? 'You' : 'JARVIS'}</span>
                <span className={surface.muted}>{m.at}</span>
              </div>
            </div>
          </div>
        ))}
        {loading && (
          <div className="flex justify-start">
            <div className="max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs {surface.bubble} flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-indigo-400" />
              <span className={surface.muted}>JARVIS is thinking…</span>
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Composer */}
      <div className="p-3 border-t border-white/10 flex gap-2">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && handleSend()}
          placeholder="Ask about projects, skills, inbox or database…"
          disabled={loading}
          className={`flex-1 rounded-xl px-3 py-2 text-sm ${surface.input} focus:outline-none focus:border-indigo-400`}
        />
        <button
          onClick={() => handleSend()}
          disabled={loading || !input.trim()}
          className={`px-4 py-2 rounded-xl font-semibold text-xs transition-all disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5 ${surface.send} shadow-md`}
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          <span className="hidden sm:inline">Send</span>
        </button>
      </div>
    </div>
  );
};
