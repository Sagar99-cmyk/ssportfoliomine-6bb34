import React, { useState, useEffect } from 'react';
import { Sun, Moon, Play } from 'lucide-react';
import { motion } from 'motion/react';
import { SoundButton } from './BackgroundMusic';
import { DemoVideoModal } from './DemoVideoModal';
import { useTheme } from '../context/ThemeContext';

interface NavbarProps {
  onOpenAdmin?: () => void;
  isAdminOpen?: boolean;
}

const NAV_ITEMS = [
  { id: 'skills', label: 'Skills' },
  { id: 'projects', label: 'Projects' },
  { id: 'about', label: 'About' },
  { id: 'education', label: 'Education' },
  { id: 'resume', label: 'Resume' },
  { id: 'contact', label: 'Contact' },
];

export const Navbar: React.FC<NavbarProps> = () => {
  const { theme, toggleTheme } = useTheme();
  const [isDemoOpen, setIsDemoOpen] = useState(false);
  const [introTab, setIntroTab] = useState<'audio' | 'video'>('audio');
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 20);
    };
    const handleOpenIntro = (e: Event) => {
      const detail = (e as CustomEvent<{ tab?: 'audio' | 'video' }>).detail;
      setIntroTab(detail?.tab || 'audio');
      setIsDemoOpen(true);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('open-sagar-intro', handleOpenIntro);
    return () => {
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('open-sagar-intro', handleOpenIntro);
    };
  }, []);

  const jumpToSection = (sectionId: string) => {
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      window.location.hash = `#${sectionId}`;
    }
  };

  return (
    <motion.header
      initial={{ y: -20, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.25, ease: 'easeOut' }}
      className="sticky top-0 z-50 w-full transition-colors duration-200"
      style={{
        background: theme === 'light'
          ? (scrolled ? 'rgba(255,255,255,0.92)' : 'rgba(255,255,255,0.80)')
          : 'transparent',
        backdropFilter: theme === 'light' ? 'blur(22px)' : 'none',
        WebkitBackdropFilter: theme === 'light' ? 'blur(22px)' : 'none',
        borderBottom: theme === 'light' ? '1px solid rgba(0,0,0,0.08)' : 'none',
        boxShadow: theme === 'light' && scrolled ? '0 4px 20px rgba(0,0,0,0.06)' : 'none',
      }}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-4">

        {/* Brand: SS Logo + Portfolio */}
        <div className="flex items-center gap-2.5 shrink-0">
          <a
            href="#"
            className="flex items-center gap-2.5 shrink-0 group touch-manipulation"
          >
            <div
              className="w-7 h-7 rounded-lg flex items-center justify-center shadow-sm"
              style={{ background: 'linear-gradient(135deg, #e11d48, #9f1239)' }}
            >
              <span className="text-white font-bold text-[11px] font-mono">SS</span>
            </div>
            <div className="flex items-center gap-2">
              <span
                className="text-sm font-mono font-semibold tracking-wider uppercase transition-colors"
                style={{ color: theme === 'light' ? '#0f172a' : '#f1f5f9' }}
              >
                Portfolio
              </span>
              <span className="w-1.5 h-1.5 rounded-full bg-[#10b981] animate-pulse" />
            </div>
          </a>
        </div>

        {/* Fast Desktop/Tablet Section Navigation Links with Shiny Hover Sweep (Zero Zoom) */}
        <nav className="hidden lg:flex items-center gap-1">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => jumpToSection(item.id)}
              className={`group relative overflow-hidden px-3 py-1.5 rounded-lg text-xs font-mono font-medium transition-colors duration-150 cursor-pointer touch-manipulation ${
                theme === 'light'
                  ? 'text-stone-600 hover:text-rose-600 hover:bg-rose-50/70'
                  : 'text-stone-300 hover:text-white hover:bg-white/[0.06]'
              }`}
            >
              <span
                aria-hidden="true"
                className="absolute inset-0 -translate-x-full group-hover:translate-x-full transition-transform duration-500 bg-gradient-to-r from-transparent via-white/20 to-transparent pointer-events-none"
              />
              <span className="relative z-10">{item.label}</span>
              <span
                aria-hidden="true"
                className="absolute bottom-0 left-2 right-2 h-[1.5px] scale-x-0 group-hover:scale-x-100 transition-transform duration-200 origin-left bg-gradient-to-r from-rose-400 via-white to-rose-400"
              />
            </button>
          ))}
        </nav>

        {/* Right Actions Aligned: Demo -> Music Icon -> Theme Switcher */}
        <div className="flex items-center gap-2 shrink-0">
          {/* 1. Intro Audio & Video Modal Trigger Button */}
          <button
            type="button"
            onClick={() => {
              setIntroTab('audio');
              setIsDemoOpen(true);
            }}
            title="Open Audio & Video Intro"
            className={`h-9 px-3.5 rounded-full text-xs font-mono font-semibold transition-all duration-150 flex items-center gap-1.5 cursor-pointer shadow-2xs active:scale-95 border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/40 ${
              theme === 'light'
                ? 'border-rose-200/90 bg-rose-50 hover:bg-rose-100 text-[#e11d48]'
                : 'border-rose-500/40 bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 shadow-rose-950/40'
            }`}
            aria-label="Open Intro"
          >
            <Play className="w-3.5 h-3.5 fill-current text-rose-500 shrink-0" />
            <span>Intro</span>
          </button>

          {/* 2. Background Ambient Music Icon Only (Muted on initial load) */}
          <SoundButton />

          {/* 3. Theme Toggle (Light / Dark) */}
          <button
            type="button"
            onClick={toggleTheme}
            title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            className={`h-9 px-3.5 rounded-full text-xs font-mono font-semibold transition-all duration-150 flex items-center gap-1.5 cursor-pointer shadow-2xs active:scale-95 border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/40 ${
              theme === 'light'
                ? 'border-stone-200 bg-white hover:bg-stone-100 text-stone-700'
                : 'border-white/15 bg-white/5 hover:bg-white/10 text-stone-200 shadow-black/40'
            }`}
            aria-label="Toggle theme mode"
          >
            {theme === 'dark' ? (
              <>
                <Sun className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span className="hidden sm:inline text-amber-200">Light</span>
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5 text-stone-700 shrink-0" />
                <span className="hidden sm:inline text-stone-700">Dark</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Intro Audio Sound Sphere & Video Modal */}
      <DemoVideoModal
        isOpen={isDemoOpen}
        initialTab={introTab}
        onClose={() => setIsDemoOpen(false)}
      />
    </motion.header>
  );
};
