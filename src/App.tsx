import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { ThemeProvider, useTheme } from './context/ThemeContext';
import { ThreeDataBackground } from './components/ThreeDataBackground';
import { Navbar } from './components/Navbar';
import { Hero } from './components/Hero';
import { SkillsSection } from './components/SkillsSection';
import { ProjectsGallery } from './components/ProjectsGallery';
import { AboutSection } from './components/AboutSection';
import { EducationAchievements } from './components/EducationAchievements';
import { ResumeSection } from './components/ResumeSection';
import { ContactSection } from './components/ContactSection';
import { Footer } from './components/Footer';
import { AdminDashboard } from './components/admin/AdminDashboard';
import { AiAssistantModal } from './components/AiAssistantModal';
import { LoginPage } from './components/LoginPage';
import { WelcomeScreen } from './components/WelcomeScreen';
import { VoiceIntro } from './components/VoiceIntro';
import { StitchLightBackground } from './components/StitchLightBackground';
import { ExecutiveLightPortfolio } from './components/ExecutiveLightPortfolio';
import { Home, Cpu, FolderGit2, FileText, Send } from 'lucide-react';
import { api, broadcastPortfolioSync, subscribePortfolioSync } from './services/api';
import { Profile, Skill, Project, Education, Achievement } from './types';
import {
  DEFAULT_PROFILE,
  DEFAULT_SKILLS,
  DEFAULT_PROJECTS,
  DEFAULT_EDUCATION,
  DEFAULT_ACHIEVEMENTS,
} from './data/defaultData';

// Global Error Boundary to prevent any unhandled component crash from blanking the screen
class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { hasError: boolean; error: any }> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error: any) {
    return { hasError: true, error };
  }
  componentDidCatch(error: any, errorInfo: any) {
    console.error('Unhandled UI exception in component tree:', error, errorInfo);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#09090b] text-[#f5f0eb] p-6 text-center">
          <div className="max-w-md p-6 rounded-2xl bg-stone-900 border border-rose-500/30 space-y-4">
            <h2 className="text-xl font-bold text-rose-400">Display Refresh Needed</h2>
            <p className="text-xs text-stone-300">
              {this.state.error?.message || 'A visual component encountered an initialization glitch.'}
            </p>
            <button
              onClick={() => {
                this.setState({ hasError: false, error: null });
                window.location.reload();
              }}
              className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-mono text-xs cursor-pointer font-bold"
            >
              Reload Portfolio
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const isAdminPortalEnvironment = (): boolean => {
  if (typeof window === 'undefined') return false;
  const path = window.location.pathname;
  const hash = window.location.hash;
  const host = window.location.hostname;
  const port = window.location.port;

  // 1. Port 3001 (local dedicated admin dev) or URL query parameter (?admin=true)
  if (port === '3001' || window.location.search.includes('admin=true')) return true;

  // 2. Explicit paths or hashes
  if (path === '/admin' || path === '/login' || hash === '#admin') return true;

  // 3. Hosted on Netlify (e.g. *.netlify.app or admin subdomain)
  if (host.includes('netlify.app') || host.includes('admin.')) return true;

  // 4. Vite environment flag
  if (typeof import.meta !== 'undefined' && Boolean((import.meta as any).env?.VITE_IS_ADMIN)) return true;

  return false;
};

const getUserPortfolioUrl = (): string => {
  if (typeof window === 'undefined') return '/';
  if (window.location.port === '3001') return 'http://localhost:5175/';
  if (window.location.hostname.includes('netlify.app') || window.location.hostname.startsWith('admin.')) {
    return 'https://ssportfoliomines.vercel.app/';
  }
  return '/';
};

// ==============================================================================
// Dedicated Admin Portal (Runs on http://localhost:3001 or /admin)
// Landing Page: Directly the Login Form -> Admin Dashboard upon authentication
// ==============================================================================
const AdminPortalApp: React.FC = () => {
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [checkingAuth, setCheckingAuth] = useState<boolean>(true);

  useEffect(() => {
    const token = api.getAuthToken();
    if (token) {
      api.verifyAdminAuth()
        .then(res => {
          if (res.valid) {
            setIsAuthenticated(true);
          } else {
            api.adminLogout();
            setIsAuthenticated(false);
          }
        })
        .catch(() => {
          api.adminLogout();
          setIsAuthenticated(false);
        })
        .finally(() => {
          setCheckingAuth(false);
        });
    } else {
      setCheckingAuth(false);
    }
  }, []);

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-[#060810] flex items-center justify-center text-white font-mono text-xs">
        <div className="flex items-center gap-3 p-4 rounded-2xl bg-stone-900/80 border border-white/[0.08] shadow-2xl">
          <div className="w-4 h-4 border-2 border-rose-500 border-t-transparent rounded-full animate-spin" />
          <span>Verifying Admin Authorization...</span>
        </div>
      </div>
    );
  }

  // Not authenticated: Landing page is directly the Login Form!
  if (!isAuthenticated) {
    return (
      <div className="min-h-screen relative bg-[#060810] flex items-center justify-center select-none overflow-hidden p-4">
        {/* Ambient background matching admin styling */}
        <div
          className="absolute inset-0 z-0 bg-cover bg-center pointer-events-none opacity-20"
          style={{ backgroundImage: "url('/red-welcome-bg.jpg')" }}
        />
        <div
          className="absolute inset-0 z-0 pointer-events-none"
          style={{ background: 'radial-gradient(circle at 50% 40%, rgba(225,29,72,0.18) 0%, rgba(6,8,16,0.95) 85%)' }}
        />
        <LoginPage
          isOpen={true}
          isStandalone={true}
          onClose={() => {}}
          onLoginSuccess={() => {
            setIsAuthenticated(true);
          }}
        />
      </div>
    );
  }

  // Authenticated: Show the full AdminDashboard!
  return (
    <AdminDashboard
      onClose={() => {
        api.adminLogout();
        setIsAuthenticated(false);
      }}
      onDataChanged={() => {
        broadcastPortfolioSync('all');
      }}
    />
  );
};

const PortfolioContent: React.FC = () => {
  const { theme } = useTheme();

  // State
  const [hasEntered, setHasEntered] = useState<boolean>(false);
  const [aiOpen, setAiOpen] = useState<boolean>(false);
  const [voiceIntroOpen, setVoiceIntroOpen] = useState<boolean>(false);
  const [hasSeenVoiceIntro, setHasSeenVoiceIntro] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    try {
      return localStorage.getItem('sagar_voice_intro_seen') === 'true';
    } catch {
      return false;
    }
  });
  // Draggable chatbot icon position (persisted in localStorage)
  const [botPos, setBotPos] = useState<{ x: number; y: number }>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('sagar_bot_pos');
        if (saved) return JSON.parse(saved);
      } catch {}
    }
    return { x: window.innerWidth - 90, y: window.innerHeight - 130 };
  });
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [dragStart, setDragStart] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [posStart, setPosStart] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [profile, setProfile] = useState<Profile>(DEFAULT_PROFILE);
  const [skills, setSkills] = useState<Skill[]>(DEFAULT_SKILLS);
  const [projects, setProjects] = useState<Project[]>(DEFAULT_PROJECTS);
  const [education, setEducation] = useState<Education[]>(DEFAULT_EDUCATION);
  const [achievements, setAchievements] = useState<Achievement[]>(DEFAULT_ACHIEVEMENTS);

  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchPortfolioData();

    let lastSyncAt = Date.now();
    const triggerSilentSync = () => {
      const now = Date.now();
      if (now - lastSyncAt < 2000) return;
      lastSyncAt = now;
      fetchPortfolioData(true);
    };

    const unsubscribeSync = subscribePortfolioSync(() => {
      lastSyncAt = Date.now();
      fetchPortfolioData(true);
    });

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        triggerSilentSync();
      }
    };
    window.addEventListener('focus', triggerSilentSync);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    // Global shortcut Ctrl+Shift+A or Cmd+Shift+A to open dedicated admin panel
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'A' || e.key === 'a')) {
        e.preventDefault();
        const adminUrl = `${window.location.origin}/admin`;
        window.open(adminUrl, '_blank');
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      unsubscribeSync();
      window.removeEventListener('focus', triggerSilentSync);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
    };
  }, []);

  // ---------- Draggable chatbot icon ----------
  const onMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsDragging(true);
    setDragStart({ x: e.clientX, y: e.clientY });
    setPosStart(botPos);
  };

  const onTouchStart = (e: React.TouchEvent) => {
    e.preventDefault();
    setIsDragging(true);
    const t = e.touches[0];
    setDragStart({ x: t.clientX, y: t.clientY });
    setPosStart(botPos);
  };

  const onMouseMove = (e: MouseEvent) => {
    if (!isDragging) return;
    const dx = e.clientX - dragStart.x;
    const dy = e.clientY - dragStart.y;
    const nx = Math.max(20, Math.min(window.innerWidth - 60, posStart.x + dx));
    const ny = Math.max(20, Math.min(window.innerHeight - 90, posStart.y + dy));
    setBotPos({ x: nx, y: ny });
  };

  const onMouseUp = () => {
    if (!isDragging) return;
    setIsDragging(false);
    try { localStorage.setItem('sagar_bot_pos', JSON.stringify(botPos)); } catch {}
  };

  const onTouchMove = (e: TouchEvent) => {
    if (!isDragging) return;
    e.preventDefault();
    const t = e.touches[0];
    const dx = t.clientX - dragStart.x;
    const dy = t.clientY - dragStart.y;
    const nx = Math.max(20, Math.min(window.innerWidth - 60, posStart.x + dx));
    const ny = Math.max(20, Math.min(window.innerHeight - 90, posStart.y + dy));
    setBotPos({ x: nx, y: ny });
  };

  const onTouchEnd = () => {
    if (!isDragging) return;
    setIsDragging(false);
    try { localStorage.setItem('sagar_bot_pos', JSON.stringify(botPos)); } catch {}
  };

  useEffect(() => {
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('touchend', onTouchEnd);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
    };
  }, [isDragging, dragStart, posStart]);

  const fetchPortfolioData = async (silent = false) => {
    if (!silent && !profile) {
      setLoading(true);
    }
    setError(null);
    try {
      const results = await Promise.allSettled([
        api.getProfile(),
        api.getSkills(),
        api.getProjects(),
        api.getEducation(),
        api.getAchievements(),
      ]);

      if (results[0].status === 'fulfilled' && results[0].value) {
        setProfile(results[0].value);
      }
      if (results[1].status === 'fulfilled' && Array.isArray(results[1].value) && results[1].value.length > 0) {
        const seen = new Set<string>();
        const unique = results[1].value.filter(s => {
          const key = (s.name || '').trim().toLowerCase();
          if (!key || seen.has(key)) return false;
          seen.add(key);
          return true;
        });
        setSkills(unique.length > 0 ? unique : DEFAULT_SKILLS);
      } else {
        setSkills(DEFAULT_SKILLS);
      }
      if (results[2].status === 'fulfilled' && Array.isArray(results[2].value) && results[2].value.length > 0) {
        setProjects(results[2].value);
      } else {
        setProjects(DEFAULT_PROJECTS);
      }
      if (results[3].status === 'fulfilled' && Array.isArray(results[3].value) && results[3].value.length > 0) {
        setEducation(results[3].value);
      } else {
        setEducation(DEFAULT_EDUCATION);
      }
      if (results[4].status === 'fulfilled' && Array.isArray(results[4].value) && results[4].value.length > 0) {
        setAchievements(results[4].value);
      } else {
        setAchievements(DEFAULT_ACHIEVEMENTS);
      }
    } catch (err: any) {
      console.warn('Portfolio sync note:', err?.message || err);
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  };

  const handleDownloadResume = async () => {
    try {
      api.trackResumeDownload().catch(() => {});
      const link = document.createElement('a');
      link.href = '/api/resume/download-file';
      link.download = 'Sagar_Singh_Resume.pdf';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch {
      window.open('/api/resume/download-file', '_blank');
    }
  };

  if (loading) {
    return (
      <div
        className="min-h-screen flex items-center justify-center"
        style={{ background: '#09090b', color: '#94a3b8' }}
      >
        <div className="space-y-4 text-center">
          <div
            className="w-10 h-10 rounded-full border-2 animate-spin mx-auto"
            style={{ borderColor: '#e11d48', borderTopColor: 'transparent' }}
          />
          <p className="font-mono text-xs">Loading Portfolio...</p>
        </div>
      </div>
    );
  }

  // Keep portfolio mounted underneath while WelcomeScreen is visible so entering has zero 0.1s mount/fade glitch
  const welcomeOverlay = !hasEntered ? (
    <WelcomeScreen onEnter={() => setHasEntered(true)} />
  ) : null;

  const isLight = theme === 'light';

  // Embedded user-side assistant (no separate page/server; same app, real-time
  // grounded portfolio Q&A + speak-to-speak voice + contact).
  const assistant = (
    <>
      {!aiOpen && !showWelcome && (
      <button
        type="button"
        onClick={() => {
          setHasSeenVoiceIntro(true);
          setAiOpen(true);
        }}
        aria-label="Open Aether AI assistant"
        title="Ask Aether AI"
        className="fixed bottom-6 right-6 z-[9999] w-14 h-14 rounded-full flex items-center justify-center hover:scale-105 active:scale-95 transition-all duration-300 group pointer-events-auto cursor-pointer"
        style={{
          background: isLight
            ? 'rgba(255, 255, 255, 0.85)'
            : 'rgba(26, 28, 27, 0.85)',
          border: isLight
            ? '1px solid rgba(217, 217, 214, 0.9)'
            : '1px solid rgba(255, 116, 23, 0.45)',
          boxShadow: isLight
            ? '0 12px 32px rgba(26, 28, 27, 0.14)'
            : '0 12px 32px rgba(0, 0, 0, 0.55)',
          backdropFilter: 'blur(16px)',
          WebkitBackdropFilter: 'blur(16px)',
        }}
      >
        <span className="absolute inset-0 rounded-full border border-dashed border-[#FF7417]/70 animate-[spin_12s_linear_infinite] pointer-events-none" />
        <span className="w-10 h-10 rounded-full bg-[#252525] flex items-center justify-center border border-[#FF7417]/60 shadow-inner">
          <svg
            className="w-5 h-5 text-[#FF7417] group-hover:scale-110 transition-transform duration-300"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M12 8V4H8" />
            <rect width="16" height="12" x="4" y="8" rx="2" />
            <path d="M2 14h2" />
            <path d="M20 14h2" />
            <path d="M15 13v2" />
            <path d="M9 13v2" />
          </svg>
        </span>
        <span className="absolute bottom-0.5 right-0.5 w-3 h-3 rounded-full bg-[#236B3D] border-2 border-white pointer-events-none" />
      </button>
      )}
      <VoiceIntro
        isOpen={voiceIntroOpen}
        onClose={() => setVoiceIntroOpen(false)}
        onEnterChat={() => {
          setVoiceIntroOpen(false);
          setHasSeenVoiceIntro(true);
          setAiOpen(true);
        }}
      />
      <AiAssistantModal isOpen={aiOpen} onClose={() => setAiOpen(false)} />
    </>
  );

  // When Light Mode is active, render the dedicated Stitch Light Portfolio matching screen c46cca94309749f090e872abba44ee83
  if (theme === 'light') {
    return (
      <>
        {welcomeOverlay}
        <div
          key="executive-light-root"
          className="w-full overflow-x-hidden"
        >
          <ExecutiveLightPortfolio
            profile={profile || DEFAULT_PROFILE}
            skills={skills.length > 0 ? skills : DEFAULT_SKILLS}
            projects={projects.length > 0 ? projects : DEFAULT_PROJECTS}
            education={education.length > 0 ? education : DEFAULT_EDUCATION}
            achievements={achievements.length > 0 ? achievements : DEFAULT_ACHIEVEMENTS}
            onDownloadResume={handleDownloadResume}
          />
        </div>
        {assistant}
      </>
    );
  }

  return (
    <>
      {welcomeOverlay}
      <div
        key="executive-dark-root"
        className="min-h-screen relative overflow-x-hidden pb-16 md:pb-0"
        style={{
          background: 'transparent',
          color: '#f4f1e8',
        }}
      >
      {/* Clean ambient background (Dark Mode) */}
      {/* Clean professional dark background (no 3D/video overhead) */}
      <div className="fixed inset-0 pointer-events-none z-0 bg-[#0d0e12]">
        <img
          src="https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=1600&q=80"
          alt=""
          aria-hidden="true"
          className="w-full h-full object-cover opacity-20"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#0d0e12]/80 via-[#0d0e12]/70 to-[#0d0e12]/90" />
      </div>

      {/* Main Content */}
      <div className="relative z-10 flex flex-col min-h-screen">

        {/* Navbar */}
        <Navbar />

        {/* Page Sections */}
        <main className="flex-1 space-y-2">
          {profile && (
            <Hero
              profile={profile}
              skills={skills}
              projects={projects}
              education={education}
              onDownloadResume={handleDownloadResume}
            />
          )}
          <SkillsSection skills={skills.length > 0 ? skills : DEFAULT_SKILLS} />
          <ProjectsGallery projects={projects.length > 0 ? projects : DEFAULT_PROJECTS} />
          {profile && <AboutSection profile={profile} />}
          <EducationAchievements
            education={education.length > 0 ? education : DEFAULT_EDUCATION}
            achievements={achievements.length > 0 ? achievements : DEFAULT_ACHIEVEMENTS}
          />
          {profile && (
            <ResumeSection
              profile={profile}
              education={education}
              achievements={achievements}
              onDownloadResume={handleDownloadResume}
            />
          )}
          {profile && <ContactSection profile={profile} />}
        </main>

        {/* Footer with Newsletter and Live Links */}
        <Footer profile={profile} />
      </div>

      {/* Fast Mobile Quick Navigation Dock (matches Light Mode ease of tapping) */}
      <nav
        aria-label="Mobile quick navigation"
        className="fixed bottom-0 inset-x-0 z-40 px-4 py-2 flex items-center justify-around md:hidden backdrop-blur-2xl border-t bg-black/35 border-white/15 text-stone-300"
        style={{ paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))' }}
      >
        {[
          { href: '#', icon: <Home className="w-4 h-4" />, label: 'Top' },
          { href: '#skills', icon: <Cpu className="w-4 h-4" />, label: 'Skills' },
          { href: '#projects', icon: <FolderGit2 className="w-4 h-4" />, label: 'Projects', highlight: true },
          { href: '#resume', icon: <FileText className="w-4 h-4" />, label: 'Resume' },
          { href: '#contact', icon: <Send className="w-4 h-4" />, label: 'Contact' },
        ].map((item) => (
          <a
            key={item.label}
            href={item.href}
            className={`flex flex-col items-center gap-0.5 text-[10px] font-mono font-semibold py-1 px-2 touch-manipulation transition-colors ${
              item.highlight ? 'text-rose-400' : 'hover:text-white'
            }`}
          >
            {item.icon}
            <span>{item.label}</span>
          </a>
        ))}
      </nav>
    </div>
    {assistant}
    </>
  );
};

export default function App() {
  const isAdmin = isAdminPortalEnvironment();

  return (
    <ErrorBoundary>
      <ThemeProvider>
        {isAdmin ? <AdminPortalApp /> : <PortfolioContent />}
      </ThemeProvider>
    </ErrorBoundary>
  );
}