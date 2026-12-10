import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUp,
  Menu,
  Pause,
  Phone,
  PhoneOff,
  Play,
  SkipForward,
  VolumeX,
  X,
} from "lucide-react";
import { DesktopSetupPanel } from "./components/DesktopSetupPanel";
import { EfficiencyDrawer } from "./components/EfficiencyDrawer";
import {
  OrbPaletteMode,
  OrbQualityLevel,
  OrbVisualState,
} from "./components/GoldenSandCircle3D";
import { HistoryDrawer } from "./components/HistoryDrawer";
import { LiveCallStage } from "./components/LiveCallStage";
import { MediaAndCapturesPanel } from "./components/MediaAndCapturesPanel";
import { NotesPanel } from "./components/NotesPanel";
import { SimpleChatView } from "./components/SimpleChatView";
import { VirtualComputerPanel } from "./components/VirtualComputerPanel";
import { GlassButton } from "./components/ui/GlassButton";
import { ToastItem, ToastRack, ToastTone } from "./components/ui/ToastRack";
import { useLiveCall } from "./hooks/useLiveCall";
import {
  ActiveTab,
  AudioTrack,
  ChatMessage,
  ControlMusicPayload,
  JarvisAction,
  JarvisNote,
  LanguageMode,
  SaveNotePayload,
  ScreenshotCapture,
  TakeScreenshotPayload,
  VirtualComputerActionPayload,
  VoiceMode,
  VoicePersona,
} from "./types/jarvis";
import { BUILTIN_TRACKS, jarvisAudioEngine } from "./utils/audioPlayer";
import { captureScreenshot } from "./utils/screenshotCapture";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
  isFinal: boolean;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const NOTES_STORAGE_KEY = "jarvis_notes_v1";

function getTimeGreeting(hour: number, lang: "en" | "fr"): string {
  if (lang === "fr") {
    if (hour >= 5 && hour < 12) {
      return "Bonjour. Je suis Jarvis, prêt à vous assister en français et en anglais.";
    }
    if (hour >= 12 && hour < 18) {
      return "Bon après-midi. Je suis Jarvis, votre assistant vocal bilingue.";
    }
    return "Bonsoir. Je suis Jarvis. Comment puis-je vous aider ce soir ?";
  }
  if (hour >= 5 && hour < 12) {
    return "Good morning. I am Jarvis, ready to assist you in English and French.";
  }
  if (hour >= 12 && hour < 18) {
    return "Good afternoon. I am Jarvis, your bilingual voice and productivity assistant.";
  }
  return "Good evening. I am Jarvis. How may I assist you tonight?";
}

function getShortGreetingLabel(hour: number, lang: "en" | "fr"): string {
  if (lang === "fr") {
    if (hour >= 5 && hour < 12) return "Bonjour";
    if (hour >= 12 && hour < 18) return "Bon après-midi";
    return "Bonsoir";
  }
  if (hour >= 5 && hour < 12) return "Good morning";
  if (hour >= 12 && hour < 18) return "Good afternoon";
  return "Good evening";
}

function createInitialMessage(lang: "en" | "fr"): ChatMessage {
  const now = new Date();
  return {
    id: `msg-init-${now.getTime()}`,
    role: "model",
    text: getTimeGreeting(now.getHours(), lang),
    timestamp: now.toISOString(),
    language: lang,
  };
}

function formatDurationShort(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("chat");
  const [languageMode, setLanguageMode] = useState<LanguageMode>("auto");
  const [resolvedLanguage, setResolvedLanguage] = useState<"en" | "fr">("en");
  const [voiceMode, setVoiceMode] = useState<VoiceMode>("gemini");
  const [voicePersona, setVoicePersona] = useState<VoicePersona>("Charon");
  const [orbQuality, setOrbQuality] = useState<OrbQualityLevel>("medium");
  const [orbPalette, setOrbPalette] = useState<OrbPaletteMode>("sapphire");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [efficiencyOpen, setEfficiencyOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const [now, setNow] = useState(() => new Date());
  const [inputValue, setInputValue] = useState("");
  const [voiceStatus, setVoiceStatus] = useState<
    "idle" | "listening" | "processing" | "speaking"
  >("idle");
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    createInitialMessage("en"),
  ]);

  const [notes, setNotes] = useState<JarvisNote[]>(() => {
    try {
      const saved = localStorage.getItem(NOTES_STORAGE_KEY);
      if (saved) {
        return JSON.parse(saved) as JarvisNote[];
      }
    } catch {
      // Ignore storage error
    }
    return [];
  });

  const [captures, setCaptures] = useState<ScreenshotCapture[]>([]);
  const [tracks, setTracks] = useState<AudioTrack[]>(BUILTIN_TRACKS);
  const [currentTrackIndex, setCurrentTrackIndex] = useState(0);
  const [isMusicPlaying, setIsMusicPlaying] = useState(false);
  const [volume, setVolume] = useState(0.45);
  const [latestVcPayload, setLatestVcPayload] =
    useState<VirtualComputerActionPayload | null>(null);
  const [orbErrorPulse, setOrbErrorPulse] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const speechAudioRef = useRef<HTMLAudioElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const latestLiveScreenshotRef = useRef<string | undefined>(undefined);
  const isCallOpenRef = useRef(false);
  const ttsLevelRef = useRef(0);
  const ttsAudioCtxRef = useRef<AudioContext | null>(null);
  const ttsSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const ttsRafRef = useRef<number>(0);
  const errorTimerRef = useRef<number>(0);

  const uiLang: "en" | "fr" =
    languageMode === "auto" ? resolvedLanguage : languageMode;

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (message: string, tone: ToastTone = "success") => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
      setToasts((prev) => [...prev.slice(-2), { id, message, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3200);
    },
    []
  );

  const triggerOrbError = useCallback(() => {
    window.clearTimeout(errorTimerRef.current);
    setOrbErrorPulse(true);
    errorTimerRef.current = window.setTimeout(() => {
      setOrbErrorPulse(false);
    }, 1600);
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify(notes));
    } catch {
      // Ignore storage quota errors
    }
  }, [notes]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, voiceStatus]);

  const stopSpeechPlayback = useCallback(() => {
    cancelAnimationFrame(ttsRafRef.current);
    ttsLevelRef.current = 0;

    if (ttsSourceRef.current) {
      try {
        ttsSourceRef.current.onended = null;
        ttsSourceRef.current.stop();
        ttsSourceRef.current.disconnect();
      } catch {
        // Ignore already stopped source
      }
      ttsSourceRef.current = null;
    }

    if (speechAudioRef.current) {
      speechAudioRef.current.pause();
      speechAudioRef.current.currentTime = 0;
      speechAudioRef.current = null;
    }
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setVoiceStatus((prev) => (prev === "speaking" ? "idle" : prev));
  }, []);

  useEffect(() => {
    return () => {
      jarvisAudioEngine.stop();
      stopSpeechPlayback();
      window.clearTimeout(errorTimerRef.current);
      if (ttsAudioCtxRef.current) {
        void ttsAudioCtxRef.current.close().catch(() => {});
        ttsAudioCtxRef.current = null;
      }
    };
  }, [stopSpeechPlayback]);

  const addNote = useCallback(
    (title: string, content: string, source: "manual" | "voice") => {
      const timestamp = new Date().toISOString();
      setNotes((prev) => [
        {
          id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          title,
          content,
          createdAt: timestamp,
          updatedAt: timestamp,
          source,
        },
        ...prev,
      ]);
      pushToast(
        uiLang === "fr" ? `Note enregistrée : ${title}` : `Saved note: ${title}`,
        "success"
      );
    },
    [pushToast, uiLang]
  );

  const updateNote = useCallback(
    (id: string, title: string, content: string) => {
      setNotes((prev) =>
        prev.map((n) =>
          n.id === id
            ? { ...n, title, content, updatedAt: new Date().toISOString() }
            : n
        )
      );
      pushToast(uiLang === "fr" ? "Note mise à jour" : "Note updated", "success");
    },
    [pushToast, uiLang]
  );

  const deleteNote = useCallback(
    (id: string) => {
      setNotes((prev) => prev.filter((n) => n.id !== id));
      pushToast(uiLang === "fr" ? "Note supprimée" : "Note deleted", "info");
    },
    [pushToast, uiLang]
  );

  const playTrackAtIndex = useCallback(
    async (index: number, list: AudioTrack[] = tracks) => {
      if (list.length === 0) return;
      const safeIndex = ((index % list.length) + list.length) % list.length;
      setCurrentTrackIndex(safeIndex);
      setIsMusicPlaying(true);
      try {
        await jarvisAudioEngine.playTrack(list[safeIndex], () => {
          setIsMusicPlaying(false);
        });
      } catch {
        setIsMusicPlaying(false);
      }
    },
    [tracks]
  );

  const handleToggleMusic = useCallback(() => {
    if (isMusicPlaying) {
      jarvisAudioEngine.stop();
      setIsMusicPlaying(false);
    } else {
      void playTrackAtIndex(currentTrackIndex);
    }
  }, [isMusicPlaying, currentTrackIndex, playTrackAtIndex]);

  const handleNextTrack = useCallback(() => {
    void playTrackAtIndex(currentTrackIndex + 1);
  }, [currentTrackIndex, playTrackAtIndex]);

  const handlePrevTrack = useCallback(() => {
    void playTrackAtIndex(currentTrackIndex - 1);
  }, [currentTrackIndex, playTrackAtIndex]);

  const handleVolumeChange = useCallback((val: number) => {
    setVolume(val);
    jarvisAudioEngine.setVolume(val);
  }, []);

  const handleUploadTracks = useCallback(
    (files: FileList) => {
      const added: AudioTrack[] = Array.from(files).map((file, idx) => ({
        id: `local-${Date.now()}-${idx}`,
        title: file.name.replace(/\.[^/.]+$/, ""),
        artist: "Local Library",
        durationSeconds: 180,
        kind: "local",
        url: URL.createObjectURL(file),
      }));
      setTracks((prev) => {
        const next = [...added, ...prev];
        void playTrackAtIndex(0, next);
        return next;
      });
      pushToast(
        uiLang === "fr"
          ? `${added.length} piste(s) audio ajoutée(s)`
          : `Added ${added.length} audio file(s)`,
        "success"
      );
    },
    [playTrackAtIndex, pushToast, uiLang]
  );

  const handleTakeScreenshot = useCallback(
    async (label: string, preferDisplay: boolean): Promise<ScreenshotCapture> => {
      const recentLines = messages
        .slice(-6)
        .map((m) => `${m.role === "user" ? "User" : "Jarvis"}: ${m.text}`);
      const cap = await captureScreenshot(label, recentLines, uiLang, preferDisplay);
      setCaptures((prev) => [cap, ...prev]);
      pushToast(
        uiLang === "fr" ? "Capture enregistrée" : "Screenshot captured",
        "success"
      );
      return cap;
    },
    [messages, uiLang, pushToast]
  );

  const executeClientAction = useCallback(
    async (action: JarvisAction): Promise<string | undefined> => {
      if (action.type === "save_note") {
        const p = action.payload as unknown as SaveNotePayload;
        addNote(p.title, p.content, "voice");
      } else if (action.type === "control_music") {
        const p = action.payload as unknown as ControlMusicPayload;
        if (p.action === "pause") {
          jarvisAudioEngine.stop();
          setIsMusicPlaying(false);
        } else if (p.action === "next") {
          void playTrackAtIndex(currentTrackIndex + 1);
        } else if (p.action === "previous") {
          void playTrackAtIndex(currentTrackIndex - 1);
        } else {
          const hint = (p.trackHint ?? "").toLowerCase();
          const matchedIdx = hint
            ? tracks.findIndex((t) => t.title.toLowerCase().includes(hint))
            : -1;
          void playTrackAtIndex(matchedIdx >= 0 ? matchedIdx : currentTrackIndex);
        }
      } else if (action.type === "take_screenshot") {
        const p = action.payload as unknown as TakeScreenshotPayload;
        const cap = await handleTakeScreenshot(
          p.label || (uiLang === "fr" ? "Capture vocale" : "Voice Capture"),
          false
        );
        return cap.dataUrl;
      } else if (action.type === "virtual_computer") {
        const p = action.payload as unknown as VirtualComputerActionPayload;
        setLatestVcPayload({ ...p });
        if (!isCallOpenRef.current) {
          setActiveTab("virtual");
        }
      }
      return undefined;
    },
    [addNote, playTrackAtIndex, currentTrackIndex, tracks, handleTakeScreenshot, uiLang]
  );

  const liveCall = useLiveCall({
    languageMode,
    voicePersona,
    onUserTranscriptCommit: useCallback(
      (text: string) => {
        setMessages((prev) => [
          ...prev,
          {
            id: `msg-live-u-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            role: "user",
            text,
            timestamp: new Date().toISOString(),
            language: uiLang,
          },
        ]);
      },
      [uiLang]
    ),
    onJarvisTranscriptCommit: useCallback(
      (text: string, actions: JarvisAction[]) => {
        const shotUrl = latestLiveScreenshotRef.current;
        latestLiveScreenshotRef.current = undefined;
        setMessages((prev) => [
          ...prev,
          {
            id: `msg-live-m-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            role: "model",
            text,
            timestamp: new Date().toISOString(),
            language: uiLang,
            actions,
            screenshotUrl: shotUrl,
          },
        ]);
      },
      [uiLang]
    ),
    onActionReceived: useCallback(
      async (action: JarvisAction) => {
        const shot = await executeClientAction(action);
        if (shot) {
          latestLiveScreenshotRef.current = shot;
        }
      },
      [executeClientAction]
    ),
  });

  useEffect(() => {
    isCallOpenRef.current = liveCall.callState !== "idle";
  }, [liveCall.callState]);

  const handleToggleCall = useCallback(() => {
    if (liveCall.callState === "active" || liveCall.callState === "connecting") {
      liveCall.endCall();
    } else {
      stopSpeechPlayback();
      setActiveTab("live");
      void liveCall.startCall();
    }
  }, [liveCall, stopSpeechPlayback]);

  const speakBrowserFallback = useCallback(
    (text: string, lang: "en" | "fr") => {
      if (!("speechSynthesis" in window)) {
        setVoiceStatus("idle");
        return;
      }
      window.speechSynthesis.cancel();
      cancelAnimationFrame(ttsRafRef.current);
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = lang === "fr" ? "fr-FR" : "en-US";
      utterance.rate = 1.02;
      const startTime = performance.now();
      const pumpEnvelope = () => {
        const t = (performance.now() - startTime) / 1000;
        ttsLevelRef.current =
          0.18 +
          Math.abs(Math.sin(t * 7.5)) * 0.24 +
          Math.abs(Math.cos(t * 11.2)) * 0.14;
        ttsRafRef.current = requestAnimationFrame(pumpEnvelope);
      };
      utterance.onend = () => {
        cancelAnimationFrame(ttsRafRef.current);
        ttsLevelRef.current = 0;
        setVoiceStatus("idle");
      };
      utterance.onerror = () => {
        cancelAnimationFrame(ttsRafRef.current);
        ttsLevelRef.current = 0;
        setVoiceStatus("idle");
      };
      setVoiceStatus("speaking");
      ttsRafRef.current = requestAnimationFrame(pumpEnvelope);
      window.speechSynthesis.speak(utterance);
    },
    []
  );

  const speakResponse = useCallback(
    async (text: string, lang: "en" | "fr") => {
      if (voiceMode === "muted") {
        setVoiceStatus("idle");
        return;
      }
      stopSpeechPlayback();

      if (voiceMode === "browser") {
        speakBrowserFallback(text, lang);
        return;
      }

      try {
        setVoiceStatus("speaking");
        const res = await fetch("/api/jarvis/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text,
            language: lang,
            voiceName: voicePersona,
          }),
        });

        if (!res.ok) {
          speakBrowserFallback(text, lang);
          return;
        }

        const data = (await res.json()) as { audioBase64?: string };
        if (!data.audioBase64) {
          speakBrowserFallback(text, lang);
          return;
        }

        // Decode WAV audio through Web Audio AnalyserNode for real-time amplitude sync
        try {
          const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext: typeof AudioContext })
              .webkitAudioContext;
          if (!ttsAudioCtxRef.current || ttsAudioCtxRef.current.state === "closed") {
            ttsAudioCtxRef.current = new AudioCtx();
          }
          const ctx = ttsAudioCtxRef.current;
          if (ctx.state === "suspended") {
            await ctx.resume();
          }

          const binary = atob(data.audioBase64);
          const bytes = new Uint8Array(binary.length);
          for (let i = 0; i < binary.length; i++) {
            bytes[i] = binary.charCodeAt(i);
          }

          const decoded = await ctx.decodeAudioData(bytes.buffer.slice(0));
          const source = ctx.createBufferSource();
          source.buffer = decoded;
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          const samples = new Float32Array(analyser.fftSize);

          source.connect(analyser);
          analyser.connect(ctx.destination);
          ttsSourceRef.current = source;

          const measureAmplitude = () => {
            if (ttsSourceRef.current !== source) return;
            analyser.getFloatTimeDomainData(samples);
            let sumSq = 0;
            for (let i = 0; i < samples.length; i += 2) {
              sumSq += samples[i] * samples[i];
            }
            const rms = Math.sqrt(sumSq / (samples.length / 2));
            ttsLevelRef.current = Math.min(1, rms * 4.4);
            ttsRafRef.current = requestAnimationFrame(measureAmplitude);
          };

          source.onended = () => {
            cancelAnimationFrame(ttsRafRef.current);
            ttsLevelRef.current = 0;
            if (ttsSourceRef.current === source) {
              ttsSourceRef.current = null;
            }
            setVoiceStatus("idle");
          };

          source.start(0);
          ttsRafRef.current = requestAnimationFrame(measureAmplitude);
          return;
        } catch {
          // Fall back to HTMLAudioElement if Web Audio decode is unavailable
        }

        const audio = new Audio(`data:audio/wav;base64,${data.audioBase64}`);
        speechAudioRef.current = audio;
        audio.onended = () => {
          speechAudioRef.current = null;
          ttsLevelRef.current = 0;
          setVoiceStatus("idle");
        };
        audio.onerror = () => {
          speechAudioRef.current = null;
          ttsLevelRef.current = 0;
          speakBrowserFallback(text, lang);
        };
        await audio.play();
      } catch {
        speakBrowserFallback(text, lang);
      }
    },
    [voiceMode, voicePersona, stopSpeechPlayback, speakBrowserFallback]
  );

  const handleSendCommand = useCallback(
    async (rawText: string, confirmSensitive = false) => {
      const trimmed = rawText.trim();
      if (!trimmed) return;

      if (liveCall.callState === "active") {
        liveCall.sendTextDuringCall(trimmed);
        setInputValue("");
        return;
      }

      if (voiceStatus === "processing") return;

      stopSpeechPlayback();
      setStatusNotice(null);
      setActiveTab("chat");

      const userMsg: ChatMessage = {
        id: `msg-u-${Date.now()}`,
        role: "user",
        text: trimmed,
        timestamp: new Date().toISOString(),
        language: uiLang,
      };

      const historyPayload = messages.slice(-8).map((m) => ({
        role: m.role,
        text: m.text,
      }));

      setMessages((prev) => [...prev, userMsg]);
      setInputValue("");
      setVoiceStatus("processing");

      try {
        const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
        const res = await fetch("/api/jarvis/command", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: trimmed,
            language: languageMode,
            history: historyPayload,
            timezone,
            confirmSensitive,
            notes: notes.map((n) => ({
              title: n.title,
              content: n.content,
              updatedAt: n.updatedAt,
            })),
          }),
        });

        const data = (await res.json()) as {
          reply?: string;
          actions?: JarvisAction[];
          detectedLanguage?: "en" | "fr";
          requiresConfirmation?: boolean;
          error?: string;
        };

        if (!res.ok || !data.reply) {
          throw new Error(data.error || "Failed to reach Jarvis backend.");
        }

        const lang = data.detectedLanguage === "fr" ? "fr" : "en";
        if (languageMode === "auto") {
          setResolvedLanguage(lang);
        }

        const actions = data.actions ?? [];
        let screenshotUrl: string | undefined;

        for (const action of actions) {
          const shot = await executeClientAction(action);
          if (shot) {
            screenshotUrl = shot;
          }
        }

        const modelMsg: ChatMessage = {
          id: `msg-m-${Date.now()}`,
          role: "model",
          text: data.reply,
          timestamp: new Date().toISOString(),
          language: lang,
          actions,
          screenshotUrl,
          requiresConfirmation: Boolean(data.requiresConfirmation),
          pendingCommand: data.requiresConfirmation ? trimmed : undefined,
        };

        setMessages((prev) => [...prev, modelMsg]);
        if (!data.requiresConfirmation) {
          void speakResponse(data.reply, lang);
        } else {
          setVoiceStatus("idle");
        }
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "An unexpected error occurred.";
        setMessages((prev) => [
          ...prev,
          {
            id: `msg-err-${Date.now()}`,
            role: "model",
            text: msg,
            timestamp: new Date().toISOString(),
            language: uiLang,
            error: true,
          },
        ]);
        triggerOrbError();
        setVoiceStatus("idle");
      }
    },
    [
      liveCall,
      voiceStatus,
      stopSpeechPlayback,
      uiLang,
      messages,
      languageMode,
      notes,
      executeClientAction,
      speakResponse,
      triggerOrbError,
    ]
  );

  const handleApproveConfirmation = useCallback(
    (messageId: string, command: string) => {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId ? { ...m, confirmationHandled: true } : m
        )
      );
      void handleSendCommand(command, true);
    },
    [handleSendCommand]
  );

  const handleDismissConfirmation = useCallback(
    (messageId: string) => {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId ? { ...m, confirmationHandled: true } : m
        )
      );
      pushToast(
        uiLang === "fr" ? "Action sensible annulée" : "Action cancelled",
        "info"
      );
    },
    [pushToast, uiLang]
  );

  const startFallbackRecorder = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      recordedChunksRef.current = [];
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordedChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(recordedChunksRef.current, {
          type: recorder.mimeType || "audio/webm",
        });
        if (blob.size < 200) {
          setVoiceStatus("idle");
          return;
        }
        setVoiceStatus("processing");
        try {
          const reader = new FileReader();
          const base64: string = await new Promise((resolve, reject) => {
            reader.onloadend = () => {
              const result = String(reader.result || "");
              resolve(result.split(",")[1] || "");
            };
            reader.onerror = reject;
            reader.readAsDataURL(blob);
          });

          const res = await fetch("/api/jarvis/transcribe", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              audioBase64: base64,
              mimeType: recorder.mimeType || "audio/webm",
            }),
          });
          const data = (await res.json()) as { text?: string; error?: string };
          if (!res.ok || !data.text) {
            throw new Error(data.error || "Could not transcribe audio.");
          }
          await handleSendCommand(data.text);
        } catch (err) {
          setStatusNotice(
            err instanceof Error ? err.message : "Microphone transcription failed."
          );
          setVoiceStatus("idle");
        }
      };

      setVoiceStatus("listening");
      recorder.start();
    } catch {
      setStatusNotice(
        uiLang === "fr"
          ? "Accès au microphone refusé ou indisponible. Utilisez la saisie texte ci-dessous."
          : "Microphone access denied or unavailable. Use the command input below."
      );
      setVoiceStatus("idle");
    }
  }, [handleSendCommand, uiLang]);

  const handleToggleListen = useCallback(() => {
    setStatusNotice(null);

    if (voiceStatus === "speaking") {
      stopSpeechPlayback();
      return;
    }

    if (voiceStatus === "listening") {
      recognitionRef.current?.stop();
      if (mediaRecorderRef.current?.state === "recording") {
        mediaRecorderRef.current.stop();
      } else {
        setVoiceStatus("idle");
      }
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRec) {
      void startFallbackRecorder();
      return;
    }

    try {
      const recognition = new SpeechRec();
      recognition.lang = languageMode === "fr" ? "fr-FR" : "en-US";
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      recognition.continuous = false;

      let heardTranscript = "";

      recognition.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim() ?? "";
        if (transcript) {
          heardTranscript = transcript;
          void handleSendCommand(transcript);
        }
      };

      recognition.onerror = (ev) => {
        recognitionRef.current = null;
        if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
          setStatusNotice(
            uiLang === "fr"
              ? "Autorisez le microphone dans votre navigateur pour utiliser la voix."
              : "Allow microphone permission in your browser to use voice commands."
          );
          setVoiceStatus("idle");
        } else {
          void startFallbackRecorder();
        }
      };

      recognition.onend = () => {
        recognitionRef.current = null;
        if (!heardTranscript) {
          setVoiceStatus((prev) => (prev === "listening" ? "idle" : prev));
        }
      };

      recognitionRef.current = recognition;
      setVoiceStatus("listening");
      recognition.start();
    } catch {
      void startFallbackRecorder();
    }
  }, [
    voiceStatus,
    stopSpeechPlayback,
    languageMode,
    uiLang,
    handleSendCommand,
    startFallbackRecorder,
  ]);

  const handleNewSession = () => {
    if (liveCall.callState === "active" || liveCall.callState === "connecting") {
      liveCall.endCall();
    }
    stopSpeechPlayback();
    setMessages([createInitialMessage(uiLang)]);
    setActiveTab("chat");
    setStatusNotice(null);
  };

  const quickCommands = useMemo(() => {
    if (uiLang === "fr") {
      return [
        "Quelle heure est-il et quelle est la date ?",
        "Rappelle-moi dans 15 minutes de vérifier les notes",
        "Rapport de recherche approfondie sur Three.js vs WebGPU",
        "Recherche Wikipédia sur Alan Turing",
        "Prends une note : préparer la démo de demain",
        "Joue de la musique d'ambiance",
        "Prends une capture d'écran",
        "Ouvre YouTube",
      ];
    }
    return [
      "What time and date is it?",
      "Remind me in 15 minutes to review notes",
      "Deep research report on WebGL vs WebGPU",
      "Search Wikipedia for Alan Turing",
      "Take a note: review deployment checklist",
      "Play focus music",
      "Take a screenshot",
      "Open YouTube",
    ];
  }, [uiLang]);

  const formattedClock = useMemo(
    () =>
      now.toLocaleTimeString(uiLang === "fr" ? "fr-FR" : "en-US", {
        hour: "2-digit",
        minute: "2-digit",
      }),
    [now, uiLang]
  );

  const formattedDate = useMemo(
    () =>
      now.toLocaleDateString(uiLang === "fr" ? "fr-FR" : "en-US", {
        weekday: "short",
        month: "short",
        day: "numeric",
      }),
    [now, uiLang]
  );

  const activeTrack = tracks[currentTrackIndex];
  const isCallOpen = liveCall.callState !== "idle";
  const isCallConnected =
    liveCall.callState === "active" || liveCall.callState === "connecting";

  return (
    <div className="flex h-screen w-full flex-col bg-[#070A10] text-slate-100 overflow-hidden">
      {/* Top Bar: strict 3-zone floating glass header */}
      <header className="glass-overlay-blur relative z-20 flex h-16 shrink-0 items-center justify-between gap-8 border-b border-white/[0.08] bg-[#0B101A]/82 px-4 sm:px-6 shadow-[inset_0_-1px_0_rgba(255,255,255,0.04)]">
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setSidebarOpen((v) => !v)}
            aria-label="Toggle workspace sidebar"
            className="glass-sheen rounded-xl border border-white/[0.1] bg-white/[0.04] p-2 text-slate-300 hover:border-amber-200/35 hover:text-white transition-colors lg:hidden"
          >
            {sidebarOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
          <span className="font-display text-lg font-semibold tracking-tight text-white whitespace-nowrap shrink-0">
            Jarvis
          </span>
        </div>

        <nav className="hidden md:flex items-center gap-7 text-sm font-medium">
          {(
            [
              { id: "chat", label: uiLang === "fr" ? "Discussion" : "Chat" },
              { id: "live", label: uiLang === "fr" ? "Appel 3D" : "Live Call" },
              {
                id: "virtual",
                label: uiLang === "fr" ? "PC Virtuel" : "Virtual PC",
              },
              { id: "notes", label: "Notes" },
              { id: "media", label: uiLang === "fr" ? "Médias" : "Media" },
              {
                id: "desktop",
                label: uiLang === "fr" ? "Script Python" : "Desktop Setup",
              },
            ] as const
          ).map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`relative py-5 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:text-amber-100 ${
                  active
                    ? "text-amber-50"
                    : "text-slate-400 hover:text-slate-100"
                }`}
              >
                {item.label}
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-gradient-to-r from-amber-200/40 via-amber-300 to-amber-200/40"
                  />
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center shrink-0">
          <GlassButton
            variant={isCallConnected ? "destructive" : "primary"}
            size="sm"
            onClick={handleToggleCall}
          >
            {isCallConnected ? (
              <>
                <PhoneOff className="h-3.5 w-3.5" />
                <span>
                  {uiLang === "fr" ? "Raccrocher" : "End Call"} ·{" "}
                  <span className="font-mono tabular-nums">
                    {formatDurationShort(liveCall.elapsedSeconds)}
                  </span>
                </span>
              </>
            ) : (
              <>
                <Phone className="h-3.5 w-3.5" />
                <span>{uiLang === "fr" ? "Appel vocal" : "Start Call"}</span>
              </>
            )}
          </GlassButton>
        </div>
      </header>

      {/* Mobile Tab Bar */}
      <div className="flex md:hidden items-center gap-5 overflow-x-auto border-b border-white/[0.07] bg-[#0B101A]/90 px-4 py-2.5 text-xs font-medium">
        {(
          [
            { id: "chat", label: uiLang === "fr" ? "Discussion" : "Chat" },
            { id: "live", label: uiLang === "fr" ? "Appel 3D" : "Live Call" },
            {
              id: "virtual",
              label: uiLang === "fr" ? "PC Virtuel" : "Virtual PC",
            },
            { id: "notes", label: "Notes" },
            { id: "media", label: uiLang === "fr" ? "Médias" : "Media" },
            { id: "desktop", label: "Python" },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setActiveTab(item.id)}
            className={`py-1 whitespace-nowrap shrink-0 transition-colors ${
              activeTab === item.id
                ? "text-amber-200 border-b border-amber-300"
                : "text-slate-400"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Main Workspace Split */}
      <div className="relative flex flex-1 min-h-0 overflow-hidden">
        {sidebarOpen && (
          <div
            aria-hidden="true"
            onClick={() => setSidebarOpen(false)}
            className="fixed inset-0 top-16 z-20 bg-black/55 glass-overlay-blur lg:hidden"
          />
        )}

        {/* Sidebar */}
        <aside
          className={`${
            sidebarOpen ? "fixed inset-y-16 left-0 z-30 flex glass-overlay-blur" : "hidden"
          } lg:static lg:flex w-72 shrink-0 flex-col justify-between border-r border-white/[0.08] bg-[#0A0E18]/92 p-5 overflow-y-auto`}
        >
          <div className="space-y-6">
            <div>
              <p className="text-xs font-medium text-slate-400">
                {getShortGreetingLabel(now.getHours(), uiLang)}
              </p>
              <p className="mt-1 font-mono text-2xl font-medium text-white tabular-nums">
                {formattedClock}
              </p>
              <p className="mt-0.5 text-xs text-slate-500">{formattedDate}</p>
            </div>

            <div className="space-y-2 border-t border-white/[0.07] pt-5">
              <p className="text-xs font-medium text-slate-400">
                {uiLang === "fr" ? "Langue" : "Language"}
              </p>
              <div className="grid grid-cols-3 gap-1 rounded-xl border border-white/[0.09] bg-[#070A10]/85 p-1">
                {(
                  [
                    { id: "auto", label: "Auto" },
                    { id: "en", label: "EN" },
                    { id: "fr", label: "FR" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setLanguageMode(opt.id)}
                    className={`rounded-lg py-1.5 text-xs font-medium transition-all whitespace-nowrap ${
                      languageMode === opt.id
                        ? "border border-amber-200/35 bg-amber-300/12 text-amber-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]"
                        : "border border-transparent text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2.5 border-t border-white/[0.07] pt-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-400">
                  {uiLang === "fr" ? "Voix de Jarvis" : "Jarvis Voice"}
                </span>
                {voiceStatus === "speaking" && (
                  <button
                    type="button"
                    onClick={stopSpeechPlayback}
                    className="inline-flex items-center gap-1 text-xs text-amber-200 hover:text-amber-100 transition-colors"
                  >
                    <VolumeX className="h-3.5 w-3.5" />
                    <span>{uiLang === "fr" ? "Stop" : "Mute"}</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-3 gap-1 rounded-xl border border-white/[0.09] bg-[#070A10]/85 p-1">
                {(
                  [
                    { id: "gemini", label: "Gemini" },
                    { id: "browser", label: uiLang === "fr" ? "Local" : "Browser" },
                    { id: "muted", label: uiLang === "fr" ? "Muet" : "Muted" },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => {
                      setVoiceMode(mode.id);
                      if (mode.id === "muted") stopSpeechPlayback();
                    }}
                    className={`rounded-lg py-1.5 text-xs font-medium transition-all whitespace-nowrap ${
                      voiceMode === mode.id
                        ? "border border-amber-200/35 bg-amber-300/12 text-amber-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]"
                        : "border border-transparent text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>

              <select
                aria-label="Voice persona"
                value={voicePersona}
                onChange={(e) => setVoicePersona(e.target.value as VoicePersona)}
                className="glass-input w-full rounded-xl px-3 py-2 text-xs text-slate-200"
              >
                <option value="Charon">Charon · Composed Baritone</option>
                <option value="Fenrir">Fenrir · Deep Studio</option>
                <option value="Kore">Kore · Crisp Neutral</option>
                <option value="Zephyr">Zephyr · Warm Conversational</option>
                <option value="Puck">Puck · Bright & Energetic</option>
              </select>
            </div>

            <div className="space-y-2 border-t border-white/[0.07] pt-5">
              <p className="text-xs font-medium text-slate-400">
                {uiLang === "fr" ? "Commandes rapides" : "Quick Commands"}
              </p>
              <div className="space-y-1">
                {quickCommands.map((cmd) => (
                  <button
                    key={cmd}
                    type="button"
                    onClick={() => {
                      setSidebarOpen(false);
                      void handleSendCommand(cmd);
                    }}
                    className="block w-full rounded-xl border border-transparent px-2.5 py-2 text-left text-xs text-slate-300 hover:border-white/[0.08] hover:bg-white/[0.04] hover:text-amber-50 transition-all truncate"
                    title={cmd}
                  >
                    {cmd}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {activeTrack && (
            <div className="mt-6 border-t border-white/[0.07] pt-4">
              <div className="glass-surface flex items-center justify-between gap-2 rounded-xl px-3 py-2.5">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-slate-100 truncate">
                    {activeTrack.title}
                  </p>
                  <p className="text-[11px] text-slate-500 truncate">
                    {isMusicPlaying
                      ? uiLang === "fr"
                        ? "Lecture en cours"
                        : "Playing"
                      : uiLang === "fr"
                        ? "En pause"
                        : "Paused"}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <GlassButton
                    variant="icon"
                    size="icon"
                    className="h-8 w-8 rounded-lg"
                    onClick={handleToggleMusic}
                    aria-label={isMusicPlaying ? "Pause audio" : "Play audio"}
                  >
                    {isMusicPlaying ? (
                      <Pause className="h-3.5 w-3.5" />
                    ) : (
                      <Play className="h-3.5 w-3.5" />
                    )}
                  </GlassButton>
                  <GlassButton
                    variant="icon"
                    size="icon"
                    className="h-8 w-8 rounded-lg"
                    onClick={handleNextTrack}
                    aria-label="Next audio track"
                  >
                    <SkipForward className="h-3.5 w-3.5" />
                  </GlassButton>
                </div>
              </div>
            </div>
          )}
        </aside>

        {/* Main Viewport */}
        <main
          className={`relative flex flex-1 flex-col min-w-0 min-h-0 overflow-hidden ${
            orbPalette === "sapphire"
              ? "bg-[radial-gradient(ellipse_at_top,_rgba(56,189,248,0.075),_transparent_58%)]"
              : "bg-[radial-gradient(ellipse_at_top,_rgba(242,184,102,0.06),_transparent_56%)]"
          }`}
        >
          {activeTab === "chat" ? (
            <SimpleChatView
              messages={messages}
              inputValue={inputValue}
              onChangeInput={setInputValue}
              onSubmitCommand={(text, confirmSensitive) =>
                void handleSendCommand(text, confirmSensitive)
              }
              onApproveConfirmation={handleApproveConfirmation}
              onDismissConfirmation={handleDismissConfirmation}
              voiceStatus={voiceStatus}
              onToggleListen={handleToggleListen}
              statusNotice={statusNotice}
              language={uiLang}
              paletteMode={orbPalette}
              quickCommands={quickCommands}
              isCallOpen={isCallOpen}
              onSwitchToLiveCall={() => setActiveTab("live")}
              onOpenHistory={() => setHistoryOpen(true)}
              onOpenEfficiency={() => setEfficiencyOpen(true)}
              onClearSession={handleNewSession}
              onNavigateTab={setActiveTab}
              onCopySuccess={(label) => pushToast(label, "success")}
              messagesEndRef={messagesEndRef}
            />
          ) : activeTab === "live" ? (
            <div className="flex-1 overflow-y-auto px-4 sm:px-8 py-6">
              <div className="mx-auto max-w-4xl space-y-5">
                <LiveCallStage
                  callState={liveCall.callState}
                  speakerState={liveCall.speakerState}
                  orbState={
                    (liveCall.callState === "error" || orbErrorPulse
                      ? "error"
                      : liveCall.callState === "connecting" ||
                          voiceStatus === "processing"
                        ? "thinking"
                        : liveCall.callState === "active"
                          ? liveCall.speakerState === "speaking"
                            ? "speaking"
                            : "listening"
                          : voiceStatus === "speaking"
                            ? "speaking"
                            : voiceStatus === "listening"
                              ? "listening"
                              : "idle") satisfies OrbVisualState
                  }
                  isMuted={liveCall.isMuted}
                  elapsedSeconds={liveCall.elapsedSeconds}
                  liveUserTranscript={liveCall.liveUserTranscript}
                  liveJarvisTranscript={liveCall.liveJarvisTranscript}
                  callError={liveCall.callError}
                  quality={orbQuality}
                  paletteMode={orbPalette}
                  language={uiLang}
                  languageMode={languageMode}
                  onChangeLanguageMode={setLanguageMode}
                  voiceMode={voiceMode}
                  onChangeVoiceMode={(mode) => {
                    setVoiceMode(mode);
                    if (mode === "muted") stopSpeechPlayback();
                  }}
                  voicePersona={voicePersona}
                  onChangeVoicePersona={setVoicePersona}
                  onChangeOrbQuality={(q) => {
                    setOrbQuality(q);
                    pushToast(
                      uiLang === "fr"
                        ? `Densité 3D : ${q}`
                        : `Orb density set to ${q}`,
                      "info"
                    );
                  }}
                  onChangePaletteMode={(mode) => {
                    setOrbPalette(mode);
                    pushToast(
                      uiLang === "fr"
                        ? mode === "sapphire"
                          ? "Thème Bleu Saphir activé"
                          : "Thème Or Champagne activé"
                        : mode === "sapphire"
                          ? "Sapphire Blue theme active"
                          : "Champagne Gold theme active",
                      "info"
                    );
                  }}
                  historyCount={messages.length}
                  inputLevelRef={liveCall.inputLevelRef}
                  outputLevelRef={
                    liveCall.callState !== "idle"
                      ? liveCall.outputLevelRef
                      : ttsLevelRef
                  }
                  onStartCall={handleToggleCall}
                  onToggleMute={liveCall.toggleMute}
                  onEndCall={liveCall.endCall}
                  onClearSession={handleNewSession}
                  onOpenHistory={() => setHistoryOpen(true)}
                  onOpenEfficiency={() => setEfficiencyOpen(true)}
                  onSwitchToChat={() => setActiveTab("chat")}
                />

                {isCallOpen && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleSendCommand(inputValue);
                    }}
                    className="glass-surface flex items-center gap-3 rounded-2xl px-4 py-3"
                  >
                    <input
                      type="text"
                      value={inputValue}
                      onChange={(e) => setInputValue(e.target.value)}
                      placeholder={
                        uiLang === "fr"
                          ? "Envoyer un message texte ou une URL pendant l'appel..."
                          : "Send a text note or URL during the active live call..."
                      }
                      className="glass-input h-10 flex-1 rounded-xl px-3.5 text-sm text-slate-100 placeholder:text-slate-500"
                    />
                    <GlassButton
                      type="submit"
                      variant="primary"
                      size="md"
                      disabled={!inputValue.trim()}
                      aria-label="Send note to active call"
                    >
                      <ArrowUp className="h-4 w-4" />
                    </GlassButton>
                  </form>
                )}
              </div>
            </div>
          ) : activeTab !== "virtual" ? (
            <div className="flex-1 overflow-y-auto px-4 sm:px-8 py-6">
              {activeTab === "notes" && (
                <NotesPanel
                  notes={notes}
                  language={uiLang}
                  onAddNote={addNote}
                  onUpdateNote={updateNote}
                  onDeleteNote={deleteNote}
                  onStatusToast={(msg, tone) => pushToast(msg, tone)}
                />
              )}
              {activeTab === "media" && (
                <MediaAndCapturesPanel
                  language={uiLang}
                  tracks={tracks}
                  currentTrackIndex={currentTrackIndex}
                  isPlaying={isMusicPlaying}
                  volume={volume}
                  onSelectTrack={(idx) => void playTrackAtIndex(idx)}
                  onTogglePlay={handleToggleMusic}
                  onNextTrack={handleNextTrack}
                  onPrevTrack={handlePrevTrack}
                  onVolumeChange={handleVolumeChange}
                  onUploadTracks={handleUploadTracks}
                  captures={captures}
                  onCaptureNow={(preferDisplay) =>
                    void handleTakeScreenshot(
                      uiLang === "fr" ? "Capture manuelle" : "Manual Capture",
                      preferDisplay
                    )
                  }
                  onDeleteCapture={(id) => {
                    setCaptures((prev) => prev.filter((c) => c.id !== id));
                    pushToast(
                      uiLang === "fr" ? "Capture supprimée" : "Capture removed",
                      "info"
                    );
                  }}
                />
              )}
              {activeTab === "desktop" && (
                <DesktopSetupPanel
                  language={uiLang}
                  onCopySuccess={(label) => pushToast(label, "success")}
                />
              )}
            </div>
          ) : null}

          <div
            className={
              activeTab === "virtual"
                ? "flex-1 overflow-y-auto px-4 sm:px-8 py-6"
                : "hidden"
            }
          >
            <VirtualComputerPanel
              language={uiLang}
              incomingPayload={latestVcPayload}
              onCaptureSnapshot={(label) => void handleTakeScreenshot(label, false)}
            />
          </div>
        </main>
      </div>

      <HistoryDrawer
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        messages={messages}
        language={uiLang}
        onClearSession={handleNewSession}
        onNavigateTab={setActiveTab}
        onCopySuccess={(label) => pushToast(label, "success")}
      />

      <EfficiencyDrawer
        open={efficiencyOpen}
        onClose={() => setEfficiencyOpen(false)}
        language={uiLang}
        onStatusToast={(msg, tone) => pushToast(msg, tone)}
      />

      <ToastRack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
