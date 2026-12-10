import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Send,
  Mic,
  Volume2,
  VolumeX,
  RefreshCw,
  Sparkles,
  Copy,
  Check,
  Square,
  Radio,
  CheckCircle2,
  AlertTriangle,
  Headphones,
  History,
  Settings2,
  Smile,
} from 'lucide-react';
import {
  ChatMessage,
  ProviderState,
  loadProviderStates,
  resetAllProviderStates,
  streamChatWithFallback,
} from '../../services/adminAiService';
import { api } from '../../services/api';
import {
  AiSettings,
  DEFAULT_AI_SETTINGS,
  FALLBACK_VOICES,
  loadAiSettings,
  saveAiSettings,
  resetAiSettings,
  resolveChatTheme,
} from '../../services/aiSettings';
import {
  SpeechMetadata,
  parseAssistantPayload,
  resolveSpeechMetadata,
  sanitizeForSpeech,
  getEmotionRateMultiplier,
  emotionLabel,
} from '../../services/emotionEngine';
import {
  ChatSession,
  ChatSessionMessage,
  WELCOME_TEXT,
  loadSessions,
  saveSessions,
  loadActiveSessionId,
  saveActiveSessionId,
  pruneSessions,
  createSession,
  createMessage,
  deriveSessionTitle,
  nowIso,
  downloadSessions,
} from '../../services/chatSessionStore';
import { VoiceOrbVisualizer, VoiceOrbState } from './VoiceOrbVisualizer';
import { AdminChatSettings } from './AdminChatSettings';
import { ChatHistoryPanel } from './ChatHistoryPanel';

const QUICK_PROMPTS = [
  'How is my portfolio looking today?',
  'Add skill Apache Spark in Big Data',
  'Open my Resume tab',
  'Summarize my unread inbox messages',
];

interface AdminChatbotProps {
  isDark?: boolean;
  portfolioContext?: {
    projectsCount: number;
    skillsCount: number;
    unreadMessagesCount: number;
    subscribersCount: number;
    projects?: { id: string; title: string; category: string; featured?: boolean }[];
    skills?: { id: string; name: string; category: string; proficiencyLevel?: string }[];
    profileName?: string;
    profileTitle?: string;
    resumeUrl?: string;
    educationCount?: number;
    achievementsCount?: number;
    dbConnected?: boolean;
    messages?: { id: string; name: string; email: string; subject: string; read?: boolean }[];
  };
  onRefreshData?: () => Promise<void> | void;
  onNavigateTab?: (tab: string) => void;
}

const ENGINE_LABELS: Record<string, string> = {
  gemini: 'Gemini TTS',
  inworld: 'Inworld TTS-2',
  sarvam: 'Sarvam Bulbul v3',
  cartesia: 'Cartesia TTS-Sonic',
  elevenlabs: 'ElevenLabs',
  browser: 'Browser voice',
};

function getSpeechRecognition(): any {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const w = window as any;
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export const AdminChatbot: React.FC<AdminChatbotProps> = ({
  isDark = true,
  portfolioContext,
  onRefreshData,
  onNavigateTab,
}) => {
  const [settings, setSettings] = useState<AiSettings>(() => loadAiSettings());
  const chatIsDark = resolveChatTheme(settings.chatTheme, isDark);

  const [sessions, setSessions] = useState<ChatSession[]>(() => {
    const loaded = loadSessions();
    return pruneSessions(loaded, loadAiSettings().retentionDays);
  });
  const [activeSessionId, setActiveSessionId] = useState<string | null>(() => {
    const stored = loadActiveSessionId();
    const loaded = loadSessions();
    if (stored && loaded.some((session) => session.id === stored)) return stored;
    return loaded[0]?.id ?? null;
  });

  const [input, setInput] = useState('');
  const [isThinking, setIsThinking] = useState(false);
  const [streamText, setStreamText] = useState('');
  const [providers, setProviders] = useState<ProviderState[]>(() => loadProviderStates());
  const [availableVoices, setAvailableVoices] = useState<{ id: string; name: string }[]>(FALLBACK_VOICES);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [pendingTool, setPendingTool] = useState<{
    name: string;
    args: Record<string, any>;
    token: string;
    preview: string;
  } | null>(null);
  const [toolNote, setToolNote] = useState<string | null>(null);

  const [liveVoiceMode, setLiveVoiceMode] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [orbState, setOrbState] = useState<VoiceOrbState>('idle');
  const [ttsEngine, setTtsEngine] = useState<string>('gemini');
  const [ttsError, setTtsError] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const recognitionRef = useRef<any>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const liveVoiceRef = useRef(false);
  const settingsRef = useRef(settings);
  const handleSendRef = useRef<(text?: string) => void>(() => undefined);
  const suppressRecognitionRef = useRef(false);
  const energyRef = useRef(0);
  const speechEnergyCleanupRef = useRef<(() => void) | null>(null);
  const micEnergyRef = useRef<{ cleanup: () => void; stream: MediaStream } | null>(null);
  const interruptedTimerRef = useRef<number | null>(null);
  const sessionsRef = useRef(sessions);
  const speechRequestRef = useRef(0);
  const isSpeakingRef = useRef(false);

  const activeSession = useMemo(
    () => sessions.find((session) => session.id === activeSessionId) ?? null,
    [sessions, activeSessionId]
  );
  const messages = activeSession?.messages ?? [];

  useEffect(() => {
    settingsRef.current = settings;
    saveAiSettings(settings);
  }, [settings]);

  useEffect(() => {
    sessionsRef.current = sessions;
    if (settings.autoSaveSessions) saveSessions(sessions);
  }, [sessions, settings.autoSaveSessions]);

  useEffect(() => {
    saveActiveSessionId(activeSessionId);
  }, [activeSessionId]);

  useEffect(() => {
    liveVoiceRef.current = liveVoiceMode;
  }, [liveVoiceMode]);

  useEffect(() => {
    isSpeakingRef.current = isSpeaking;
  }, [isSpeaking]);

  useEffect(() => {
    if (settings.autoScroll) {
      messagesEndRef.current?.scrollIntoView({ behavior: settings.reducedMotion ? 'auto' : 'smooth' });
    }
  }, [messages.length, streamText, isThinking, settings.autoScroll, settings.reducedMotion]);

  const stopMicEnergy = useCallback(() => {
    const current = micEnergyRef.current;
    micEnergyRef.current = null;
    if (current) {
      try {
        current.cleanup();
      } catch {
        // ignore
      }
    }
  }, []);

  const stopSpeechEnergy = useCallback(() => {
    const cleanup = speechEnergyCleanupRef.current;
    speechEnergyCleanupRef.current = null;
    if (cleanup) {
      try {
        cleanup();
      } catch {
        // ignore
      }
    }
  }, []);

  const stopSpeaking = useCallback(
    (markInterrupted = true) => {
      // Invalidate any in-flight synthesis so a late response cannot start playing.
      speechRequestRef.current += 1;
      const hadAudio = Boolean(audioRef.current) || isSpeaking;
      if (audioRef.current) {
        try {
          audioRef.current.pause();
          audioRef.current.src = '';
        } catch {
          // ignore
        }
        audioRef.current = null;
      }
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
      stopSpeechEnergy();
      setIsSpeaking(false);
      if (markInterrupted && hadAudio) {
        setOrbState('interrupted');
        if (interruptedTimerRef.current) window.clearTimeout(interruptedTimerRef.current);
        interruptedTimerRef.current = window.setTimeout(() => {
          if (liveVoiceRef.current) {
            // eslint-disable-next-line @typescript-eslint/no-use-before-define
            startListeningRef.current();
          } else {
            setOrbState('idle');
          }
        }, 900);
      } else if (!markInterrupted) {
        setOrbState('idle');
      }
    },
    [isSpeaking, stopSpeechEnergy]
  );

  const maybeResumeListening = useCallback(() => {
    if (liveVoiceRef.current && settingsRef.current.autoListen && !recognitionRef.current) {
      window.setTimeout(() => {
        if (liveVoiceRef.current && !recognitionRef.current) {
          // eslint-disable-next-line @typescript-eslint/no-use-before-define
          startListeningRef.current();
        }
      }, 420);
    }
  }, []);

  const startListeningRef = useRef<() => void>(() => undefined);

  const startSpeechEnergy = useCallback((audio: HTMLAudioElement) => {
    stopSpeechEnergy();
    const AudioCtor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return;
    try {
      const ctx = new AudioCtor();
      const source = ctx.createMediaElementSource(audio);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      analyser.connect(ctx.destination);
      const data = new Uint8Array(analyser.frequencyBinCount);
      let raf = 0;
      const tick = () => {
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i];
        energyRef.current = clamp(sum / data.length / 72, 0, 1);
        raf = requestAnimationFrame(tick);
      };
      ctx.resume().catch(() => undefined);
      tick();
      speechEnergyCleanupRef.current = () => {
        cancelAnimationFrame(raf);
        try {
          source.disconnect();
        } catch {
          // ignore
        }
        try {
          void ctx.close();
        } catch {
          // ignore
        }
        energyRef.current = 0;
      };
    } catch {
      // Visualizer simply uses its baseline motion if Web Audio is unavailable.
    }
  }, [stopSpeechEnergy]);

  const startMicEnergy = useCallback(async () => {
    const AudioCtor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor || !navigator.mediaDevices?.getUserMedia) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const ctx = new AudioCtor();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      let raf = 0;
      const tick = () => {
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i];
        energyRef.current = clamp(sum / data.length / 55, 0, 1);
        raf = requestAnimationFrame(tick);
      };
      ctx.resume().catch(() => undefined);
      tick();
      micEnergyRef.current = {
        stream,
        cleanup: () => {
          cancelAnimationFrame(raf);
          try {
            source.disconnect();
          } catch {
            // ignore
          }
          try {
            void ctx.close();
          } catch {
            // ignore
          }
          stream.getTracks().forEach((track) => track.stop());
          energyRef.current = 0;
        },
      };
    } catch {
      // Microphone permission denied: recognition may still work.
    }
  }, []);

  const speakWithBrowser = useCallback(
    (cleanText: string, metadata: SpeechMetadata) => {
      if (!('speechSynthesis' in window)) {
        setTtsError('No speech engine available in this browser.');
        setIsSpeaking(false);
        maybeResumeListening();
        return;
      }
      setTtsEngine('browser');
      setTtsError(null);
      const utterance = new SpeechSynthesisUtterance(cleanText);
      utterance.rate = clamp(settingsRef.current.speechRate * getEmotionRateMultiplier(metadata), 0.6, 1.6);
      utterance.pitch = clamp(settingsRef.current.pitch + (metadata.emotion === 'sad' ? -0.05 : 0), 0.5, 2);
      utterance.volume = settingsRef.current.volume;
      if (settingsRef.current.language === 'hi-IN') utterance.lang = 'hi-IN';
      else if (settingsRef.current.language === 'en-US') utterance.lang = 'en-US';

      utterance.onstart = () => {
        setIsSpeaking(true);
        setOrbState('speaking');
      };
      utterance.onend = () => {
        setIsSpeaking(false);
        energyRef.current = 0;
        setOrbState(liveVoiceRef.current ? 'listening' : 'idle');
        maybeResumeListening();
      };
      utterance.onerror = () => {
        setIsSpeaking(false);
        energyRef.current = 0;
        setOrbState(liveVoiceRef.current ? 'listening' : 'idle');
        maybeResumeListening();
      };
      window.speechSynthesis.speak(utterance);
    },
    [maybeResumeListening]
  );

  const speakText = useCallback(
    async (text: string, metadata: SpeechMetadata) => {
      stopSpeaking(false);
      const requestId = speechRequestRef.current;
      const isCurrent = () => speechRequestRef.current === requestId;
      const clean = sanitizeForSpeech(text);
      if (!clean) {
        maybeResumeListening();
        return;
      }

      if (settingsRef.current.voiceEngine === 'browser') {
        speakWithBrowser(clean, metadata);
        return;
      }

      setIsSpeaking(true);
      setOrbState('speaking');
      setTtsError(null);

      try {
        const token = api.getAuthToken() || '';
        const res = await fetch('/api/admin/ai/tts', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            text: clean,
            voiceId: settingsRef.current.selectedVoice,
            voiceEngine: settingsRef.current.voiceEngine,
            speakingRate: settingsRef.current.speechRate,
            language: settingsRef.current.language,
            emotion: metadata.emotion,
            speakingStyle: metadata.speaking_style,
          }),
        });

        if (!isCurrent()) return;

        if (!res.ok) {
          if (settingsRef.current.debugMode) {
            console.warn('[JARVIS TTS] Engine unavailable, using browser voice.', res.status);
          }
          setTtsError('Cloud voice unavailable, using browser voice.');
          speakWithBrowser(clean, metadata);
          return;
        }

        const blob = await res.blob();
        if (!isCurrent()) return;
        if (!blob.size) {
          speakWithBrowser(clean, metadata);
          return;
        }

        const engine = res.headers.get('X-TTS-Engine') || 'gemini';
        setTtsEngine(engine);
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        audioRef.current = audio;
        audio.volume = settingsRef.current.volume;
        audio.playbackRate = clamp(
          settingsRef.current.speechRate * getEmotionRateMultiplier(metadata),
          0.7,
          1.6
        );
        // Preserve natural pitch when adjusting playback speed where supported.
        (audio as HTMLAudioElement & { preservesPitch?: boolean }).preservesPitch = true;
        startSpeechEnergy(audio);

        audio.onended = () => {
          URL.revokeObjectURL(url);
          if (!isCurrent()) return;
          audioRef.current = null;
          stopSpeechEnergy();
          setIsSpeaking(false);
          setOrbState(liveVoiceRef.current ? 'listening' : 'idle');
          maybeResumeListening();
        };
        audio.onerror = () => {
          URL.revokeObjectURL(url);
          if (!isCurrent()) return;
          audioRef.current = null;
          stopSpeechEnergy();
          setIsSpeaking(false);
          speakWithBrowser(clean, metadata);
        };

        await audio.play();
        if (!isCurrent()) {
          try {
            audio.pause();
          } catch {
            // ignore
          }
          URL.revokeObjectURL(url);
        }
      } catch (err) {
        if (!isCurrent()) return;
        setIsSpeaking(false);
        stopSpeechEnergy();
        if (settingsRef.current.debugMode) {
          console.warn('[JARVIS TTS] Synthesis failed, using browser voice.', err);
        }
        speakWithBrowser(clean, metadata);
      }
    },
    [maybeResumeListening, speakWithBrowser, startSpeechEnergy, stopSpeaking, stopSpeechEnergy]
  );

  const startListening = useCallback(() => {
    const SpeechRecognitionCtor = getSpeechRecognition();
    if (!SpeechRecognitionCtor) {
      setTtsError('Speech recognition needs Chrome or Edge.');
      setLiveVoiceMode(false);
      liveVoiceRef.current = false;
      return;
    }

    suppressRecognitionRef.current = false;
    stopSpeaking(false);
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }

    const recognition = new SpeechRecognitionCtor();
    recognition.lang = settingsRef.current.language === 'hi-IN' ? 'hi-IN' : 'en-US';
    recognition.interimResults = true;
    recognition.continuous = false;

    let finalTranscript = '';
    let finished = false;

    recognition.onstart = () => {
      setIsListening(true);
      setInterimTranscript('');
      setOrbState('listening');
      setTtsError(null);
      void startMicEnergy();
    };

    recognition.onresult = (event: any) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcript = event.results[i][0].transcript;
        if (event.results[i].isFinal) finalTranscript += transcript;
        else interim += transcript;
      }
      setInterimTranscript((interim || finalTranscript).trim());
    };

    const finish = (error?: string) => {
      if (finished) return;
      finished = true;
      setIsListening(false);
      setInterimTranscript('');
      stopMicEnergy();
      recognitionRef.current = null;

      if (suppressRecognitionRef.current) {
        suppressRecognitionRef.current = false;
        setOrbState('idle');
        return;
      }

      if (error) {
        if (settingsRef.current.debugMode) console.warn('[JARVIS STT]', error);
      }

      if (finalTranscript.trim()) {
        handleSendRef.current(finalTranscript.trim());
        return;
      }

      if (liveVoiceRef.current && !isSpeakingRef.current) {
        window.setTimeout(() => {
          if (liveVoiceRef.current && !recognitionRef.current) startListeningRef.current();
        }, 500);
      } else {
        setOrbState('idle');
      }
    };

    recognition.onerror = (event: any) => {
      finish(event?.error || 'recognition-error');
    };
    recognition.onend = () => finish();

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      finish('could-not-start');
    }
  }, [startMicEnergy, stopMicEnergy, stopSpeaking]);

  useEffect(() => {
    startListeningRef.current = startListening;
  }, [startListening]);

  const toggleLiveVoiceMode = () => {
    if (liveVoiceMode) {
      setLiveVoiceMode(false);
      liveVoiceRef.current = false;
      setIsListening(false);
      stopMicEnergy();
      if (recognitionRef.current) {
        try {
          suppressRecognitionRef.current = true;
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
      stopSpeaking(false);
      setOrbState('idle');
    } else {
      setLiveVoiceMode(true);
      liveVoiceRef.current = true;
      stopSpeaking(false);
      startListening();
    }
  };

  const executeAdminActions = async (
    rawReply: string
  ): Promise<{ cleanText: string; results: { ok: boolean; label: string }[] }> => {
    const toolRegex = /<<<TOOL\s*([\s\S]*?)\s*TOOL>>>/g;
    const actionRegex = /<<<ACTION\s*([\s\S]*?)\s*ACTION>>>/g;
    const results: { ok: boolean; label: string }[] = [];
    let match: RegExpExecArray | null;
    let mutated = false;

    // Map the legacy browser action protocol to server tools so old prompts
    // keep working while the permission check happens on the server.
    const legacyToTool: Record<string, string> = {
      create_project: 'create_project',
      update_project: 'update_project',
      delete_project: 'delete_project',
      create_skill: 'create_skill',
      update_skill: 'update_skill',
      delete_skill: 'delete_skill',
      update_profile: 'update_profile',
      create_education: 'create_education',
      create_achievement: 'create_achievement',
      mark_message_read: 'mark_message_read',
      delete_message: 'delete_message',
    };

    const runTool = async (name: string, args: Record<string, any>) => {
      const token = api.getAuthToken();
      const res = await fetch('/api/admin/ai/tools/execute', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ name, args }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 409 && data?.confirmationToken) {
        setPendingTool({
          name,
          args,
          token: String(data.confirmationToken),
          preview: JSON.stringify(data.preview?.args || args, null, 2),
        });
        results.push({ ok: false, label: `Waiting for your confirmation to run ${name}` });
        return;
      }
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || `Tool ${name} failed (${res.status})`);
      }
      results.push({ ok: true, label: `${name} completed` });
      mutated = true;
    };

    while ((match = toolRegex.exec(rawReply)) !== null) {
      try {
        const cmd = JSON.parse(match[1].trim());
        if (cmd?.name === 'navigate_tab') {
          if (cmd.args?.tab && onNavigateTab) {
            onNavigateTab(String(cmd.args.tab));
            results.push({ ok: true, label: `Opened ${cmd.args.tab} tab` });
          }
          continue;
        }
        if (!cmd?.name) throw new Error('Tool call is missing a name');
        await runTool(String(cmd.name), cmd.args && typeof cmd.args === 'object' ? cmd.args : {});
      } catch (err: unknown) {
        results.push({
          ok: false,
          label: `Action failed: ${err instanceof Error ? err.message : String(err)}`,
        });
      }
    }

    while ((match = actionRegex.exec(rawReply)) !== null) {
      try {
        const cmd = JSON.parse(match[1].trim());
        if (cmd.type === 'navigate_tab') {
          if (cmd.tab && onNavigateTab) {
            onNavigateTab(String(cmd.tab));
            results.push({ ok: true, label: `Opened ${cmd.tab} tab` });
          }
          continue;
        }
        const toolName = legacyToTool[cmd.type];
        if (!toolName) throw new Error(`Unknown action: ${cmd.type}`);
        const args = {
          ...(cmd.data && typeof cmd.data === 'object' ? cmd.data : {}),
          ...(cmd.id ? { id: String(cmd.id) } : {}),
        };
        await runTool(toolName, args);
      } catch (err: unknown) {
        results.push({
          ok: false,
          label: `Action failed: ${err instanceof Error ? err.message : String(err)}`,
        });
      }
    }

    if (mutated && onRefreshData) {
      await onRefreshData();
    }

    const cleanText = parseAssistantPayload(rawReply).visibleText;
    if (cleanText) return { cleanText, results };
    if (results.length > 0) return { cleanText: 'Done. Your database has been updated.', results };
    return { cleanText: 'I could not generate a reply just now. Please try again.', results };
  };

  const confirmPendingTool = async () => {
    if (!pendingTool) return;
    const current = pendingTool;
    setPendingTool(null);
    setToolNote(`Running ${current.name}…`);
    try {
      const token = api.getAuthToken();
      const res = await fetch('/api/admin/ai/tools/execute', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ name: current.name, args: current.args, confirmationToken: current.token }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) throw new Error(data?.error || `Tool failed (${res.status})`);
      setToolNote(`${current.name} completed.`);
      if (onRefreshData) await onRefreshData();
    } catch (err: unknown) {
      setToolNote(`${current.name} failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const buildSystemPrompt = (): ChatMessage => {
    const lengthRule =
      settings.responseLength === 'concise'
        ? 'Answer in 1 to 2 short sentences.'
        : settings.responseLength === 'detailed'
          ? 'Answer in 3 to 5 natural sentences with useful detail.'
          : 'Answer in 1 to 3 natural sentences.';

    return {
      role: 'system',
      content: `You are JARVIS, Sagar Singh's personal AI assistant for his Data Analytics Portfolio & MySQL Admin Panel.
STYLE RULES (VERY IMPORTANT):
1. ${lengthRule} Write short, warm, natural human conversation.
2. NEVER use markdown or formatting symbols like **, ##, *, \`, or bullet lists. Plain sentences only.
3. NEVER write emotion labels, tone tags, stage directions, bracketed actions, or metadata such as [happily], (smiling), *laughs*, or speech_metadata. They are forbidden.
4. Do not claim capabilities, automation, or data access you do not actually have.
5. You are directly connected to his MySQL database through the admin panel.

LIVE DATABASE STATE:
- Database: ${portfolioContext?.dbConnected ? 'Connected' : 'Active'}
- Profile: ${portfolioContext?.profileName || 'Sagar Singh'} (${portfolioContext?.profileTitle || 'Data Analyst'})
- Resume: ${portfolioContext?.resumeUrl || 'Sagar_Singh_Resume.pdf'}
- Projects (${portfolioContext?.projectsCount ?? 0}): ${JSON.stringify(portfolioContext?.projects || [])}
- Skills (${portfolioContext?.skillsCount ?? 0}): ${JSON.stringify(portfolioContext?.skills || [])}
- Inbox (${portfolioContext?.unreadMessagesCount ?? 0} unread): ${JSON.stringify(portfolioContext?.messages || [])}
- Subscribers: ${portfolioContext?.subscribersCount ?? 0}

ACTION PROTOCOL (include at the end when user asks to add, update, delete, or open a section).
You CANNOT change the database directly. Emit a tool call and the server will ask the admin to confirm.
Format: <<<TOOL {"name":"TOOL_NAME","args":{...}} TOOL>>>
Available tools:
- create_project args {title, category, shortDescription, projectType?, difficulty?, featured?}
- update_project args {id, title?, category?, shortDescription?, difficulty?, featured?}
- delete_project args {id}
- create_skill args {name, category, proficiencyLevel?, description?}
- update_skill args {id, name?, category?, proficiencyLevel?, description?}
- delete_skill args {id}
- update_profile args {fullName?, headline?, bio?, email?, phone?, location?, githubUrl?, linkedinUrl?}
- create_education args {degree, institution, period, gradeGpa?, location?}
- create_achievement args {title, issuer?, issueDate?, credentialUrl?, category?}
- mark_message_read args {id}
- delete_message args {id}
- navigate_tab args {tab: "projects|skills|profile|resume|inbox|overview|database"}`,
    };
  };

  const appendMessage = useCallback(
    (sessionId: string, message: ChatSessionMessage, titleSource?: string) => {
      setSessions((prev) =>
        prev.map((session) => {
          if (session.id !== sessionId) return session;
          const isFirstUserMessage =
            message.role === 'user' && session.messages.length === 0 && !titleSource;
          return {
            ...session,
            title:
              isFirstUserMessage || session.title === 'New conversation'
                ? deriveSessionTitle(titleSource || message.content)
                : session.title,
            updatedAt: nowIso(),
            messages: [...session.messages, message],
          };
        })
      );
    },
    []
  );

  const handleSend = useCallback(
    async (overrideText?: string) => {
      const text = (overrideText ?? input).trim();
      if (!text || isThinking) return;

      if (audioRef.current || isSpeakingRef.current) {
        stopSpeaking();
      }

      if (recognitionRef.current && isListening) {
        suppressRecognitionRef.current = true;
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
        setIsListening(false);
        setInterimTranscript('');
        stopMicEnergy();
      }

      // Ensure there is always a session to write into.
      let sessionId = activeSessionId;
      let baseSession = activeSession;
      if (!sessionId || !baseSession) {
        const fresh = createSession();
        setSessions((prev) => [fresh, ...prev]);
        setActiveSessionId(fresh.id);
        sessionId = fresh.id;
        baseSession = fresh;
      }

      const userMessage = createMessage('user', text);
      const previousAssistant = [...(baseSession?.messages ?? [])]
        .reverse()
        .find((message) => message.role === 'assistant')?.content;

      appendMessage(sessionId, userMessage);
      setInput('');
      setIsThinking(true);
      setStreamText('');
      setOrbState('processing');

      const history: ChatMessage[] = [
        buildSystemPrompt(),
        ...(baseSession?.messages ?? [])
          .slice(-10)
          .map((message) => ({ role: message.role, content: message.content })),
        { role: 'user', content: text },
      ];

      try {
        const result = await streamChatWithFallback(history, {
          model: settings.model,
          infraProvider: settings.infraProvider,
          preferredProviderId: settings.preferredProvider === 'auto' ? undefined : settings.preferredProvider,
          autoResearch: settings.autoResearch,
          useMemory: settings.memoryEnabled,
          allowPaid: settings.allowPaidFallback,
          skillSlug: settings.activeSkill && settings.activeSkill !== 'general-assistant' ? settings.activeSkill : undefined,
          responseLength: settings.responseLength === 'concise' ? 'short' : settings.responseLength === 'detailed' ? 'long' : 'intermediate',
          onToken: (_token, fullText) => {
            setStreamText(parseAssistantPayload(fullText).visibleText);
          },
        });
        setProviders(loadProviderStates());

        const { cleanText, results } = await executeAdminActions(result.reply);
        const parsed = parseAssistantPayload(result.reply);
        const finalText = cleanText;
        const metadata = await resolveSpeechMetadata(
          {
            text: finalText,
            userMessage: text,
            previousAssistantText: previousAssistant,
            authToken: api.getAuthToken() || '',
          },
          {
            enabled: settings.autoEmotion,
            useAI: settings.autoEmotion && settings.aiEmotion,
            maxIntensity: settings.emotionIntensity,
            modelMetadata: parsed.metadata,
          }
        );

        if (settings.debugMode) {
          console.info('[JARVIS emotion]', metadata.source, metadata.metadata);
        }

        const assistantMessage = createMessage('assistant', finalText, {
          providerName: result.providerName,
          model: result.model,
          actionResults: results,
          speech: metadata.metadata,
        });
        appendMessage(sessionId, assistantMessage, text);
        setStreamText('');
        setIsThinking(false);
        setOrbState(settings.autoSpeak ? 'speaking' : 'idle');

        if (settings.autoSpeak) {
          await speakText(finalText, metadata.metadata);
        } else {
          maybeResumeListening();
        }
      } catch (err: unknown) {
        setProviders(loadProviderStates());
        const errText = `Sorry, I could not reach the AI provider right now. ${
          err instanceof Error ? err.message : ''
        }`.trim();
        appendMessage(
          sessionId,
          createMessage('assistant', errText, {
            providerName: 'Offline',
            speech: { emotion: 'concerned', intensity: 0.4, speaking_style: 'calm, careful delivery' },
          }),
          text
        );
        setStreamText('');
        setIsThinking(false);
        setOrbState('idle');
        maybeResumeListening();
      }
    },
    [
      activeSession,
      activeSessionId,
      appendMessage,
      input,
      isListening,
      isThinking,
      maybeResumeListening,
      settings,
      speakText,
      stopMicEnergy,
      stopSpeaking,
    ]
  );

  useEffect(() => {
    handleSendRef.current = (text?: string) => {
      void handleSend(text);
    };
  }, [handleSend]);

  useEffect(() => {
    const token = api.getAuthToken() || '';
    fetch('/api/admin/ai/voices', {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (Array.isArray(data?.voices) && data.voices.length > 0) {
          setAvailableVoices(data.voices);
        }
      })
      .catch(() => {
        // defaults remain available
      });
  }, []);

  useEffect(() => {
    return () => {
      liveVoiceRef.current = false;
      if (recognitionRef.current) {
        try {
          recognitionRef.current.onend = null;
          recognitionRef.current.onerror = null;
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
      if (audioRef.current) {
        try {
          audioRef.current.pause();
        } catch {
          // ignore
        }
      }
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
      stopMicEnergy();
      stopSpeechEnergy();
      if (interruptedTimerRef.current) window.clearTimeout(interruptedTimerRef.current);
      if (settingsRef.current.autoSaveSessions) saveSessions(sessionsRef.current);
    };
  }, [stopMicEnergy, stopSpeechEnergy]);

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text).catch(() => undefined);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId(null), 1800);
  };

  const handleNewSession = () => {
    stopSpeaking(false);
    if (activeSession && activeSession.messages.length === 0) {
      setHistoryOpen(false);
      return;
    }
    const fresh = createSession();
    setSessions((prev) => [fresh, ...prev]);
    setActiveSessionId(fresh.id);
    setHistoryOpen(false);
    setOrbState('idle');
  };

  const handleSelectSession = (sessionId: string) => {
    stopSpeaking(false);
    setActiveSessionId(sessionId);
    setHistoryOpen(false);
    setStreamText('');
  };

  const handleDeleteSession = (sessionId: string) => {
    const remaining = sessions.filter((session) => session.id !== sessionId);
    if (remaining.length === 0) {
      const fresh = createSession();
      setSessions([fresh]);
      setActiveSessionId(fresh.id);
      return;
    }
    setSessions(remaining);
    if (sessionId === activeSessionId) {
      setActiveSessionId(remaining[0].id);
    }
  };

  const handleClearCurrentSession = () => {
    stopSpeaking(false);
    setStreamText('');
    if (!activeSessionId) return;
    setSessions((prev) =>
      prev.map((session) =>
        session.id === activeSessionId
          ? { ...session, title: 'New conversation', updatedAt: nowIso(), messages: [] }
          : session
      )
    );
  };

  const updateSettings = (patch: Partial<AiSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  };

  const handleResetSettings = () => {
    const defaults = resetAiSettings();
    setSettings({ ...DEFAULT_AI_SETTINGS, ...defaults });
  };

  const currentStatus: { label: string; tone: string } = isListening
    ? { label: 'Listening', tone: 'emerald' }
    : isThinking
      ? { label: 'Processing', tone: 'violet' }
      : isSpeaking
        ? { label: 'Speaking', tone: 'cyan' }
        : orbState === 'interrupted'
          ? { label: 'Interrupted', tone: 'rose' }
          : { label: liveVoiceMode ? 'Live voice ready' : 'Ready', tone: 'slate' };

  const statusDot =
    currentStatus.tone === 'emerald'
      ? 'bg-emerald-400'
      : currentStatus.tone === 'violet'
        ? 'bg-violet-400'
        : currentStatus.tone === 'cyan'
          ? 'bg-cyan-400'
          : currentStatus.tone === 'rose'
            ? 'bg-rose-400'
            : 'bg-slate-400';

  const shellText = chatIsDark ? 'text-slate-100' : 'text-slate-900';
  const subtle = chatIsDark ? 'text-slate-400' : 'text-slate-600';
  const border = chatIsDark ? 'border-white/10' : 'border-slate-200';

  return (
    <div
      ref={containerRef}
      className={`relative flex flex-col h-full min-h-[560px] rounded-3xl border backdrop-blur-2xl shadow-2xl overflow-hidden transition-colors ${shellText} ${
        chatIsDark ? 'border-cyan-400/20 bg-slate-950/40' : 'border-slate-300/70 bg-white/70'
      }`}
    >
      {/* Compact Header */}
      <div
        className={`px-3.5 py-2.5 border-b backdrop-blur-xl flex items-center justify-between gap-2 shrink-0 ${
          chatIsDark ? 'border-white/10 bg-slate-900/40' : 'border-slate-200/80 bg-white/60'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={`relative w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
              isListening
                ? 'bg-gradient-to-br from-emerald-400 to-cyan-500'
                : isSpeaking
                  ? 'bg-gradient-to-br from-cyan-400 to-indigo-500'
                  : isThinking
                    ? 'bg-gradient-to-br from-violet-400 to-indigo-500'
                    : 'bg-gradient-to-br from-cyan-500 to-indigo-600'
            }`}
          >
            <span
              className={`absolute inset-0 rounded-full border ${
                isListening || isSpeaking || isThinking ? 'animate-ping opacity-50' : 'opacity-40'
              } ${isListening ? 'border-emerald-300' : isSpeaking ? 'border-cyan-300' : 'border-violet-300'}`}
            />
            <Sparkles className="w-4 h-4 text-white relative" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-bold flex items-center gap-2 leading-tight">
              JARVIS
              <span
                className={`text-[9px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded-full border flex items-center gap-1 ${
                  chatIsDark
                    ? 'bg-white/5 text-slate-300 border-white/10'
                    : 'bg-slate-100 text-slate-600 border-slate-200'
                }`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${statusDot} ${currentStatus.tone !== 'slate' ? 'animate-pulse' : ''}`} />
                {currentStatus.label}
              </span>
            </h2>
            <p className={`text-[10px] truncate ${subtle}`}>
              {ENGINE_LABELS[ttsEngine] || 'Voice'} · {providers.find((p) => p.status === 'ready')?.name || 'AI ready'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setHistoryOpen(true);
              setSettingsOpen(false);
            }}
            className={`h-8 px-2.5 rounded-xl border text-[11px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
              chatIsDark
                ? 'bg-white/5 hover:bg-white/10 border-white/10 text-slate-300'
                : 'bg-white hover:bg-slate-100 border-slate-200 text-slate-600'
            }`}
            title="Chat history"
          >
            <History className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">History</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSettingsOpen(true);
              setHistoryOpen(false);
            }}
            className={`h-8 px-2.5 rounded-xl border text-[11px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
              chatIsDark
                ? 'bg-white/5 hover:bg-white/10 border-white/10 text-slate-300'
                : 'bg-white hover:bg-slate-100 border-slate-200 text-slate-600'
            }`}
            title="JARVIS settings"
          >
            <Settings2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Settings</span>
          </button>
        </div>
      </div>

      {/* 3D Voice Stage */}
      <div
        className={`relative mx-3 mt-3 h-[168px] sm:h-[196px] rounded-2xl overflow-hidden border shrink-0 ${
          chatIsDark ? 'border-white/10 bg-[#03060d]' : 'border-slate-200 bg-slate-50'
        }`}
      >
        <div
          className={`absolute inset-0 ${
            chatIsDark
              ? 'bg-[radial-gradient(circle_at_50%_55%,rgba(34,211,238,0.16),transparent_62%)]'
              : 'bg-[radial-gradient(circle_at_50%_55%,rgba(14,165,233,0.16),transparent_62%)]'
          }`}
        />
        <VoiceOrbVisualizer
          state={orbState}
          getEnergy={() => energyRef.current}
          intensity={settings.visualizerIntensity}
          reducedMotion={settings.reducedMotion}
          isDark={chatIsDark}
        />

        <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center">
          <span
            className={`mt-24 sm:mt-28 px-2.5 py-1 rounded-full text-[10px] font-mono font-semibold uppercase tracking-wider border backdrop-blur-md ${
              chatIsDark
                ? 'bg-black/35 text-slate-200 border-white/10'
                : 'bg-white/70 text-slate-700 border-slate-200'
            }`}
          >
            {isListening
              ? interimTranscript || 'Listening… speak naturally'
              : isThinking
                ? 'Thinking…'
                : isSpeaking
                  ? 'Speaking'
                  : orbState === 'interrupted'
                    ? 'Interrupted'
                    : liveVoiceMode
                      ? 'Live voice ready'
                      : 'Tap the mic or type below'}
          </span>
        </div>

        {(isSpeaking || isListening || isThinking) && (
          <button
            type="button"
            onClick={() => {
              if (isThinking) return;
              stopSpeaking();
              if (isListening) {
                suppressRecognitionRef.current = true;
                try {
                  recognitionRef.current?.stop();
                } catch {
                  // ignore
                }
                setIsListening(false);
                stopMicEnergy();
              }
            }}
            className="absolute bottom-2.5 right-2.5 h-8 px-3 rounded-xl bg-rose-500/90 hover:bg-rose-500 text-white text-[11px] font-semibold flex items-center gap-1.5 shadow-lg cursor-pointer"
            title="Stop speaking or listening"
          >
            <Square className="w-3 h-3 fill-current" />
            {isListening ? 'Stop' : 'Interrupt'}
          </button>
        )}

        {liveVoiceMode && (
          <div className="absolute bottom-2.5 left-2.5">
            <span className="px-2 py-1 rounded-lg text-[9px] font-mono font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 flex items-center gap-1">
              <Radio className="w-3 h-3" /> HANDS-FREE
            </span>
          </div>
        )}
      </div>

      {/* Transcript */}
      <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-2.5 min-h-0">
        {messages.length === 0 && !streamText && (
          <div className="flex justify-start">
            <div
              className={`max-w-[88%] rounded-2xl rounded-bl-sm px-3.5 py-2.5 text-xs leading-relaxed border ${
                chatIsDark ? 'bg-white/[0.05] border-white/10 text-slate-200' : 'bg-white border-slate-200 text-slate-700'
              }`}
            >
              {WELCOME_TEXT}
            </div>
          </div>
        )}

        {messages.map((message) => {
          const isUser = message.role === 'user';
          return (
            <div key={message.id} className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`max-w-[86%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed backdrop-blur-md ${
                  isUser
                    ? 'bg-gradient-to-br from-cyan-500 to-indigo-600 text-white rounded-br-sm shadow-lg shadow-cyan-500/20'
                    : chatIsDark
                      ? 'bg-white/[0.05] border border-white/10 text-slate-100 rounded-bl-sm'
                      : 'bg-white border border-slate-200 text-slate-800 rounded-bl-sm shadow-sm'
                } ${settings.compactMessages ? 'py-2' : ''}`}
              >
                <div className="whitespace-pre-wrap break-words">{message.content}</div>

                {message.actionResults && message.actionResults.length > 0 && (
                  <div className="mt-2 space-y-1">
                    {message.actionResults.map((result, index) => (
                      <div
                        key={index}
                        className={`flex items-center gap-1.5 px-2 py-1 rounded-lg text-[10px] border ${
                          result.ok
                            ? chatIsDark
                              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                              : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : chatIsDark
                              ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                              : 'bg-amber-50 text-amber-700 border-amber-200'
                        }`}
                      >
                        {result.ok ? (
                          <CheckCircle2 className="w-3 h-3 shrink-0" />
                        ) : (
                          <AlertTriangle className="w-3 h-3 shrink-0" />
                        )}
                        <span>{result.label}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div
                  className={`mt-1.5 pt-1 border-t flex items-center justify-between gap-3 text-[9px] ${
                    isUser
                      ? 'border-white/15 text-cyan-100'
                      : chatIsDark
                        ? 'border-white/10 text-slate-400'
                        : 'border-slate-200 text-slate-500'
                  }`}
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    {settings.showTimestamps && (
                      <span>
                        {new Date(message.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    )}
                    {!isUser && settings.showDiagnostics && message.speech && (
                      <span className="flex items-center gap-1">
                        <Smile className="w-3 h-3" />
                        {emotionLabel(message.speech)}
                      </span>
                    )}
                    {!isUser && settings.showDiagnostics && message.providerName && (
                      <span className="truncate">· {message.providerName}</span>
                    )}
                  </span>

                  {!isUser && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          if (message.speech) void speakText(message.content, message.speech);
                          else void speakText(message.content, { emotion: 'neutral', intensity: 0.35, speaking_style: 'natural delivery' });
                        }}
                        className="hover:opacity-100 opacity-75 transition-opacity cursor-pointer"
                        title="Read aloud"
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCopy(message.id, message.content)}
                        className="hover:opacity-100 opacity-75 transition-opacity cursor-pointer"
                        title="Copy"
                      >
                        {copiedId === message.id ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}

        {(isThinking || streamText) && (
          <div className="flex justify-start">
            <div
              className={`max-w-[86%] rounded-2xl rounded-bl-sm px-3.5 py-2.5 text-xs leading-relaxed border ${
                chatIsDark ? 'bg-white/[0.05] border-white/10 text-slate-200' : 'bg-white border-slate-200 text-slate-700'
              }`}
            >
              {streamText ? (
                <span className="whitespace-pre-wrap break-words">{streamText}</span>
              ) : (
                <span className={`flex items-center gap-1.5 ${subtle}`}>
                  <Sparkles className="w-3.5 h-3.5 animate-spin text-cyan-400" />
                  JARVIS is thinking…
                </span>
              )}
            </div>
          </div>
        )}

        {isListening && (
          <div className="flex justify-end">
            <div className="bg-emerald-500/15 border border-emerald-400/40 rounded-2xl px-3.5 py-2 text-xs text-emerald-300 flex items-center gap-2">
              <Radio className="w-3.5 h-3.5 text-emerald-400 animate-pulse" />
              <span>{interimTranscript || 'Listening…'}</span>
            </div>
          </div>
        )}

        {ttsError && (
          <p className={`text-[10px] text-amber-400/90 px-1`}>{ttsError}</p>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Server-issued tool confirmation */}
      {pendingTool && (
        <div className="mx-3 mb-1 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 shrink-0">
          <p className="text-[11px] font-bold text-amber-300">Confirm before this runs</p>
          <p className="text-[10px] text-amber-200/80 mt-0.5">
            {pendingTool.name} — the server will not change anything until you approve.
          </p>
          <pre className="mt-1 max-h-24 overflow-auto text-[10px] font-mono text-amber-100/70 whitespace-pre-wrap break-words">
            {pendingTool.preview}
          </pre>
          <div className="flex items-center gap-1.5 mt-1.5">
            <button
              type="button"
              onClick={() => void confirmPendingTool()}
              className="h-7 px-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-black text-[10px] font-bold"
            >
              Approve
            </button>
            <button
              type="button"
              onClick={() => setPendingTool(null)}
              className={`h-7 px-2.5 rounded-lg border text-[10px] font-semibold ${
                chatIsDark ? 'bg-white/5 text-slate-200 border-white/10' : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
      {toolNote && !pendingTool && (
        <p className={`mx-3 mb-1 text-[10px] ${subtle}`}>{toolNote}</p>
      )}

      {/* Quick Prompts */}
      {settings.quickPrompts && (
        <div className={`px-3 py-1.5 border-t flex items-center gap-1.5 overflow-x-auto shrink-0 ${chatIsDark ? 'border-white/5' : 'border-slate-200/70'}`}>
          {QUICK_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => void handleSend(prompt)}
              disabled={isThinking}
              className={`px-2.5 py-1 rounded-full text-[10px] border whitespace-nowrap transition-colors cursor-pointer disabled:opacity-40 ${
                chatIsDark
                  ? 'bg-white/5 hover:bg-cyan-500/20 text-slate-300 hover:text-cyan-200 border-white/10'
                  : 'bg-white hover:bg-cyan-50 text-slate-700 hover:text-cyan-700 border-slate-200'
              }`}
            >
              {prompt}
            </button>
          ))}
        </div>
      )}

      {/* Live Voice Row */}
      <div className={`px-3 pt-1.5 pb-1 flex items-center justify-between gap-2 shrink-0`}>
        <button
          type="button"
          onClick={toggleLiveVoiceMode}
          className={`h-7 px-2.5 rounded-lg text-[10px] font-semibold border flex items-center gap-1.5 transition-colors cursor-pointer ${
            liveVoiceMode
              ? 'bg-emerald-500 text-white border-emerald-400 shadow-md shadow-emerald-500/25'
              : chatIsDark
                ? 'bg-white/5 text-cyan-200 border-cyan-400/25 hover:bg-cyan-500/15'
                : 'bg-cyan-50 text-cyan-700 border-cyan-300 hover:bg-cyan-100'
          }`}
          title="Hands-free continuous conversation"
        >
          <Headphones className="w-3.5 h-3.5" />
          {liveVoiceMode ? 'Live Voice ON' : 'Live Voice'}
        </button>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              const next = !settings.autoSpeak;
              updateSettings({ autoSpeak: next });
              if (!next) stopSpeaking();
            }}
            className={`h-7 px-2 rounded-lg text-[10px] font-semibold border flex items-center gap-1 transition-colors cursor-pointer ${
              settings.autoSpeak
                ? chatIsDark
                  ? 'bg-cyan-500/15 text-cyan-300 border-cyan-400/30'
                  : 'bg-cyan-50 text-cyan-700 border-cyan-300'
                : chatIsDark
                  ? 'bg-white/5 text-slate-400 border-white/10'
                  : 'bg-slate-100 text-slate-500 border-slate-200'
            }`}
            title={settings.autoSpeak ? 'Mute automatic voice replies' : 'Enable automatic voice replies'}
          >
            {settings.autoSpeak ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            {settings.autoSpeak ? 'Voice on' : 'Voice off'}
          </button>
          {isSpeaking && (
            <button
              type="button"
              onClick={() => stopSpeaking()}
              className="h-7 px-2 rounded-lg text-[10px] font-semibold border bg-rose-500/15 text-rose-300 border-rose-500/30 flex items-center gap-1 cursor-pointer"
            >
              <Square className="w-3 h-3 fill-current" /> Stop
            </button>
          )}
          {settings.showDiagnostics && (
            <button
              type="button"
              onClick={() => setProviders(resetAllProviderStates())}
              className={`h-7 w-7 rounded-lg grid place-items-center border cursor-pointer ${
                chatIsDark
                  ? 'bg-white/5 text-slate-300 border-white/10'
                  : 'bg-slate-100 text-slate-600 border-slate-200'
              }`}
              title="Reset provider quotas"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Response Length Selector */}
      <div className={`px-3 py-1 flex items-center gap-2 shrink-0 ${chatIsDark ? 'border-white/5' : 'border-slate-200/70'}`}>
        <span className={`text-[9px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded bg-white/10 border border-white/10 ${chatIsDark ? 'text-slate-400' : 'text-slate-500'}`}>
          Answer Length
        </span>
        {([
          { id: 'concise', label: 'Short' },
          { id: 'balanced', label: 'Intermediate' },
          { id: 'detailed', label: 'Long' },
        ] as const).map((option) => (
          <button
            key={option.id}
            type="button"
            onClick={() => updateSettings({ responseLength: option.id })}
            disabled={isThinking}
            className={`px-2 py-0.5 rounded-full text-[9px] font-semibold whitespace-nowrap transition-all cursor-pointer disabled:opacity-40 ${
              settings.responseLength === option.id
                ? chatIsDark
                  ? 'bg-cyan-500 text-white border-cyan-400 shadow-md shadow-cyan-500/25'
                  : 'bg-cyan-500 text-white border-cyan-400 shadow-md shadow-cyan-500/25'
                : chatIsDark
                  ? 'bg-white/5 hover:bg-white/10 text-slate-300 border-white/10'
                  : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200'
            }`}
            title={`${option.label} response`}
          >
            {option.label}
          </button>
        ))}
      </div>

      {/* Input Bar */}
      <div
        className={`p-2.5 border-t flex items-center gap-2 backdrop-blur-xl shrink-0 ${
          chatIsDark ? 'border-white/10 bg-slate-900/40' : 'border-slate-200/80 bg-white/60'
        }`}
      >
        <button
          type="button"
          onClick={() => {
            if (isListening) {
              suppressRecognitionRef.current = true;
              try {
                recognitionRef.current?.stop();
              } catch {
                // ignore
              }
              setIsListening(false);
              setInterimTranscript('');
              stopMicEnergy();
              setOrbState('idle');
            } else {
              stopSpeaking(false);
              startListening();
            }
          }}
          disabled={isThinking}
          className={`w-10 h-10 rounded-xl border grid place-items-center transition-all cursor-pointer disabled:opacity-40 ${
            isListening
              ? 'bg-emerald-500 text-white border-emerald-400 shadow-lg shadow-emerald-500/30'
              : chatIsDark
                ? 'bg-white/5 hover:bg-white/10 text-cyan-300 border-white/10'
                : 'bg-white hover:bg-slate-100 text-cyan-700 border-slate-200'
          }`}
          title={isListening ? 'Stop listening' : 'Speak a command'}
          aria-label={isListening ? 'Stop listening' : 'Speak a command'}
        >
          <Mic className="w-4 h-4" />
        </button>

        <input
          type="text"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              void handleSend();
            }
            if (event.key === 'Escape') {
              stopSpeaking();
            }
          }}
          placeholder="Talk to JARVIS or type a command…"
          aria-label="Message JARVIS"
          className={`flex-1 h-10 min-w-0 border rounded-xl px-3.5 text-sm outline-none transition-colors ${
            chatIsDark
              ? 'bg-white/5 border-white/10 text-white placeholder-slate-400 focus:border-cyan-400/60'
              : 'bg-white border-slate-300 text-slate-900 placeholder-slate-400 focus:border-cyan-500'
          }`}
        />

        <button
          type="button"
          onClick={() => void handleSend()}
          disabled={isThinking || !input.trim()}
          className="w-10 h-10 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 disabled:opacity-40 text-white grid place-items-center shadow-lg shadow-cyan-500/20 transition-all cursor-pointer"
          aria-label="Send message"
        >
          <Send className="w-4 h-4" />
        </button>
      </div>

      {/* Overlays */}
      {settingsOpen && (
        <AdminChatSettings
          settings={settings}
          onChange={updateSettings}
          onReset={handleResetSettings}
          onClose={() => setSettingsOpen(false)}
          providers={providers}
          voices={availableVoices}
          isDark={chatIsDark}
          onResetProviders={() => setProviders(resetAllProviderStates())}
          onClearCurrent={handleClearCurrentSession}
          hasCurrentMessages={messages.length > 0}
        />
      )}

      {historyOpen && (
        <ChatHistoryPanel
          sessions={sessions}
          activeSessionId={activeSessionId}
          isDark={chatIsDark}
          onSelect={handleSelectSession}
          onNew={handleNewSession}
          onDelete={handleDeleteSession}
          onExport={() => downloadSessions(sessions)}
          onClose={() => setHistoryOpen(false)}
        />
      )}
    </div>
  );
};

export default AdminChatbot;
