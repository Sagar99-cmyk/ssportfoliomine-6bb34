import React, { useState } from 'react';
import {
  X,
  Cpu,
  Mic2,
  SlidersHorizontal,
  Smile,
  MessagesSquare,
  History,
  Palette,
  Wrench,
  RotateCcw,
  Check,
  Volume2,
  Trash2,
} from 'lucide-react';
import { AiSettings, GEMINI_VOICES, SKILL_OPTIONS } from '../../services/aiSettings';
import { ProviderState, OPENROUTER_MODELS, INFRA_PROVIDERS } from '../../services/adminAiService';

interface AdminChatSettingsProps {
  settings: AiSettings;
  onChange: (patch: Partial<AiSettings>) => void;
  onReset: () => void;
  onClose: () => void;
  providers: ProviderState[];
  voices: { id: string; name: string }[];
  isDark: boolean;
  onResetProviders: () => void;
  onClearCurrent: () => void;
  hasCurrentMessages: boolean;
}

type SectionKey =
  | 'models'
  | 'voice'
  | 'speech'
  | 'emotion'
  | 'conversation'
  | 'memory'
  | 'interface'
  | 'advanced';

const SECTIONS: { key: SectionKey; label: string; icon: React.ReactNode }[] = [
  { key: 'models', label: 'AI Models & Providers', icon: <Cpu className="w-4 h-4" /> },
  { key: 'voice', label: 'Voice & Language', icon: <Mic2 className="w-4 h-4" /> },
  { key: 'speech', label: 'Speech Configuration', icon: <SlidersHorizontal className="w-4 h-4" /> },
  { key: 'emotion', label: 'Automatic Emotion Detection', icon: <Smile className="w-4 h-4" /> },
  { key: 'conversation', label: 'Conversation Behaviour', icon: <MessagesSquare className="w-4 h-4" /> },
  { key: 'memory', label: 'Chat History & Memory', icon: <History className="w-4 h-4" /> },
  { key: 'interface', label: 'Interface & Animations', icon: <Palette className="w-4 h-4" /> },
  { key: 'advanced', label: 'Advanced Configuration', icon: <Wrench className="w-4 h-4" /> },
];

const Row: React.FC<{ label: string; hint?: string; children: React.ReactNode }> = ({
  label,
  hint,
  children,
}) => (
  <div className="flex items-center justify-between gap-3 py-2.5">
    <div className="min-w-0">
      <p className="text-xs font-semibold text-current">{label}</p>
      {hint && <p className="text-[10px] opacity-60 leading-snug mt-0.5">{hint}</p>}
    </div>
    <div className="shrink-0">{children}</div>
  </div>
);

const Toggle: React.FC<{
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
  isDark: boolean;
}> = ({ checked, onChange, label, isDark }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    onClick={() => onChange(!checked)}
    className={`relative w-10 h-[22px] rounded-full transition-colors cursor-pointer border ${
      checked
        ? 'bg-cyan-500 border-cyan-400'
        : isDark
          ? 'bg-white/10 border-white/15'
          : 'bg-slate-300 border-slate-300'
    }`}
  >
    <span
      className={`absolute top-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-white shadow transition-all ${
        checked ? 'left-[21px]' : 'left-[3px]'
      }`}
    />
  </button>
);

const selectClass = (isDark: boolean) =>
  `h-8 max-w-[190px] text-xs rounded-lg px-2 border outline-none cursor-pointer ${
    isDark
      ? 'bg-slate-900/80 text-slate-100 border-white/15 focus:border-cyan-400/60'
      : 'bg-white text-slate-800 border-slate-300 focus:border-cyan-500'
  }`;

const numberInputClass = (isDark: boolean) =>
  `h-8 w-20 text-xs rounded-lg px-2 border outline-none ${
    isDark
      ? 'bg-slate-900/80 text-slate-100 border-white/15 focus:border-cyan-400/60'
      : 'bg-white text-slate-800 border-slate-300 focus:border-cyan-500'
  }`;

export const AdminChatSettings: React.FC<AdminChatSettingsProps> = ({
  settings,
  onChange,
  onReset,
  onClose,
  providers,
  voices,
  isDark,
  onResetProviders,
  onClearCurrent,
  hasCurrentMessages,
}) => {
  const [open, setOpen] = useState<SectionKey[]>(['models']);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  const toggleSection = (key: SectionKey) => {
    setOpen((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  };

  const subtle = isDark ? 'text-slate-400' : 'text-slate-600';
  const divider = isDark ? 'divide-white/10' : 'divide-slate-200';
  const sectionCard = isDark
    ? 'bg-white/[0.03] border-white/10'
    : 'bg-white/80 border-slate-200';

  const voiceOptions =
    voices.length > 0
      ? voices
      : GEMINI_VOICES.map((voice) => ({ id: voice.id, name: `${voice.name} (Gemini TTS)` }));

  return (
    <div
      className={`absolute inset-0 z-40 flex flex-col overflow-hidden backdrop-blur-2xl ${
        isDark ? 'bg-[#050a14]/97 text-slate-100' : 'bg-slate-50/98 text-slate-900'
      }`}
      role="dialog"
      aria-label="JARVIS settings"
    >
      <div
        className={`flex items-center justify-between gap-3 px-4 py-3 border-b shrink-0 ${
          isDark ? 'border-white/10' : 'border-slate-200'
        }`}
      >
        <div className="min-w-0">
          <h3 className="text-sm font-bold flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-cyan-400" />
            JARVIS Settings
          </h3>
          <p className={`text-[11px] mt-0.5 ${subtle}`}>
            Every model, voice, emotion, memory and interface option in one place.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className={`w-8 h-8 rounded-xl grid place-items-center border transition-colors cursor-pointer ${
            isDark
              ? 'bg-white/5 hover:bg-white/10 border-white/10 text-slate-300'
              : 'bg-white hover:bg-slate-100 border-slate-200 text-slate-600'
          }`}
          aria-label="Close settings"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-2">
        {SECTIONS.map((section) => {
          const isOpen = open.includes(section.key);
          return (
            <div key={section.key} className={`rounded-xl border overflow-hidden ${sectionCard}`}>
              <button
                type="button"
                onClick={() => toggleSection(section.key)}
                aria-expanded={isOpen}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 text-left cursor-pointer ${
                  isDark ? 'hover:bg-white/[0.04]' : 'hover:bg-slate-100/70'
                }`}
              >
                <span className="flex items-center gap-2 text-xs font-semibold">
                  <span className="text-cyan-400">{section.icon}</span>
                  {section.label}
                </span>
                <span className={`text-[10px] transition-transform ${isOpen ? 'rotate-180' : ''}`}>▾</span>
              </button>

              {isOpen && (
                <div className={`px-3 pb-2 divide-y ${divider}`}>
                  {section.key === 'models' && (
                    <>
                      <Row label="Provider" hint="Auto keeps the N-1 key rotation active.">
                        <select
                          value={settings.preferredProvider}
                          onChange={(e) => onChange({ preferredProvider: e.target.value as AiSettings['preferredProvider'] })}
                          className={selectClass(isDark)}
                        >
                          <option value="auto">Auto (N-1 rotation)</option>
                          {providers.map((provider) => (
                            <option key={provider.id} value={provider.id}>
                              {provider.name} · {provider.status}
                            </option>
                          ))}
                        </select>
                      </Row>
                      <Row label="Model">
                        <select
                          value={settings.model}
                          onChange={(e) => onChange({ model: e.target.value })}
                          className={selectClass(isDark)}
                        >
                          {OPENROUTER_MODELS.map((model) => (
                            <option key={model.id} value={model.id}>
                              {model.label}
                            </option>
                          ))}
                        </select>
                      </Row>
                      <Row label="Infrastructure route" hint="Optional upstream preference for OpenRouter.">
                        <select
                          value={settings.infraProvider}
                          onChange={(e) => onChange({ infraProvider: e.target.value })}
                          className={selectClass(isDark)}
                        >
                          {INFRA_PROVIDERS.map((provider) => (
                            <option key={provider.id} value={provider.id}>
                              {provider.label}
                            </option>
                          ))}
                        </select>
                      </Row>
                      <Row label="Allow paid fallback" hint="Free-first stays on. Paid models are never used unless you enable this.">
                        <Toggle
                          checked={settings.allowPaidFallback}
                          onChange={(value) => onChange({ allowPaidFallback: value })}
                          label="Allow paid fallback"
                          isDark={isDark}
                        />
                      </Row>
                      <div className="py-2">
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <span className={`text-[10px] font-mono ${subtle}`}>Provider health</span>
                          <button
                            type="button"
                            onClick={onResetProviders}
                            className="text-[10px] text-cyan-400 hover:text-cyan-300 font-semibold cursor-pointer"
                          >
                            Reset quotas
                          </button>
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {providers.length === 0 && (
                            <span className={`text-[10px] ${subtle}`}>No providers configured.</span>
                          )}
                          {providers.map((provider) => (
                            <span
                              key={provider.id}
                              className={`px-2 py-0.5 rounded-full border text-[10px] ${
                                provider.status === 'ready'
                                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                  : provider.status === 'cooldown'
                                    ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                                    : 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                              }`}
                            >
                              {provider.name}: {provider.status}
                            </span>
                          ))}
                        </div>
                      </div>
                    </>
                  )}

                  {section.key === 'voice' && (
                    <>
                      <Row label="Voice engine" hint="The uploaded Inworld voice clone is the default; Gemini, Sarvam and browser voices remain available.">
                        <select
                          value={settings.voiceEngine}
                          onChange={(e) => onChange({ voiceEngine: e.target.value as AiSettings['voiceEngine'] })}
                          className={selectClass(isDark)}
                        >
                          <option value="auto">Auto fallback</option>
                          <option value="gemini">Gemini TTS</option>
                          <option value="inworld">Inworld TTS-2</option>
                          <option value="sarvam">Sarvam Bulbul v2</option>
                          <option value="browser">Browser voice</option>
                        </select>
                      </Row>
                      <Row label="Voice" hint="Gemini, Inworld and Sarvam voices are all available.">
                        <select
                          value={settings.selectedVoice}
                          onChange={(e) => onChange({ selectedVoice: e.target.value })}
                          className={selectClass(isDark)}
                        >
                          {voiceOptions.map((voice) => (
                            <option key={voice.id} value={voice.id}>
                              {voice.name}
                            </option>
                          ))}
                        </select>
                      </Row>
                      <Row label="Language">
                        <select
                          value={settings.language}
                          onChange={(e) => onChange({ language: e.target.value as AiSettings['language'] })}
                          className={selectClass(isDark)}
                        >
                          <option value="AUTO">Auto detect</option>
                          <option value="en-US">English (US)</option>
                          <option value="hi-IN">Hindi (India)</option>
                        </select>
                      </Row>
                      <Row label="Speak replies automatically" hint="Read every assistant reply aloud.">
                        <Toggle
                          checked={settings.autoSpeak}
                          onChange={(value) => onChange({ autoSpeak: value })}
                          label="Speak replies automatically"
                          isDark={isDark}
                        />
                      </Row>
                      <Row label="Hands-free listening" hint="Return to listening after JARVIS finishes speaking.">
                        <Toggle
                          checked={settings.autoListen}
                          onChange={(value) => onChange({ autoListen: value })}
                          label="Hands-free listening"
                          isDark={isDark}
                        />
                      </Row>
                    </>
                  )}

                  {section.key === 'speech' && (
                    <>
                      <Row label="Speaking rate" hint={`${settings.speechRate.toFixed(2)}x`}>
                        <input
                          type="range"
                          min={0.7}
                          max={1.4}
                          step={0.05}
                          value={settings.speechRate}
                          onChange={(e) => onChange({ speechRate: Number(e.target.value) })}
                          className="w-32 accent-cyan-500 cursor-pointer"
                          aria-label="Speaking rate"
                        />
                      </Row>
                      <Row label="Pitch" hint={`${settings.pitch.toFixed(2)} (browser voice)`}>
                        <input
                          type="range"
                          min={0.7}
                          max={1.3}
                          step={0.05}
                          value={settings.pitch}
                          onChange={(e) => onChange({ pitch: Number(e.target.value) })}
                          className="w-32 accent-cyan-500 cursor-pointer"
                          aria-label="Pitch"
                        />
                      </Row>
                      <Row label="Volume" hint={`${Math.round(settings.volume * 100)}%`}>
                        <div className="flex items-center gap-2">
                          <Volume2 className={`w-3.5 h-3.5 ${subtle}`} />
                          <input
                            type="range"
                            min={0}
                            max={1}
                            step={0.05}
                            value={settings.volume}
                            onChange={(e) => onChange({ volume: Number(e.target.value) })}
                            className="w-28 accent-cyan-500 cursor-pointer"
                            aria-label="Volume"
                          />
                        </div>
                      </Row>
                      <Row label="Response length">
                        <select
                          value={settings.responseLength}
                          onChange={(e) =>
                            onChange({ responseLength: e.target.value as AiSettings['responseLength'] })
                          }
                          className={selectClass(isDark)}
                        >
                          <option value="concise">Concise</option>
                          <option value="balanced">Balanced</option>
                          <option value="detailed">Detailed</option>
                        </select>
                      </Row>
                    </>
                  )}

                  {section.key === 'emotion' && (
                    <>
                      <Row label="Automatic emotion detection" hint="Match delivery to the meaning of each reply.">
                        <Toggle
                          checked={settings.autoEmotion}
                          onChange={(value) => onChange({ autoEmotion: value })}
                          label="Automatic emotion detection"
                          isDark={isDark}
                        />
                      </Row>
                      <Row label="AI contextual analysis" hint="Use Gemini for a more nuanced emotion read.">
                        <Toggle
                          checked={settings.aiEmotion}
                          onChange={(value) => onChange({ aiEmotion: value })}
                          label="AI contextual analysis"
                          isDark={isDark}
                        />
                      </Row>
                      <Row label="Emotion intensity" hint={`${Math.round(settings.emotionIntensity * 100)}%`}>
                        <input
                          type="range"
                          min={0.2}
                          max={1}
                          step={0.05}
                          value={settings.emotionIntensity}
                          onChange={(e) => onChange({ emotionIntensity: Number(e.target.value) })}
                          className="w-32 accent-cyan-500 cursor-pointer"
                          aria-label="Emotion intensity"
                        />
                      </Row>
                      <p className={`text-[10px] leading-relaxed py-2 ${subtle}`}>
                        Emotion tags never appear in messages, history or speech. Replies default to neutral and only
                        change when the meaning clearly supports it.
                      </p>
                    </>
                  )}

                  {section.key === 'conversation' && (
                    <>
                      <Row label="Quick prompt chips">
                        <Toggle
                          checked={settings.quickPrompts}
                          onChange={(value) => onChange({ quickPrompts: value })}
                          label="Quick prompt chips"
                          isDark={isDark}
                        />
                      </Row>
                      <Row label="Auto-scroll new messages">
                        <Toggle
                          checked={settings.autoScroll}
                          onChange={(value) => onChange({ autoScroll: value })}
                          label="Auto-scroll new messages"
                          isDark={isDark}
                        />
                      </Row>
                      <Row label="Show timestamps">
                        <Toggle
                          checked={settings.showTimestamps}
                          onChange={(value) => onChange({ showTimestamps: value })}
                          label="Show timestamps"
                          isDark={isDark}
                        />
                      </Row>
                      <Row label="Compact message layout">
                        <Toggle
                          checked={settings.compactMessages}
                          onChange={(value) => onChange({ compactMessages: value })}
                          label="Compact message layout"
                          isDark={isDark}
                        />
                      </Row>
                      <Row label="Automatic web research" hint="Search the live web when a question needs current information, with citations.">
                        <Toggle
                          checked={settings.autoResearch}
                          onChange={(value) => onChange({ autoResearch: value })}
                          label="Automatic web research"
                          isDark={isDark}
                        />
                      </Row>
                      <Row label="Long-term memory" hint="Retrieve and save durable facts across sessions in MySQL.">
                        <Toggle
                          checked={settings.memoryEnabled}
                          onChange={(value) => onChange({ memoryEnabled: value })}
                          label="Long-term memory"
                          isDark={isDark}
                        />
                      </Row>
                      <Row label="Active skill" hint="Specialised instructions and tools for this conversation.">
                        <select
                          value={settings.activeSkill}
                          onChange={(e) => onChange({ activeSkill: e.target.value })}
                          className={selectClass(isDark)}
                        >
                          {SKILL_OPTIONS.map((skill) => (
                            <option key={skill.slug} value={skill.slug}>
                              {skill.name}
                            </option>
                          ))}
                        </select>
                      </Row>
                    </>
                  )}

                  {section.key === 'memory' && (
                    <>
                      <Row label="Auto-save sessions" hint="Keep conversations after you close the panel.">
                        <Toggle
                          checked={settings.autoSaveSessions}
                          onChange={(value) => onChange({ autoSaveSessions: value })}
                          label="Auto-save sessions"
                          isDark={isDark}
                        />
                      </Row>
                      <Row label="Retention (days)" hint="0 keeps sessions forever.">
                        <input
                          type="number"
                          min={0}
                          max={3650}
                          value={settings.retentionDays}
                          onChange={(e) => onChange({ retentionDays: Number(e.target.value) })}
                          className={numberInputClass(isDark)}
                          aria-label="Retention days"
                        />
                      </Row>
                      <p className={`text-[10px] leading-relaxed py-2 ${subtle}`}>
                        Sessions are grouped by Today, Yesterday, Previous 7 days, Previous 30 days and Older. Use the
                        History button to search, restore or delete a conversation.
                      </p>
                      <div className="py-2">
                        <button
                          type="button"
                          disabled={!hasCurrentMessages}
                          onClick={() => {
                            if (!confirmClear) {
                              setConfirmClear(true);
                              return;
                            }
                            setConfirmClear(false);
                            onClearCurrent();
                          }}
                          className={`w-full h-8 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                            confirmClear
                              ? 'bg-rose-500 hover:bg-rose-400 text-white border-rose-400'
                              : 'bg-white/5 hover:bg-rose-500/15 text-rose-300 border-rose-500/30'
                          }`}
                        >
                          {confirmClear ? (
                            <>
                              <Check className="w-3.5 h-3.5" /> Confirm clear conversation
                            </>
                          ) : (
                            <>
                              <Trash2 className="w-3.5 h-3.5" /> Clear current conversation
                            </>
                          )}
                        </button>
                      </div>
                    </>
                  )}

                  {section.key === 'interface' && (
                    <>
                      <Row label="Chat theme" hint="Auto follows the admin panel theme.">
                        <select
                          value={settings.chatTheme}
                          onChange={(e) => onChange({ chatTheme: e.target.value as AiSettings['chatTheme'] })}
                          className={selectClass(isDark)}
                        >
                          <option value="auto">Auto</option>
                          <option value="dark">Dark</option>
                          <option value="light">Light</option>
                        </select>
                      </Row>
                      <Row label="Reduced motion" hint="Keeps the 3D orb calm and lowers animation cost.">
                        <Toggle
                          checked={settings.reducedMotion}
                          onChange={(value) => onChange({ reducedMotion: value })}
                          label="Reduced motion"
                          isDark={isDark}
                        />
                      </Row>
                      <Row label="Visualizer intensity" hint={`${Math.round(settings.visualizerIntensity * 100)}%`}>
                        <input
                          type="range"
                          min={0.35}
                          max={1.5}
                          step={0.05}
                          value={settings.visualizerIntensity}
                          onChange={(e) => onChange({ visualizerIntensity: Number(e.target.value) })}
                          className="w-32 accent-cyan-500 cursor-pointer"
                          aria-label="Visualizer intensity"
                        />
                      </Row>
                    </>
                  )}

                  {section.key === 'advanced' && (
                    <>
                      <Row label="Show diagnostics" hint="Engine, model and provider details under replies.">
                        <Toggle
                          checked={settings.showDiagnostics}
                          onChange={(value) => onChange({ showDiagnostics: value })}
                          label="Show diagnostics"
                          isDark={isDark}
                        />
                      </Row>
                      <Row label="Debug mode" hint="Log speech and emotion decisions to the console.">
                        <Toggle
                          checked={settings.debugMode}
                          onChange={(value) => onChange({ debugMode: value })}
                          label="Debug mode"
                          isDark={isDark}
                        />
                      </Row>
                      <div className="py-2">
                        <button
                          type="button"
                          onClick={() => {
                            if (!confirmReset) {
                              setConfirmReset(true);
                              return;
                            }
                            setConfirmReset(false);
                            onReset();
                          }}
                          className={`w-full h-8 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 border transition-colors cursor-pointer ${
                            confirmReset
                              ? 'bg-rose-500 hover:bg-rose-400 text-white border-rose-400'
                              : 'bg-white/5 hover:bg-rose-500/15 text-rose-300 border-rose-500/30'
                          }`}
                        >
                          {confirmReset ? (
                            <>
                              <Check className="w-3.5 h-3.5" /> Confirm reset to defaults
                            </>
                          ) : (
                            <>
                              <RotateCcw className="w-3.5 h-3.5" /> Reset settings (keeps history)
                            </>
                          )}
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div
        className={`px-4 py-2.5 border-t shrink-0 flex items-center justify-between gap-2 text-[10px] ${
          isDark ? 'border-white/10 text-slate-500' : 'border-slate-200 text-slate-500'
        }`}
      >
        <span>Changes save instantly.</span>
        <button
          type="button"
          onClick={onClose}
          className="h-7 px-3 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-[11px] font-semibold cursor-pointer"
        >
          Done
        </button>
      </div>
    </div>
  );
};

export default AdminChatSettings;
