import React, { Suspense, useState, useEffect, useRef } from 'react';
import { X, Play, Pause, Volume2, VolumeX, ArrowRight, Mic } from 'lucide-react';
import { motion } from 'motion/react';

const VOICE_INTRO_KEY = 'sagar_voice_intro_seen';

// Lazy 3D avatar with Suspense boundary so it never crashes the page
const Avatar3D = React.lazy(() =>
  import('./VoiceIntro3D').then((mod) => ({ default: mod.default }))
);

interface VoiceIntroProps {
  isOpen: boolean;
  onClose: () => void;
  onEnterChat: () => void;
}

export const VoiceIntro: React.FC<VoiceIntroProps> = ({ isOpen, onClose, onEnterChat }) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [hasFinished, setHasFinished] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const lang = (typeof navigator !== 'undefined' && navigator.language?.startsWith('hi')) ? 'hi' : 'en';
    const src = `/audio/sagar-intro-${lang}.mp3`;
    const audio = new Audio(src);
    audioRef.current = audio;
    audio.muted = isMuted;
    audio.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
    audio.onended = () => { setIsPlaying(false); setHasFinished(true); };

    return () => {
      audio.pause();
      audio.src = '';
      audioRef.current = null;
    };
  }, [isOpen, isMuted]);

  const handleToggleMute = () => {
    const next = !isMuted;
    setIsMuted(next);
    if (audioRef.current) audioRef.current.muted = next;
  };

  const handleSkip = () => {
    if (audioRef.current) { audioRef.current.pause(); audioRef.current.src = ''; }
    setHasFinished(true);
  };

  const handleReplay = () => {
    setHasFinished(false);
    setIsPlaying(false);
    const lang = (typeof navigator !== 'undefined' && navigator.language?.startsWith('hi')) ? 'hi' : 'en';
    const audio = new Audio(`/audio/sagar-intro-${lang}.mp3`);
    audioRef.current = audio;
    audio.muted = isMuted;
    audio.play().then(() => setIsPlaying(true));
    audio.onended = () => { setIsPlaying(false); setHasFinished(true); };
  };

  const handleEnter = () => {
    if (audioRef.current) { audioRef.current.pause(); audioRef.current.src = ''; }
    try { localStorage.setItem(VOICE_INTRO_KEY, 'true'); } catch {}
    onEnterChat();
  };

  if (!isOpen) return null;

  return (
    <>
      {/* Full-screen dark background image for voice intro */}
      <div className="fixed inset-0 z-50 bg-[#050608]">
        <div
          className="absolute inset-0 w-full h-full"
          style={{
            backgroundImage: "url('/audio-dark-bg.jpg')",
            backgroundSize: 'cover',
            backgroundPosition: 'center center',
            backgroundRepeat: 'no-repeat',
          }}
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 90% 80% at 50% 40%, rgba(5,6,8,0.35) 0%, rgba(5,6,8,0.75) 55%, rgba(3,4,6,0.95) 100%)',
          }}
        />
        <div className="absolute inset-0 opacity-15" style={{ pointerEvents: 'none' }}>
          <svg width="100%" height="100%" style={{ display: 'block' }}>
            <defs>
              <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
                <path d="M 40 0 L 0 0 0 40" fill="none" stroke="rgba(225,29,72,0.12)" strokeWidth="1" />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill="url(#grid)" />
          </svg>
        </div>
      </div>

      <motion.div
        initial={{ opacity: 0, scale: 0.92 }}
        animate={{ opacity: 1, scale: 1 }}
        className="fixed inset-0 z-50 flex flex-col items-center justify-center p-6 text-stone-100 pointer-events-none"
      >
        <div className="relative z-10 pointer-events-auto max-w-2xl w-full bg-stone-900/55 backdrop-blur-xl border border-amber-500/30 rounded-[2rem] shadow-2xl overflow-hidden">
          <button
            onClick={onClose}
            className="absolute top-4 right-4 z-20 p-2 rounded-full text-stone-400 hover:text-white hover:bg-stone-800 transition-colors cursor-pointer"
            aria-label="Close voice intro"
          >
            <X className="w-5 h-5" />
          </button>

          {/* 3D Object Area — Suspense wrapped so a model load failure won't crash */}
          <div className="relative h-64 sm:h-80 md:h-96 flex items-center justify-center bg-stone-950/40 border-b border-amber-500/20">
            <div className="w-48 h-48 sm:w-64 sm:h-64 md:w-80 md:h-80 rounded-full bg-stone-800/60 border border-amber-500/20 flex items-center justify-center relative overflow-hidden shadow-[0_0_50px_rgba(225,29,72,0.3)]">
              <Suspense fallback={
                <div className="w-full h-full rounded-full bg-stone-800/60 flex items-center justify-center border border-amber-500/30">
                  <div className="w-12 h-12 rounded-full bg-amber-500/20 border border-amber-500 flex items-center justify-center animate-pulse">
                    <Mic className="w-6 h-6 text-amber-400" />
                  </div>
                </div>
              }>
                <Avatar3D isSpeaking={isPlaying} />
              </Suspense>
              <div className="absolute inset-0 rounded-full border-2 border-amber-500/40 animate-pulse" />
            </div>

            <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-2 px-3 py-1.5 rounded-full bg-amber-900/80 border border-amber-500/50 text-amber-300 text-xs font-mono font-bold backdrop-blur">
              <div className={`w-2 h-2 rounded-full bg-amber-400 ${isPlaying ? 'animate-pulse' : ''}`} />
              <span>{isPlaying ? 'Sagar is speaking…' : hasFinished ? 'Intro complete' : 'Ready to listen'}</span>
            </div>
          </div>

          {/* Title */}
          <div className="px-6 sm:px-8 pt-4 sm:pt-6 text-center">
            <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight leading-tight">
              <span className="block text-amber-400">Hey, I’m Sagar Singh.</span>
              <span className="block text-stone-300">Data Analyst · BI &amp; Portfolio Assistant</span>
            </h2>
            <p className="mt-3 sm:mt-4 text-stone-400 text-sm sm:text-base leading-relaxed">
              Welcome to my portfolio. I’ll walk you through my projects, skills, and how to reach me — in my voice.
              <br />
              Ask anything about my work, or send me a direct message.
            </p>
          </div>

          {/* Audio controls */}
          <div className="px-6 sm:px-8 py-3 sm:py-4 text-center">
            <div className="flex items-center justify-center gap-3">
              <button
                onClick={handleToggleMute}
                className="p-2.5 rounded-full text-stone-400 hover:text-white hover:bg-stone-800 transition-colors cursor-pointer"
                title={isMuted ? 'Unmute' : 'Mute'}
              >
                {isMuted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
              </button>

              {isPlaying && !hasFinished && (
                <button
                  onClick={() => { setIsPlaying(false); audioRef.current?.pause(); }}
                  className="p-2.5 rounded-full bg-rose-600/90 text-white hover:bg-rose-500 transition-colors cursor-pointer"
                  title="Pause"
                >
                  <Pause className="w-5 h-5" />
                </button>
              )}

              {!isPlaying && !hasFinished && (
                <button
                  onClick={() => { setIsPlaying(true); audioRef.current?.play().catch(() => {}); }}
                  className="p-2.5 rounded-full bg-amber-600/90 text-white hover:bg-amber-500 transition-colors cursor-pointer"
                  title="Play"
                >
                  <Play className="w-5 h-5" />
                </button>
              )}

              {hasFinished && (
                <>
                  <button
                    onClick={handleReplay}
                    className="p-2.5 rounded-full text-stone-400 hover:text-amber-400 hover:bg-stone-800 transition-colors cursor-pointer"
                    title="Replay intro"
                  >
                    <Mic className="w-5 h-5" />
                  </button>
                  <button
                    onClick={handleEnter}
                    className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-amber-600 to-rose-700 text-white font-semibold shadow-lg shadow-amber-500/25 hover:from-amber-500 hover:to-rose-600 transition-all cursor-pointer flex items-center gap-2"
                  >
                    Start Chatting <ArrowRight className="w-4 h-4" />
                  </button>
                </>
              )}
            </div>

            {!hasFinished && (
              <p className="mt-2 text-[11px] text-stone-500 font-mono uppercase tracking-wider">
                First-time voice intro • {isPlaying ? 'Playing…' : 'Click play to hear'}
              </p>
            )}
          </div>
        </div>
      </motion.div>

      <div className="fixed inset-0 z-49 bg-black/40 backdrop-blur-sm" onClick={onClose} />
    </>
  );
};
