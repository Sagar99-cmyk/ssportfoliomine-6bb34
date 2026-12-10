import React, { useState, useEffect, useRef } from 'react';
import {
  Bot,
  Send,
  X,
  Loader2,
  Code2,
  GraduationCap,
  Trophy,
  Layers,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Globe,
  Radio,
  CheckCircle2,
  RotateCcw,
  Sparkles,
  Zap,
  Mail,
  Phone,
  MessageCircle,
  Headphones,
  Send as SendIcon,
  CheckCircle2 as CheckIcon,
  Settings,
  User,
  Delete,
  Clock,
} from 'lucide-react';
import { api } from '../services/api';
import { useTheme } from '../context/ThemeContext';
import type { Profile } from '../types';

interface Message {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  timestamp: string;
  isAudioPlaying?: boolean;
  fromCache?: boolean;
  suggestions?: string[];
}

interface AiAssistantModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const SUPPORTED_LANGUAGES = [
  { code: 'en-IN', name: 'English', native: 'English', lang: 'en-IN' },
  { code: 'hi-IN', name: 'Hindi', native: 'हिन्दी', lang: 'hi-IN' },
  { code: 'bn-IN', name: 'Bengali', native: 'বাংলা', lang: 'bn-IN' },
  { code: 'ta-IN', name: 'Tamil', native: 'தமிழ்', lang: 'ta-IN' },
  { code: 'te-IN', name: 'Telugu', native: 'తెలుగు', lang: 'te-IN' },
  { code: 'kn-IN', name: 'Kannada', native: 'ಕನ್ನಡ', lang: 'kn-IN' },
  { code: 'gu-IN', name: 'Gujarati', native: 'ગુજરાતી', lang: 'gu-IN' },
  { code: 'mr-IN', name: 'Marathi', native: 'मराठी', lang: 'mr-IN' },
  { code: 'pa-IN', name: 'Punjabi', native: 'ਪੰਜਾਬੀ', lang: 'pa-IN' },
  { code: 'ml-IN', name: 'Malayalam', native: 'മലയാളം', lang: 'ml-IN' },
  { code: 'od-IN', name: 'Odia', native: 'ଓଡ଼ିଆ', lang: 'od-IN' },
];

const TOP_SUGGESTED_QUESTIONS = [
  {
    id: 'top-1',
    label: "Sagar's flagship Sales Dashboard ($2.4M)",
    badge: 'Power BI & DAX',
    icon: <Layers className="w-3.5 h-3.5 text-amber-400" />,
    question: "Tell me about Sagar's Sales Performance & Customer Analytics Dashboard ($2.4M analyzed, Power BI, MySQL, DAX).",
  },
  {
    id: 'top-2',
    label: 'Core Skills: Power BI, MySQL & Python',
    badge: 'MySQL & Python',
    icon: <Code2 className="w-3.5 h-3.5 text-emerald-400" />,
    question: "What are Sagar's core technical skills in Power BI, Advanced Excel, MySQL, Python (Pandas & NumPy)?",
  },
  {
    id: 'top-3',
    label: 'IT Quiz Winner & NCC Sergeant Rank',
    badge: 'Achievements',
    icon: <Trophy className="w-3.5 h-3.5 text-rose-400" />,
    question: "What are Sagar's achievements — 2nd place IT Quiz and NCC Sergeant 'B' Certificate?",
  },
  {
    id: 'top-4',
    label: 'Presidency College BCA Background',
    badge: 'Education',
    icon: <GraduationCap className="w-3.5 h-3.5 text-sky-400" />,
    question: "Tell me about Sagar's BCA degree at Presidency College, Bengaluru.",
  },
];

const INITIAL_GREETING: Message = {
  id: 'init-1',
  sender: 'assistant',
  text: "Hi! I'm Sagar Singh's portfolio assistant. Ask me about his projects, skills, education, or how to reach him — I'll reply in short, friendly, professional answers.",
  timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
};

export const AiAssistantModal: React.FC<AiAssistantModalProps> = ({ isOpen, onClose }) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const [selectedLanguage, setSelectedLanguage] = useState(SUPPORTED_LANGUAGES[0]);
  const [messages, setMessages] = useState<Message[]>([INITIAL_GREETING]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [ttsLoading, setTtsLoading] = useState<string | null>(null);
  const [autoVoice, setAutoVoice] = useState(true);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [handsFree, setHandsFree] = useState(false);
  const handsFreeRef = useRef(false);
  const hasSpokenIntroRef = useRef(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [profile, setProfile] = useState<Profile | null>(null);
  const [contactOpen, setContactOpen] = useState(false);
  const [contactForm, setContactForm] = useState({ name: '', email: '', subject: 'Portfolio inquiry', message: '' });
  const [contactSending, setContactSending] = useState(false);
  const [contactDone, setContactDone] = useState<string | null>(null);

  const clientCacheRef = useRef<Map<string, string>>(new Map());
  const sessionCacheRef = useRef<Map<string, { reply: string; suggestions: string[] }>>(new Map());
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const currentUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const recognitionRef = useRef<any>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const typewriterTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const SESSION_KEY = 'sagar_chat_session';
  const CACHE_KEY = 'sagar_chat_cache';

  const SpeechRecognition =
    typeof window !== 'undefined' && (window as any).SpeechRecognition
      ? (window as any).SpeechRecognition
      : typeof window !== 'undefined' && (window as any).webkitSpeechRecognition
        ? (window as any).webkitSpeechRecognition
        : null;

  // Load session + cache on open
  useEffect(() => {
    if (!isOpen) return;
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setMessages(prev => (prev.length === 1 && prev[0].id === 'init-1' ? parsed : prev));
        }
      }
    } catch {}
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          for (const [k, v] of Object.entries(parsed)) {
            clientCacheRef.current.set(k, (v as any).reply);
            sessionCacheRef.current.set(k, (v as any) || { reply: v, suggestions: [] });
          }
        }
      }
    } catch {}
  }, [isOpen]);

  // Persist session on change
  useEffect(() => {
    if (!isOpen) return;
    try {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(messages));
    } catch {}
  }, [messages, isOpen]);

  useEffect(() => {
    let cancelled = false;
    api.getProfile().then((p) => { if (!cancelled) setProfile(p); }).catch(() => null);
    return () => { cancelled = true; };
  }, []);

  useEffect(() => { handsFreeRef.current = handsFree; }, [handsFree]);

  // Lock background page scroll while chatbot drawer is open
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  // Auto-speak short & sweet intro using Sagar's voice (Inworld / TTS) when chatbot opens
  useEffect(() => {
    if (!isOpen) {
      hasSpokenIntroRef.current = false;
      return;
    }
    if (autoVoice && !hasSpokenIntroRef.current && messages.length === 1 && messages[0].id === INITIAL_GREETING.id) {
      hasSpokenIntroRef.current = true;
      const timer = setTimeout(() => {
        speakText(INITIAL_GREETING.text, INITIAL_GREETING.id);
      }, 250);
      return () => clearTimeout(timer);
    }
  }, [isOpen]);

  // Clean speech on close/unmount
  useEffect(() => {
    if (!isOpen) {
      stopSpeaking();
      stopVoiceInput();
    }
    return () => {
      stopSpeaking();
      stopVoiceInput();
      if (typewriterTimerRef.current) clearInterval(typewriterTimerRef.current);
    };
  }, [isOpen]);

  const persistCache = () => {
    try {
      const store: Record<string, any> = {};
      clientCacheRef.current.forEach((v, k) => { store[k] = { reply: v, suggestions: sessionCacheRef.current.get(k)?.suggestions || [] }; });
      localStorage.setItem(CACHE_KEY, JSON.stringify(store));
    } catch {}
  };

  // Fast typewriter animation for every assistant message
  const renderTypewriter = (fullText: string, messageId: string, onComplete?: () => void) => {
    if (typewriterTimerRef.current) clearInterval(typewriterTimerRef.current);
    let index = 0;
    const step = Math.max(2, Math.floor(fullText.length / 40));
    typewriterTimerRef.current = setInterval(() => {
      index += step;
      if (index >= fullText.length) {
        clearInterval(typewriterTimerRef.current!);
        typewriterTimerRef.current = null;
        setMessages(prev => prev.map(m => (m.id === messageId ? { ...m, text: fullText } : m)));
        onComplete?.();
      } else {
        setMessages(prev =>
          prev.map(m => (m.id === messageId ? { ...m, text: fullText.slice(0, index) } : m))
        );
      }
    }, 14);
  };

  const handleClearHistory = async () => {
    stopSpeaking();
    stopVoiceInput();
    if (typewriterTimerRef.current) clearInterval(typewriterTimerRef.current);
    clientCacheRef.current.clear();
    sessionCacheRef.current.clear();
    try {
      sessionStorage.removeItem(SESSION_KEY);
      localStorage.removeItem(CACHE_KEY);
    } catch {}
    setMessages([
      { ...INITIAL_GREETING, id: `init-${Date.now()}`, timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) },
    ]);
    setInput('');
    try {
      const baseUrl = api.getApiBaseUrl();
      await fetch(`${baseUrl}/ai/clear-cache`, { method: 'POST' });
    } catch { /* ignore */ }
  };

  // ---------- TTS (browser voice primary, Sarvam fallback) ----------
  const speakText = (text: string, messageId: string) => {
    stopSpeaking();
    // Strip markdown and special symbols so TTS speaks naturally
    const cleanText = text
      .replace(/[#*_`~>|[\]()]/g, ' ')
      .replace(/[•·—–]/g, ', ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!cleanText) return;

    setTtsLoading(messageId);
    setMessages(prev => prev.map(m => (m.id === messageId ? { ...m, isAudioPlaying: true } : { ...m, isAudioPlaying: false })));

    const synth = window.speechSynthesis;
    if (synth) {
      try {
        synth.cancel();
        const utterance = new SpeechSynthesisUtterance(cleanText);
        utterance.lang = selectedLanguage.lang;
        utterance.rate = 1.05;
        utterance.pitch = 1.0;
        const voices = synth.getVoices();
        const match = voices.find(v => v.lang && v.lang.startsWith(selectedLanguage.lang.split('-')[0]));
        if (match) utterance.voice = match;

        currentUtteranceRef.current = utterance;

        utterance.onstart = () => {
          setTtsLoading(null);
        };
        utterance.onend = () => {
          setMessages(prev => prev.map(m => (m.id === messageId ? { ...m, isAudioPlaying: false } : m)));
          setTtsLoading(null);
          currentUtteranceRef.current = null;
          if (handsFreeRef.current) setTimeout(() => { if (handsFreeRef.current) startVoiceInput(); }, 500);
        };
        utterance.onerror = () => {
          setMessages(prev => prev.map(m => (m.id === messageId ? { ...m, isAudioPlaying: false } : m)));
          setTtsLoading(null);
          currentUtteranceRef.current = null;
        };
        synth.speak(utterance);
        return;
      } catch (err) { console.warn('Browser TTS error:', err); }
    }
    playServerTts(messageId, text);
  };

  const playServerTts = async (messageId: string, text: string) => {
    try {
      const baseUrl = api.getApiBaseUrl();
      const res = await fetch(`${baseUrl}/assistant/tts`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, languageCode: selectedLanguage.code }),
      });
      const payload = await res.json();
      if (!res.ok || !payload?.success) throw new Error(payload?.error || 'Speech synthesis failed');
      const audioUrl = `data:${payload.data.mimeType || 'audio/mpeg'};base64,${payload.data.audioBase64}`;
      const audio = new Audio(audioUrl);
      audio.onended = () => {
        setMessages(prev => prev.map(m => (m.id === messageId ? { ...m, isAudioPlaying: false } : m)));
        setTtsLoading(null);
        if (handsFreeRef.current) setTimeout(() => { if (handsFreeRef.current) startVoiceInput(); }, 500);
      };
      audio.onerror = () => { setMessages(prev => prev.map(m => (m.id === messageId ? { ...m, isAudioPlaying: false } : m))); setTtsLoading(null); };
      audio.play().catch(() => setTtsLoading(null));
    } catch (err: any) {
      console.warn('Server TTS fallback error:', err);
      setTtsLoading(null);
    }
  };

  const stopSpeaking = () => {
    try { window.speechSynthesis.cancel(); } catch {}
    currentUtteranceRef.current = null;
    setMessages(prev => prev.map(m => ({ ...m, isAudioPlaying: false })));
    setTtsLoading(null);
  };

  // ---------- Voice input (Web Speech API free, Sarvam fallback) ----------
  const startVoiceInput = async () => {
    stopSpeaking();
    if (SpeechRecognition) {
      const recognition = new SpeechRecognition();
      recognition.lang = selectedLanguage.lang;
      recognition.continuous = false;
      recognition.interimResults = false;
      recognitionRef.current = recognition;

      recognition.onresult = async (event: any) => {
        const transcript = Array.from(event.results).map((r: any) => r[0].transcript).join('');
        if (transcript && transcript.trim()) {
          setIsRecording(false);
          if (recordTimerRef.current) clearInterval(recordTimerRef.current);
          setRecordingSeconds(0);
          recognitionRef.current = null;
          handleSend(transcript.trim());
        }
      };
      recognition.onerror = () => {
        setIsRecording(false);
        if (recordTimerRef.current) clearInterval(recordTimerRef.current);
        setRecordingSeconds(0);
        recognitionRef.current = null;
        startMediaRecorderFallback();
      };
      recognition.onend = () => { if (isRecording) { setIsRecording(false); if (recordTimerRef.current) clearInterval(recordTimerRef.current); setRecordingSeconds(0); recognitionRef.current = null; } };

      try {
        setIsRecording(true);
        setRecordingSeconds(0);
        recordTimerRef.current = window.setInterval(() => setRecordingSeconds(s => s + 1), 1000);
        recognition.start();
      } catch { setIsRecording(false); startMediaRecorderFallback(); }
      return;
    }
    startMediaRecorderFallback();
  };

  const startMediaRecorderFallback = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioChunksRef.current = [];
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      mediaRecorder.ondataavailable = e => { if (e.data.size > 0) audioChunksRef.current.push(e.data); };
      mediaRecorder.onstop = async () => {
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/wav' });
        stream.getTracks().forEach(track => track.stop());
        const reader = new FileReader();
        reader.readAsDataURL(audioBlob);
        reader.onloadend = async () => {
          const base64Data = (reader.result as string).split(',')[1];
          if (!base64Data) return;
          setLoading(true);
          try {
            const sttRes = await api.sarvamStt(base64Data, selectedLanguage.code);
            if (sttRes.transcript && sttRes.transcript.trim()) handleSend(sttRes.transcript.trim());
          } catch { console.warn('STT Error'); } finally { setLoading(false); }
        };
      };
      mediaRecorder.start();
      setIsRecording(true);
      setRecordingSeconds(0);
      recordTimerRef.current = window.setInterval(() => setRecordingSeconds(s => s + 1), 1000);
    } catch { alert('Microphone permission required for voice input.'); setIsRecording(false); }
  };

  const stopVoiceInput = () => {
    stopSpeaking();
    if (recognitionRef.current) { try { recognitionRef.current.stop(); } catch {} recognitionRef.current = null; }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') mediaRecorderRef.current.stop();
    setIsRecording(false);
    if (recordTimerRef.current) clearInterval(recordTimerRef.current);
    setRecordingSeconds(0);
  };

  // ---------- Send message ----------
  const handleSend = async (questionText?: string) => {
    const textToSend = questionText || input.trim();
    if (!textToSend || loading) return;

    const cacheKey = `${selectedLanguage.code}_${textToSend.toLowerCase()}`;
    const userMessage: Message = {
      id: `user-${Date.now()}`,
      sender: 'user',
      text: textToSend,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages(prev => [...prev, userMessage]);
    if (!questionText) setInput('');

    // Session + cookie-like cache hit → instant reply
    const cached = sessionCacheRef.current.get(cacheKey) || (clientCacheRef.current.get(cacheKey) ? { reply: clientCacheRef.current.get(cacheKey)!, suggestions: [] } : null);
    if (cached) {
      const assistantMsgId = `ai-${Date.now()}`;
      setMessages(prev => [...prev, { id: assistantMsgId, sender: 'assistant', text: '', timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), fromCache: true, suggestions: cached.suggestions }]);
      renderTypewriter(cached.reply, assistantMsgId, () => {
        if (autoVoice) speakText(cached.reply, assistantMsgId);
      });
      return;
    }

    setLoading(true);
    try {
      const history = messages.filter((m) => m.sender === 'user' || m.sender === 'assistant').slice(-8).map((m) => ({ role: m.sender, content: m.text }));
      const baseUrl = api.getApiBaseUrl();
      const response = await fetch(`${baseUrl}/assistant/chat`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: textToSend, languageCode: selectedLanguage.code, languageName: selectedLanguage.name, history }),
      });
      const payload = await response.json();
      if (!response.ok || !payload?.success) throw new Error(payload?.error || 'The portfolio assistant is temporarily unavailable.');
      const reply = payload.data?.reply || payload.reply || 'No response generated.';
      const suggestions = Array.isArray(payload.data?.suggestions) ? payload.data.suggestions : [];

      clientCacheRef.current.set(cacheKey, reply);
      sessionCacheRef.current.set(cacheKey, { reply, suggestions });
      persistCache();

      const assistantMsgId = `ai-${Date.now()}`;
      setMessages(prev => [...prev, { id: assistantMsgId, sender: 'assistant', text: '', timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), fromCache: false, suggestions }]);
      renderTypewriter(reply, assistantMsgId, () => {
        if (autoVoice) speakText(reply, assistantMsgId);
      });
    } catch (err: any) {
      setMessages(prev => [...prev, { id: `err-${Date.now()}`, sender: 'assistant', text: err.message || 'Sorry, I encountered an issue. Please try again.', timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }]);
    } finally {
      setLoading(false);
      if (handsFreeRef.current && !autoVoice) setTimeout(() => { if (handsFreeRef.current) startVoiceInput(); }, 300);
    }
  };

  // ---------- Contact ----------
  const contactEmail = profile?.email || 'sirroshan999@gmail.com';
  const contactPhoneRaw = profile?.phone || '+91 7892570634';
  const contactPhone = String(contactPhoneRaw).replace(/[^\d+]/g, '');
  const waNumber = contactPhone.replace(/^\+/, '');
  const mailtoHref = `mailto:${contactEmail}?subject=${encodeURIComponent(contactForm.subject || 'Portfolio inquiry')}`;
  const telHref = `tel:${contactPhone}`;
  const waHref = `https://wa.me/${waNumber}`;

  const sendContact = async () => {
    if (!contactForm.name.trim() || !contactForm.email.trim() || !contactForm.message.trim()) {
      setContactDone('Please fill in your name, email and message.');
      return;
    }
    setContactSending(true); setContactDone(null);
    try {
      await api.sendMessage({ name: contactForm.name.trim(), email: contactForm.email.trim(), subject: contactForm.subject.trim() || 'Portfolio inquiry', message: contactForm.message.trim() });
      setContactDone('Your message was sent to Sagar. He can reply by email.');
      setContactForm((f) => ({ ...f, message: '' }));
    } catch (err: any) { setContactDone(err?.message || 'Could not send your message right now.'); }
    finally { setContactSending(false); }
  };

  const speaking = ttsLoading !== null || messages.some((m) => m.isAudioPlaying);

  if (!isOpen) return null;

  const isAnySpeaking = messages.some((m) => m.isAudioPlaying);
  const botStatusLabel = isRecording
    ? 'LISTENING · VOICE INPUT'
    : isAnySpeaking
      ? 'SPEAKING · AUDIO ACTIVE'
      : loading
        ? 'THINKING · GENERATING'
        : 'ONLINE · READY TO ASSIST';

  return (
    <>
      <div className="fixed inset-0 z-40 bg-[#1A1C1B]/30 backdrop-blur-sm" onClick={onClose} />

      {/* Right-side slide-in Aether AI chat panel (auto-adapts to Light & Dark mode) */}
      <div
        className={`fixed right-0 top-0 z-50 h-screen w-full sm:w-[560px] backdrop-blur-xl shadow-2xl flex flex-col overflow-hidden ${
          isDark
            ? 'bg-[#141413]/95 border-l border-white/15 text-[#F7F7F5]'
            : 'bg-[#F7F7F5]/95 border-l border-[#D9D9D6] text-[#1A1C1B]'
        }`}
      >
        {isDark && (
          <>
            <img
              src="https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=1200&q=80"
              alt=""
              aria-hidden="true"
              className="absolute inset-0 w-full h-full object-cover opacity-25 pointer-events-none z-0"
            />
            <div className="absolute inset-0 bg-[#141413]/75 backdrop-blur-sm pointer-events-none z-0" />
          </>
        )}
        {/* Header with Animated Robot Mascot */}
        <div className={`relative z-10 px-5 py-3.5 border-b backdrop-blur-md flex items-center justify-between shrink-0 ${
          isDark ? 'border-white/15 bg-[#141413]/85' : 'border-[#D9D9D6] bg-white/85'
        }`}>
          <div className="flex items-center gap-3 min-w-0">
            <div className="relative w-11 h-11 flex items-center justify-center shrink-0">
              <div className="absolute inset-0 rounded-full border border-dashed border-[#FF7417]/70 animate-[spin_12s_linear_infinite]" />
              <div className={`w-9 h-9 rounded-full bg-[#252525] text-white flex items-center justify-center shadow-sm border border-[#FF7417]/60 ${isAnySpeaking || loading ? 'animate-pulse' : ''}`}>
                <Bot className="w-5 h-5 text-[#FF7417]" />
              </div>
              <span className={`absolute bottom-0.5 right-0.5 w-2.5 h-2.5 rounded-full border-2 ${isDark ? 'border-[#141413]' : 'border-white'} ${isAnySpeaking ? 'bg-[#FF7417] animate-ping' : isRecording ? 'bg-rose-500 animate-pulse' : 'bg-[#236B3D]'}`} />
            </div>
            <div className="min-w-0">
              <h3 className={`font-bold text-sm truncate ${isDark ? 'text-[#F7F7F5]' : 'text-[#1A1C1B]'}`}>Aether AI · Sagar's Copilot</h3>
              <span className={`inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold tracking-wide uppercase ${isDark ? 'text-emerald-400' : 'text-[#236B3D]'}`}>
                {botStatusLabel}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={() => { setContactOpen((v) => !v); setContactDone(null); }}
              className={`p-2 rounded-xl backdrop-blur-md border transition-all cursor-pointer ${
                isDark
                  ? 'bg-white/5 border-white/15 text-stone-300 hover:text-[#FF7417] hover:border-[#FF7417]'
                  : 'bg-white/60 border-[#D9D9D6] text-[#5D5F5D] hover:text-[#FF7417] hover:border-[#FF7417]'
              }`}
              title="Contact — email, call or WhatsApp"
            >
              <MessageCircle className="w-4 h-4" />
            </button>
            <button
              onClick={() => setSettingsOpen(true)}
              className={`p-2 rounded-xl backdrop-blur-md border transition-all cursor-pointer ${
                isDark
                  ? 'bg-white/5 border-white/15 text-stone-300 hover:text-[#FF7417] hover:border-[#FF7417]'
                  : 'bg-white/60 border-[#D9D9D6] text-[#5D5F5D] hover:text-[#FF7417] hover:border-[#FF7417]'
              }`}
              title="Settings"
            >
              <Settings className="w-4 h-4" />
            </button>
            <button
              onClick={onClose}
              className={`p-2 rounded-xl backdrop-blur-md border transition-all cursor-pointer ${
                isDark
                  ? 'bg-white/5 border-white/15 text-stone-300 hover:text-white hover:border-white/40'
                  : 'bg-white/60 border-[#D9D9D6] text-[#5D5F5D] hover:text-[#1A1C1B] hover:border-[#1A1C1B]'
              }`}
              title="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Settings Sheet */}
        {settingsOpen && (
          <div className={`absolute inset-0 z-20 backdrop-blur-xl border-t flex flex-col ${
            isDark
              ? 'bg-[#141413]/95 border-white/15 text-[#F7F7F5]'
              : 'bg-[#F7F7F5]/95 border-[#D9D9D6] text-[#1A1C1B]'
          }`}>
            <div className={`px-5 py-3.5 border-b flex items-center justify-between ${
              isDark ? 'border-white/15 bg-[#141413]/90' : 'border-[#D9D9D6] bg-white/80'
            }`}>
              <h3 className={`font-semibold text-sm ${isDark ? 'text-[#F7F7F5]' : 'text-[#1A1C1B]'}`}>Settings</h3>
              <button
                onClick={() => setSettingsOpen(false)}
                className={`p-2 rounded-xl border transition-colors cursor-pointer ${
                  isDark
                    ? 'bg-white/5 border-white/15 text-stone-300 hover:text-white'
                    : 'bg-white/60 border-[#D9D9D6] text-[#5D5F5D] hover:text-[#1A1C1B]'
                }`}
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="px-5 py-4 space-y-4 overflow-y-auto overscroll-contain flex-1">
              <div className="space-y-2">
                <label className={`text-[11px] font-mono uppercase tracking-wider flex items-center gap-2 ${isDark ? 'text-stone-400' : 'text-[#5D5F5D]'}`}>
                  <Globe className="w-3 h-3" /> Language
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {SUPPORTED_LANGUAGES.map(lang => (
                    <button
                      key={lang.code}
                      onClick={() => setSelectedLanguage(lang)}
                      className={`px-2 py-1.5 rounded-lg text-xs font-medium shrink-0 transition-all cursor-pointer ${
                        selectedLanguage.code === lang.code
                          ? isDark
                            ? 'bg-[#FF7417]/20 text-[#FF7417] border border-[#FF7417] font-bold'
                            : 'bg-[#FFEDE6] text-[#793100] border border-[#FF7417] font-bold'
                          : isDark
                            ? 'bg-white/5 text-stone-300 hover:text-white border border-white/15 hover:border-[#FF7417]'
                            : 'bg-white/70 text-[#5D5F5D] hover:text-[#1A1C1B] border border-[#D9D9D6] hover:border-[#FF7417]'
                      }`}
                    >
                      {lang.native}
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-2">
                <label className={`text-[11px] font-mono uppercase tracking-wider flex items-center gap-2 ${isDark ? 'text-stone-400' : 'text-[#5D5F5D]'}`}>
                  <Volume2 className="w-3 h-3" /> Voice
                </label>
                <button
                  onClick={() => { setAutoVoice(!autoVoice); setSettingsOpen(false); }}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border transition-all cursor-pointer ${
                    autoVoice
                      ? isDark
                        ? 'bg-[#FF7417]/20 text-[#FF7417] border-[#FF7417]'
                        : 'bg-[#FFEDE6] text-[#793100] border-[#FF7417]'
                      : isDark
                        ? 'bg-white/5 text-stone-300 border-white/15 hover:text-white'
                        : 'bg-white/70 text-[#5D5F5D] border-[#D9D9D6] hover:text-[#1A1C1B]'
                  }`}
                >
                  <span className="text-sm font-medium">Auto-speak replies</span>
                  <span className="text-[10px] font-mono font-bold">{autoVoice ? 'ON' : 'OFF'}</span>
                </button>
                <button
                  onClick={() => {
                    const next = !handsFree;
                    setHandsFree(next);
                    if (next) startVoiceInput();
                    else stopVoiceInput();
                    setSettingsOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border transition-all cursor-pointer ${
                    handsFree
                      ? isDark
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50'
                        : 'bg-[#E2F3E8] text-[#144525] border-[#236B3D]'
                      : isDark
                        ? 'bg-white/5 text-stone-300 border-white/15 hover:text-white'
                        : 'bg-white/70 text-[#5D5F5D] border-[#D9D9D6] hover:text-[#1A1C1B]'
                  }`}
                >
                  <span className="text-sm font-medium">Hands-free voice conversation</span>
                  <span className="text-[10px] font-mono font-bold">{handsFree ? 'ON' : 'OFF'}</span>
                </button>
              </div>
              <div className="space-y-2">
                <label className={`text-[11px] font-mono uppercase tracking-wider flex items-center gap-2 ${isDark ? 'text-stone-400' : 'text-[#5D5F5D]'}`}>
                  <Clock className="w-3 h-3" /> Session & Cache
                </label>
                <button
                  onClick={() => { handleClearHistory(); setSettingsOpen(false); }}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border text-sm transition-colors cursor-pointer ${
                    isDark
                      ? 'border-white/15 bg-white/5 text-stone-200 hover:border-rose-500/60'
                      : 'border-[#D9D9D6] bg-white/70 text-[#1A1C1B] hover:border-[#BA1A1A]'
                  }`}
                >
                  <span>Clear chat history, session & cache</span>
                  <Delete className="w-4 h-4 text-rose-400" />
                </button>
                <div className={`text-xs leading-relaxed ${isDark ? 'text-stone-400' : 'text-[#5D5F5D]'}`}>
                  Replies are cached in your browser session (fast repeat answers) and localStorage so similar questions reply instantly.
                </div>
              </div>
              <div className="space-y-2">
                <label className={`text-[11px] font-mono uppercase tracking-wider flex items-center gap-2 ${isDark ? 'text-stone-400' : 'text-[#5D5F5D]'}`}>
                  <User className="w-3 h-3" /> Privacy
                </label>
                <div className={`text-xs leading-relaxed ${isDark ? 'text-stone-400' : 'text-[#5D5F5D]'}`}>
                  I only share Sagar's verified public portfolio details.<br />
                  Admin credentials, internal system info and private data are never shared.
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Suggested questions */}
        {!settingsOpen && (
          <>
          <div className={`relative z-10 px-4 py-2.5 backdrop-blur-md border-b space-y-1.5 shrink-0 ${
            isDark ? 'bg-[#141413]/75 border-white/15' : 'bg-white/60 border-[#D9D9D6]'
          }`}>
            <div className={`flex items-center justify-between text-[11px] font-mono ${isDark ? 'text-stone-400' : 'text-[#5D5F5D]'}`}>
              <span className={`flex items-center gap-1.5 font-bold uppercase tracking-wider ${isDark ? 'text-[#FF7417]' : 'text-[#793100]'}`}>
                <Sparkles className="w-3.5 h-3.5 text-[#FF7417]" /> Quick Start
              </span>
              <span className="text-[10px]">Tap to ask</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {TOP_SUGGESTED_QUESTIONS.map(q => (
                <button
                  key={q.id}
                  onClick={() => handleSend(q.question)}
                  disabled={loading}
                  className={`flex items-center gap-2 px-3 py-1.5 rounded-xl backdrop-blur-md border text-left transition-all cursor-pointer disabled:opacity-50 group shadow-xs ${
                    isDark
                      ? 'bg-white/5 hover:bg-white/10 border-white/15 hover:border-[#FF7417]'
                      : 'bg-white/70 hover:bg-white border-[#D9D9D6] hover:border-[#FF7417]'
                  }`}
                >
                  <div className={`p-1 rounded-lg shrink-0 ${isDark ? 'bg-[#FF7417]/15' : 'bg-[#FFEDE6]'}`}>{q.icon}</div>
                  <div className="min-w-0 flex-1">
                    <div className={`text-xs font-semibold truncate ${isDark ? 'text-[#F7F7F5] group-hover:text-[#FF7417]' : 'text-[#1A1C1B] group-hover:text-[#793100]'}`}>{q.label}</div>
                    <div className={`text-[10px] font-mono truncate ${isDark ? 'text-stone-400' : 'text-[#5D5F5D]'}`}>{q.badge}</div>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Messages */}
          <div className="relative z-10 flex-1 overflow-y-auto overscroll-contain p-5 space-y-4">
            {messages.map(msg => {
              const isUser = msg.sender === 'user';
              return (
                <div key={msg.id} className={`flex flex-col ${isUser ? 'items-end' : 'items-start'} space-y-1`}>
                  <div className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                    isUser
                      ? 'bg-[#FF7417] text-white shadow-sm'
                      : isDark
                        ? 'bg-[#1E1F1E]/90 backdrop-blur-md border border-white/15 text-[#F7F7F5] shadow-sm'
                        : 'bg-white/90 backdrop-blur-md border border-[#D9D9D6] text-[#1A1C1B] shadow-xs'
                  }`}>
                    <p className="whitespace-pre-wrap">{msg.text || '...'}</p>
                    {!isUser && (
                      <>
                        <div className={`mt-2 pt-2 border-t flex items-center justify-between gap-3 text-xs ${isDark ? 'border-white/10' : 'border-[#D9D9D6]/70'}`}>
                          <button
                            onClick={() => speakText(msg.text, msg.id)}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono font-medium transition-all cursor-pointer ${
                              msg.isAudioPlaying
                                ? isDark
                                  ? 'bg-[#FF7417]/20 text-[#FF7417] border border-[#FF7417]'
                                  : 'bg-[#FFEDE6] text-[#793100] border border-[#FF7417]'
                                : ttsLoading === msg.id
                                  ? isDark
                                    ? 'bg-[#FF7417]/15 text-[#FF7417] border border-[#FF7417]/60'
                                    : 'bg-[#FFEDE6]/70 text-[#793100] border border-[#FF7417]/60'
                                  : isDark
                                    ? 'bg-white/5 text-stone-300 hover:text-white border border-white/15 hover:border-[#FF7417]'
                                    : 'bg-white/60 backdrop-blur-sm text-[#5D5F5D] hover:text-[#1A1C1B] border border-[#D9D9D6] hover:border-[#FF7417]'
                            }`}
                          >
                            {ttsLoading === msg.id ? (
                              <><Loader2 className="w-3 h-3 animate-spin text-[#FF7417]" /><span>Preparing voice...</span></>
                            ) : msg.isAudioPlaying ? (
                              <><Radio className="w-3 h-3 text-[#FF7417] animate-pulse" /><span>Speaking</span></>
                            ) : (
                              <><Volume2 className="w-3 h-3 text-[#FF7417]" /><span>Listen</span></>
                            )}
                          </button>
                          <div className={`flex items-center gap-1.5 text-[10px] font-mono ${isDark ? 'text-stone-400' : 'text-[#5D5F5D]'}`}>
                            {msg.fromCache && <span className={`flex items-center gap-0.5 ${isDark ? 'text-emerald-400' : 'text-[#236B3D]'}`}><Zap className="w-2.5 h-2.5" /> Cached</span>}
                            <span>{msg.timestamp}</span>
                          </div>
                        </div>
                        {msg.suggestions && msg.suggestions.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            <span className={`text-[10px] font-mono ${isDark ? 'text-stone-400' : 'text-[#5D5F5D]'}`}>You could also ask:</span>
                            {msg.suggestions.map((s, i) => (
                              <button
                                key={i}
                                onClick={() => handleSend(s)}
                                className={`px-2.5 py-1 rounded-full border text-[10px] font-medium transition-colors cursor-pointer ${
                                  isDark
                                    ? 'border-white/15 bg-white/5 text-stone-200 hover:border-[#FF7417] hover:bg-[#FF7417]/15 hover:text-[#FF7417]'
                                    : 'border-[#D9D9D6] bg-white/60 backdrop-blur-sm text-[#1A1C1B] hover:border-[#FF7417] hover:bg-[#FFEDE6]/60 hover:text-[#793100]'
                                }`}
                              >
                                {s}
                              </button>
                            ))}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                  {isUser && <span className={`text-[10px] font-mono px-1 ${isDark ? 'text-stone-400' : 'text-[#5D5F5D]'}`}>{msg.timestamp}</span>}
                </div>
              );
            })}
            {loading && (
              <div className={`flex items-center gap-2 text-xs backdrop-blur-md border w-fit px-4 py-2.5 rounded-2xl ${
                isDark ? 'bg-[#1E1F1E]/90 border-white/15 text-stone-300' : 'bg-white/80 border-[#D9D9D6] text-[#5D5F5D]'
              }`}>
                <Loader2 className="w-4 h-4 animate-spin text-[#FF7417]" />
                <span>Thinking in {selectedLanguage.native}...</span>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Contact panel */}
          {contactOpen && (
            <div className="mx-5 my-2 rounded-2xl border border-[#D9D9D6] bg-white/90 backdrop-blur-md p-3 space-y-2 shrink-0">
              <div className="flex flex-wrap gap-2">
                <a href={mailtoHref} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-[#D9D9D6] bg-white/60 text-[11px] text-[#793100] hover:border-[#FF7417]"><Mail className="w-3.5 h-3.5" /> Email {contactEmail.split('@')[0]}</a>
                <a href={telHref} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-[#D9D9D6] bg-white/60 text-[11px] text-[#236B3D] hover:border-[#236B3D]"><Phone className="w-3.5 h-3.5" /> Call {contactPhoneRaw}</a>
                <a href={waHref} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-[#D9D9D6] bg-white/60 text-[11px] text-[#1A1C1B] hover:border-[#FF7417]"><MessageCircle className="w-3.5 h-3.5" /> WhatsApp</a>
              </div>
              <div className="grid sm:grid-cols-2 gap-2">
                <input value={contactForm.name} onChange={e => setContactForm((f) => ({ ...f, name: e.target.value }))} placeholder="Your name" className="h-9 px-2.5 rounded-xl border border-[#D9D9D6] bg-white text-xs text-[#1A1C1B] focus:outline-none focus:border-[#FF7417] transition-colors" />
                <input value={contactForm.email} onChange={e => setContactForm((f) => ({ ...f, email: e.target.value }))} placeholder="Your email" className="h-9 px-2.5 rounded-xl border border-[#D9D9D6] bg-white text-xs text-[#1A1C1B] focus:outline-none focus:border-[#FF7417] transition-colors" />
                <input value={contactForm.subject} onChange={e => setContactForm((f) => ({ ...f, subject: e.target.value }))} placeholder="Subject" className="h-9 px-2.5 rounded-xl border border-[#D9D9D6] bg-white text-xs text-[#1A1C1B] focus:outline-none focus:border-[#FF7417] transition-colors sm:col-span-2" />
                <textarea value={contactForm.message} onChange={e => setContactForm((f) => ({ ...f, message: e.target.value }))} placeholder="Message to Sagar" rows={2} className="px-2.5 py-1.5 rounded-xl border border-[#D9D9D6] bg-white text-xs text-[#1A1C1B] focus:outline-none focus:border-[#FF7417] transition-colors resize-y sm:col-span-2" />
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] text-[#5D5F5D]">{contactDone || 'Your message goes to Sagar’s real inbox.'}</span>
                <button onClick={sendContact} disabled={contactSending} className="h-8 px-3 rounded-xl bg-[#252525] text-white text-[11px] font-semibold flex items-center gap-1.5 disabled:opacity-50 hover:opacity-90 cursor-pointer">
                  {contactSending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <SendIcon className="w-3.5 h-3.5" />} Send
                </button>
              </div>
              {contactDone && contactDone.startsWith('Your message was sent') && <span className="flex items-center gap-1 text-[10px] text-[#236B3D]"><CheckIcon className="w-3 h-3" /> sent</span>}
            </div>
          )}

          {/* Input bar */}
          <div className={`relative z-10 p-4 backdrop-blur-md border-t shrink-0 ${
            isDark ? 'bg-[#141413]/85 border-white/15' : 'bg-white/80 border-[#D9D9D6]'
          }`}>
            {isRecording && (
              <div className={`mb-2 px-3 py-1.5 rounded-xl border flex items-center justify-between text-xs ${
                isDark ? 'bg-[#FF7417]/15 border-[#FF7417]/50 text-[#FF7417]' : 'bg-[#FFEDE6] border-[#FF7417]/50 text-[#793100]'
              }`}>
                <div className="flex items-center gap-2"><span className="w-2 h-2 rounded-full bg-[#FF7417] animate-ping" /><span>Listening in {selectedLanguage.native}... ({recordingSeconds}s)</span></div>
                <button onClick={stopVoiceInput} className={`font-bold underline cursor-pointer ${isDark ? 'text-white' : 'text-[#1A1C1B]'}`}>Done</button>
              </div>
            )}
            <div className="flex items-center gap-2">
              <button
                onClick={isRecording ? stopVoiceInput : startVoiceInput}
                disabled={loading}
                className={`p-3 rounded-2xl border transition-all cursor-pointer flex items-center justify-center shrink-0 ${
                  isRecording
                    ? 'bg-[#FF7417] text-white border-[#FF7417] animate-pulse shadow-md'
                    : isDark
                      ? 'bg-white/5 backdrop-blur-md text-stone-300 border-white/15 hover:border-[#FF7417] hover:text-[#FF7417]'
                      : 'bg-white/70 backdrop-blur-md text-[#5D5F5D] border-[#D9D9D6] hover:border-[#FF7417] hover:text-[#FF7417]'
                }`}
                title={isRecording ? 'Stop voice input' : 'Speak (free browser voice)'}
              >
                {isRecording ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
              </button>
              <input
                type="text" value={input} onChange={e => setInput(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && !e.shiftKey && handleSend()}
                placeholder={`Ask Aether Bot in ${selectedLanguage.native}...`} disabled={loading}
                className={`flex-1 border rounded-2xl px-4 py-3 text-sm focus:outline-none focus:border-[#FF7417] transition-colors ${
                  isDark
                    ? 'bg-white/5 border-white/15 text-[#F7F7F5] placeholder-stone-400'
                    : 'bg-white/90 border-[#D9D9D6] text-[#1A1C1B] placeholder-[#5D5F5D]'
                }`}
              />
              <button
                onClick={() => handleSend()} disabled={loading || !input.trim()}
                className="p-3 rounded-2xl bg-[#FF7417] text-white font-semibold disabled:opacity-40 disabled:cursor-not-allowed hover:opacity-90 transition-all shadow-sm cursor-pointer shrink-0"
                title="Send"
              >
                <Send className="w-5 h-5" />
              </button>
            </div>
          </div>
          </>
        )}
      </div>
    </>
  );
};
