import React, { useState, useCallback, useRef, useEffect } from 'react';
import { ArrowRight } from 'lucide-react';
import { motion } from 'motion/react';
import { SoundButton } from './BackgroundMusic';
import { Welcome3DRedWave } from './Welcome3DRedWave';

const startGalaxyWarpSound = (): (() => void) => {
  const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
  if (!AudioCtx) return () => {};

  let ctx: AudioContext | null = null;
  try {
    ctx = new AudioCtx();
  } catch {
    return () => {};
  }

  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }

  const now = ctx.currentTime;
  const master = ctx.createGain();
  master.gain.setValueAtTime(0.001, now);
  master.gain.linearRampToValueAtTime(0.28, now + 0.75);
  master.gain.setValueAtTime(0.28, now + 3.2);
  master.gain.exponentialRampToValueAtTime(0.0008, now + 4.45);
  master.connect(ctx.destination);

  // 1. Deep cosmic sub-bass drone
  [55, 82.41].forEach((freq, i) => {
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.18, now + 3.2);
    g.gain.setValueAtTime(i === 0 ? 0.4 : 0.2, now);
    osc.connect(g);
    g.connect(master);
    osc.start(now);
    osc.stop(now + 4.55);
  });

  // 2. Smooth nebula harmonic pad (A major 9th space chord)
  const padFilter = ctx.createBiquadFilter();
  padFilter.type = 'lowpass';
  padFilter.frequency.setValueAtTime(340, now);
  padFilter.frequency.exponentialRampToValueAtTime(2100, now + 2.5);
  padFilter.frequency.exponentialRampToValueAtTime(680, now + 4.45);
  padFilter.connect(master);

  [110.0, 164.81, 220.0, 277.18, 329.63, 493.88].forEach((freq, idx) => {
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    osc.detune.setValueAtTime((idx - 2.5) * 4, now);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.085, now + 0.65 + idx * 0.14);
    g.gain.exponentialRampToValueAtTime(0.001, now + 4.45);
    osc.connect(g);
    g.connect(padFilter);
    osc.start(now);
    osc.stop(now + 4.55);
  });

  // 3. Soft starlight chimes
  [
    { t: 0.2, f: 659.25 },
    { t: 0.95, f: 987.77 },
    { t: 1.85, f: 1318.51 },
    { t: 2.75, f: 1661.22 },
  ].forEach(({ t, f }) => {
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f, now + t);
    g.gain.setValueAtTime(0.0001, now + t);
    g.gain.linearRampToValueAtTime(0.065, now + t + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0001, now + t + 1.8);
    osc.connect(g);
    g.connect(master);
    osc.start(now + t);
    osc.stop(now + t + 1.9);
  });

  // 4. Gentle cosmic stardust wind sweep
  try {
    const len = Math.floor(ctx.sampleRate * 4.2);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const ch = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      last = (last + 0.035 * (Math.random() * 2 - 1)) / 1.035;
      ch[i] = last * 1.6;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 1.4;
    bp.frequency.setValueAtTime(180, now);
    bp.frequency.exponentialRampToValueAtTime(1200, now + 2.3);
    bp.frequency.exponentialRampToValueAtTime(280, now + 4.2);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.001, now);
    ng.gain.linearRampToValueAtTime(0.11, now + 1.6);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 4.2);
    noise.connect(bp);
    bp.connect(ng);
    ng.connect(master);
    noise.start(now);
  } catch {}

  let closed = false;
  return () => {
    if (closed || !ctx) return;
    closed = true;
    try {
      const t = ctx.currentTime;
      master.gain.cancelScheduledValues(t);
      master.gain.setTargetAtTime(0.0001, t, 0.12);
      setTimeout(() => {
        ctx?.close().catch(() => {});
      }, 300);
    } catch {}
  };
};

interface WelcomeScreenProps {
  onEnter: () => void;
  onOpenAdmin?: () => void;
}

const InteractiveLetter: React.FC<{ char: string; className?: string; style?: React.CSSProperties }> = ({ char, className, style }) => {
  const [clicked, setClicked] = useState(false);

  return (
    <motion.span
      className={`inline-block pointer-events-auto cursor-pointer select-none ${className || ''}`}
      style={style}
      whileHover={{ y: -6, scale: 1.12, transition: { type: 'spring', stiffness: 450, damping: 12 } }}
      whileTap={{ y: 5, scale: 0.9, rotate: -3 }}
      animate={clicked ? { y: [-12, 5, -2, 0], rotate: [-6, 6, -2, 0], scale: [1.25, 0.95, 1.05, 1] } : {}}
      transition={{ duration: 0.45, ease: 'easeOut' }}
      onClick={(e) => {
        e.stopPropagation();
        setClicked(true);
        setTimeout(() => setClicked(false), 450);
      }}
    >
      {char === ' ' ? '\u00A0' : char}
    </motion.span>
  );
};

// Smooth Real-Time Typing Text Animator with Pre-Reserved Layout (Zero Reflow / Zero Vertical Shift)
const WelcomeTypewriter: React.FC<{
  line1?: string;
  line2?: string;
  speed?: number;
  className?: string;
  style?: React.CSSProperties;
}> = ({
  line1 = 'Welcome to our',
  line2 = 'portfolio',
  speed = 55,
  className = '',
  style,
}) => {
  const [ticks, setTicks] = useState(0);
  const pauseTicks = 3;
  const totalTicks = line1.length + pauseTicks + line2.length;

  React.useEffect(() => {
    setTicks(0);
    let count = 0;
    const timer = setInterval(() => {
      count++;
      setTicks(count);
      if (count >= totalTicks) {
        clearInterval(timer);
      }
    }, speed);

    return () => clearInterval(timer);
  }, [line1, line2, totalTicks, speed]);

  const displayedLine1 = line1.slice(0, Math.min(ticks, line1.length));
  const isLine1Active = ticks <= line1.length + pauseTicks;

  const line2Chars = ticks > line1.length + pauseTicks
    ? Math.min(ticks - (line1.length + pauseTicks), line2.length)
    : 0;
  const displayedLine2 = line2.slice(0, line2Chars);
  const isLine2Active = !isLine1Active;

  return (
    <div
      className={`relative inline-flex flex-col items-center justify-center text-center ${className}`}
      style={style}
    >
      {/* 
        PRE-EXISTING OCCUPIED LAYOUT (GHOST SIZER)
        Renders both line 1 ("Welcome to our") and line 2 ("portfolio") in standard document flow
        with invisible opacity. This reserves the complete 2-line height and spacing right from mount,
        ensuring zero layout shift so 'Data Analytics & BI Engineering' below never moves down!
      */}
      <div
        className="invisible pointer-events-none select-none flex flex-col items-center leading-[1.08] text-center"
        aria-hidden="true"
      >
        <span className="block whitespace-nowrap">{line1}</span>
        <span className="block whitespace-nowrap">{line2}</span>
      </div>

      {/* 
        ACTIVE TYPEWRITER OVERLAY
        Positioned absolutely over the ghost layout.
        Line 1 types first with cursor, then Line 2 types on its dedicated second line.
      */}
      <div className="absolute inset-0 flex flex-col items-center justify-start leading-[1.08] pointer-events-auto text-center">
        {/* Line 1: Welcome to our */}
        <div className="h-1/2 flex items-center justify-center whitespace-nowrap">
          <span>{displayedLine1}</span>
          {isLine1Active && (
            <span className="inline-block w-1 sm:w-1.5 h-[0.85em] ml-1.5 bg-amber-400 animate-pulse align-middle rounded-xs" />
          )}
        </div>

        {/* Line 2: portfolio (Word goes second on its own line) */}
        <div className="h-1/2 flex items-center justify-center whitespace-nowrap">
          <span>{displayedLine2}</span>
          {isLine2Active && (
            <span className="inline-block w-1 sm:w-1.5 h-[0.85em] ml-1.5 bg-amber-400 animate-pulse align-middle rounded-xs" />
          )}
        </div>
      </div>
    </div>
  );
};

export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({ onEnter }) => {
  const [isEntering, setIsEntering] = useState(false);
  const stopSoundRef = useRef<(() => void) | null>(null);
  const timerRef = useRef<number | null>(null);

  // 4.5s Slow-Motion Snow & Galaxy Soundscape Transition (No Black Screen)
  const handleEnter = useCallback(() => {
    if (isEntering) return;
    setIsEntering(true);
    stopSoundRef.current = startGalaxyWarpSound();
    timerRef.current = window.setTimeout(() => {
      stopSoundRef.current?.();
      stopSoundRef.current = null;
      onEnter();
    }, 4500);
  }, [onEnter, isEntering]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) clearTimeout(timerRef.current);
      stopSoundRef.current?.();
    };
  }, []);

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        const tag = (e.target as HTMLElement)?.tagName;
        if (tag !== 'BUTTON' && tag !== 'A') {
          e.preventDefault();
          handleEnter();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleEnter]);

  return (
    <motion.div
      initial={{ opacity: 1 }}
      animate={{ opacity: 1 }}
      className="fixed inset-0 h-[100dvh] z-[100] flex flex-col justify-between overflow-hidden select-none"
      style={{
        background: '#09090b',
        color: '#f5f0eb',
      }}
    >
      {/* 3D Hybrid Milky Way Universe (4.5s slow-motion snow glide directly into portfolio, no black screen) */}
      <Welcome3DRedWave isEntering={isEntering} />

      {/* Subtle warm atmospheric radial glow without dimming the surrounding stars */}
      <div
        className="absolute inset-0 pointer-events-none z-10"
        style={{
          background: 'radial-gradient(circle at 50% 45%, rgba(225,29,72,0.06) 0%, rgba(5,6,12,0.18) 65%, rgba(5,6,12,0.45) 100%)',
        }}
      />

      {/* TOP HEADER - Icon-only Ambient Music Control (Zero text) */}
      <motion.header
        animate={isEntering ? { opacity: 0, y: -16 } : { opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: 'easeOut' }}
        className="relative z-30 w-full px-5 sm:px-12 pt-5 sm:pt-8 flex items-center justify-end max-w-7xl mx-auto pointer-events-none"
        style={{ paddingTop: 'max(1.25rem, env(safe-area-inset-top))' }}
      >
        <div className="pointer-events-auto">
          <SoundButton tone="dark" />
        </div>
      </motion.header>

      {/* Open 3D Cosmic Viewport (Zero Center Text) */}
      <div className="flex-1 pointer-events-none" />

      {/* BOTTOM CONTROL (Stylish Climax Reveal of Enter Portfolio Button) */}
      <motion.footer
        initial={{ opacity: 0, y: 24, scale: 0.92 }}
        animate={
          isEntering
            ? { opacity: 0, y: 18, scale: 0.96 }
            : { opacity: 1, y: 0, scale: 1 }
        }
        transition={{
          duration: isEntering ? 0.2 : 0.75,
          delay: isEntering ? 0 : 1.65,
          ease: [0.16, 1, 0.3, 1],
        }}
        className="relative z-30 w-full px-5 sm:px-12 pb-8 sm:pb-12 flex items-center justify-center max-w-6xl mx-auto pointer-events-none"
        style={{ paddingBottom: 'max(2rem, env(safe-area-inset-bottom))' }}
      >
        {/* Minimal Text-Only Enter Portfolio (No background, no border, compact) */}
        <button
          onClick={handleEnter}
          className="pointer-events-auto group relative px-3 py-1.5 bg-transparent border-0 shadow-none outline-none flex items-center gap-2 text-xs sm:text-sm font-semibold uppercase tracking-[0.22em] text-white/85 hover:text-white active:translate-y-[1px] transition-all duration-150 cursor-pointer focus-visible:outline-none"
        >
          <span className="relative drop-shadow-[0_1px_6px_rgba(0,0,0,0.75)] group-hover:drop-shadow-[0_0_12px_rgba(255,255,255,0.65)] transition-all duration-150">
            Enter Portfolio
          </span>
          <ArrowRight className="relative w-3.5 h-3.5 group-hover:translate-x-1 transition-transform duration-150" />
        </button>
      </motion.footer>
    </motion.div>
  );
};
