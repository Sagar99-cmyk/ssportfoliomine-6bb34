import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Mail, MapPin, Linkedin, Github, Download,
  ChevronRight, ChevronLeft, CheckCircle2,
  TrendingUp, Database, Code2, Send,
  AlertCircle, Moon, FileText, Table,
  Phone, Layers, Play,
  BarChart3, Activity, Cpu, ExternalLink, ArrowRight,
  GraduationCap, Award, Building2, Binary, Home, FolderGit2,
  Trophy, ShieldCheck
} from 'lucide-react';
import { Profile, Skill, Project, Education, Achievement } from '../types';
import { ProfessionalPhotoAvatar } from './ProfessionalPhotoAvatar';
import { CaseStudyModal } from './CaseStudyModal';
import { Light3DBackground } from './Light3DBackground';
import { DemoVideoModal } from './DemoVideoModal';
import { SoundButton } from './BackgroundMusic';
import { getTechLogo } from './TechLogos';
import { useTheme } from '../context/ThemeContext';
import { api, resolveImageUrl } from '../services/api';
import { getRelatedProjectImage } from '../utils/projectImages';

const LIGHT_TYPING_ROLES = [
  'Data Analyst · Sales Dashboard & BI',
  'Power BI & Advanced Excel Specialist',
  'MySQL Database & Relational Analytics',
  'Python Data Analyst (Pandas & NumPy)',
  'BCA Graduate · Presidency College 2026',
];

const LightTypewriterText: React.FC<{ texts: string[] }> = ({ texts }) => {
  const [displayed, setDisplayed] = useState('');
  const [lineIdx, setLineIdx] = useState(0);
  const [charIdx, setCharIdx] = useState(0);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    const current = texts[lineIdx] || texts[0];
    const speed = deleting ? 35 : 70;
    const pause = !deleting && charIdx === current.length ? 1600 : 0;

    const t = setTimeout(() => {
      if (!deleting && charIdx < current.length) {
        setDisplayed(current.slice(0, charIdx + 1));
        setCharIdx(c => c + 1);
      } else if (!deleting && charIdx === current.length) {
        setDeleting(true);
      } else if (deleting && charIdx > 0) {
        setDisplayed(current.slice(0, charIdx - 1));
        setCharIdx(c => c - 1);
      } else {
        setDeleting(false);
        setLineIdx(i => (i + 1) % texts.length);
      }
    }, pause || speed);
    return () => clearTimeout(t);
  }, [charIdx, deleting, lineIdx, texts]);

  return (
    <span>
      {displayed}
      <span
        className="inline-block w-0.5 h-5 sm:h-6 ml-1 align-middle bg-[#9a5534] animate-pulse"
      />
    </span>
  );
};

interface ExecutiveLightPortfolioProps {
  profile: Profile;
  skills: Skill[];
  projects: Project[];
  education: Education[];
  achievements: Achievement[];
  onDownloadResume: () => void;
}

export const ExecutiveLightPortfolio: React.FC<ExecutiveLightPortfolioProps> = ({
  profile,
  skills,
  projects,
  education,
  achievements,
  onDownloadResume,
}) => {
  const { toggleTheme } = useTheme();

  // Intro Audio & Video Modal State
  const [isDemoOpen, setIsDemoOpen] = useState(false);
  const [introTab, setIntroTab] = useState<'audio' | 'video'>('audio');

  useEffect(() => {
    const handleOpenIntro = (e: Event) => {
      const detail = (e as CustomEvent<{ tab?: 'audio' | 'video' }>).detail;
      setIntroTab(detail?.tab || 'audio');
      setIsDemoOpen(true);
    };
    window.addEventListener('open-sagar-intro', handleOpenIntro);
    return () => window.removeEventListener('open-sagar-intro', handleOpenIntro);
  }, []);

  // Selected Project for Case Study Modal
  const [selectedCaseStudy, setSelectedCaseStudy] = useState<Project | null>(null);

  // Stack Matrix Filter Tab (persisted across 3D exploration)
  const [activeStackTab, setActiveStackTab] = useState<'ALL' | 'BI & Analytics' | 'Databases' | 'Programming'>(() => {
    if (typeof window === 'undefined') return 'ALL';
    return (sessionStorage.getItem('light_stack_tab') as any) || 'ALL';
  });

  // Project Category Filter, Favorites & Flow Carousel State
  const [activeProjectFilter, setActiveProjectFilter] = useState<'ALL' | 'BI Dashboards' | 'Python ETL' | 'Favorites'>(() => {
    if (typeof window === 'undefined') return 'ALL';
    return (sessionStorage.getItem('light_proj_filter') as any) || 'ALL';
  });
  const [favoriteProjects, setFavoriteProjects] = useState<string[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const saved = JSON.parse(localStorage.getItem('light_proj_favorites') || '[]');
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  });
  const toggleFavoriteProject = (key: string) => {
    setFavoriteProjects((prev) => {
      const next = prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key];
      try {
        localStorage.setItem('light_proj_favorites', JSON.stringify(next));
      } catch {}
      return next;
    });
  };
  const [projectViewMode, setProjectViewMode] = useState<'flow' | 'grid'>(() => {
    if (typeof window === 'undefined') return 'grid';
    return (sessionStorage.getItem('light_proj_mode_v2') as any) || 'grid';
  });

  useEffect(() => {
    try {
      sessionStorage.setItem('light_stack_tab', activeStackTab);
      sessionStorage.setItem('light_proj_filter', activeProjectFilter);
      sessionStorage.setItem('light_proj_mode_v2', projectViewMode);
    } catch {}
  }, [activeStackTab, activeProjectFilter, projectViewMode]);
  const [isProjectsHovered, setIsProjectsHovered] = useState(false);
  const scrollProjectsRef = useRef<HTMLDivElement>(null);
  const isDraggingProjectsRef = useRef(false);
  const startXProjectsRef = useRef(0);
  const scrollLeftStartProjectsRef = useRef(0);
  const hasDraggedProjectsRef = useRef(false);

  // Stepping controls for carousel
  const stepProjects = (dir: 'left' | 'right') => {
    const el = scrollProjectsRef.current;
    if (!el) return;
    const amount = el.clientWidth * 0.75;
    el.scrollBy({ left: dir === 'right' ? amount : -amount, behavior: 'smooth' });
  };

  // Continuous auto-flow loop: moves right-to-left, pauses completely on hover or drag
  useEffect(() => {
    if (projectViewMode !== 'flow') return;
    const el = scrollProjectsRef.current;
    if (!el) return;

    let animId: number;
    const tick = () => {
      if (el && !isProjectsHovered && !isDraggingProjectsRef.current) {
        el.scrollLeft += 0.95;
        const halfWidth = el.scrollWidth / 2;
        if (halfWidth > 200) {
          if (el.scrollLeft >= halfWidth) {
            el.scrollLeft -= halfWidth;
          } else if (el.scrollLeft <= 0) {
            el.scrollLeft += halfWidth;
          }
        }
      }
      animId = requestAnimationFrame(tick);
    };

    animId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(animId);
  }, [projectViewMode, isProjectsHovered]);

  // Contact Form State
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    subject: '',
    message: '',
  });
  const [formLoading, setFormLoading] = useState(false);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  // Stack Matrix Skills Data
  const stackItems = useMemo(() => [
    {
      name: 'Power BI',
      category: 'BI & Analytics',
      desc: 'DAX, Star Schema, Power BI Service, Power Query',
      icon: BarChart3,
      color: 'text-rose-600 bg-rose-50 border-rose-200',
    },
    {
      name: 'Advanced Excel',
      category: 'BI & Analytics',
      desc: 'VLOOKUP, INDEX-MATCH, Financial Modeling, Charts & Pivots',
      icon: Table,
      color: 'text-emerald-600 bg-emerald-50 border-emerald-200',
    },
    {
      name: 'Python',
      category: 'Programming',
      desc: 'Pandas, NumPy, Matplotlib, Data Wrangling, Scikit-learn',
      icon: Code2,
      color: 'text-indigo-600 bg-indigo-50 border-indigo-200',
    },
    {
      name: 'Pandas',
      category: 'Programming',
      desc: 'DataFrames, GroupBy, Clean Datasets, ETL Transform',
      icon: Layers,
      color: 'text-sky-600 bg-sky-50 border-sky-200',
    },
    {
      name: 'MySQL',
      category: 'Databases',
      desc: 'Complex Joins, Subqueries, Normalization, Query Optimization',
      icon: Database,
      color: 'text-amber-600 bg-amber-50 border-amber-200',
    },
    {
      name: 'ETL Pipelines',
      category: 'Databases',
      desc: 'Automated Data Ingestion, Cleaning Pipelines, Airflow, API Extraction',
      icon: Activity,
      color: 'text-purple-600 bg-purple-50 border-purple-200',
    },
    {
      name: 'FastAPI',
      category: 'Programming',
      desc: 'Backend Restful APIs, Endpoints, Async Support, Swagger Docs',
      icon: Cpu,
      color: 'text-cyan-600 bg-cyan-50 border-cyan-200',
    },
    {
      name: 'Statistical Modeling',
      category: 'BI & Analytics',
      desc: 'Linear Regression, ANOVA, Hypothesis Testing, SciPy',
      icon: TrendingUp,
      color: 'text-rose-500 bg-rose-50 border-rose-200',
    },
  ], []);

  const filteredStackItems = useMemo(() => {
    if (activeStackTab === 'ALL') return stackItems;
    return stackItems.filter(item => item.category === activeStackTab);
  }, [stackItems, activeStackTab]);

  // Filter Projects based on tabs (including Favorites)
  const filteredProjects = useMemo(() => {
    if (activeProjectFilter === 'Favorites') {
      return projects.filter(p => favoriteProjects.includes(String(p.id || p.title)));
    }
    if (activeProjectFilter === 'ALL') return projects;
    if (activeProjectFilter === 'BI Dashboards') {
      return projects.filter(p =>
        (p.technologies || []).some((t: string) => /power\s*bi|tableau|excel|dashboard/i.test(t)) ||
        /dashboard|analytics|bi/i.test(p.title)
      );
    }
    return projects.filter(p =>
      (p.technologies || []).some((t: string) => /python|etl|pipeline|sql|pandas/i.test(t)) ||
      /etl|python|pipeline|data/i.test(p.title)
    );
  }, [projects, activeProjectFilter, favoriteProjects]);

  const carouselProjects = useMemo(() => {
    if (filteredProjects.length === 0) return [];
    return [...filteredProjects, ...filteredProjects, ...filteredProjects];
  }, [filteredProjects]);

  const heroQuickSkills = useMemo(() => {
    if (skills && skills.length >= 4) {
      return skills.slice(0, 4).map((s) => ({
        label: s.name,
        icon: getTechLogo(s.name, s.iconUrl, 'w-4 h-4 shrink-0'),
      }));
    }
    return [
      { icon: getTechLogo('Power BI', undefined, 'w-4 h-4 shrink-0'), label: 'Power BI' },
      { icon: getTechLogo('Advanced Excel', undefined, 'w-4 h-4 shrink-0'), label: 'Advanced Excel' },
      { icon: getTechLogo('MySQL', undefined, 'w-4 h-4 shrink-0'), label: 'MySQL' },
      { icon: getTechLogo('Python (Pandas & NumPy)', undefined, 'w-4 h-4 shrink-0'), label: 'Python (Pandas & NumPy)' },
    ];
  }, [skills]);

  const sortedEducation = useMemo(() => {
    return [...(education || [])].sort((a, b) => {
      const orderA = a.order ?? (a as any).hierarchy_level ?? (a.degree?.includes('Bachelor') ? 1 : a.degree?.includes('Higher') ? 2 : 3);
      const orderB = b.order ?? (b as any).hierarchy_level ?? (b.degree?.includes('Bachelor') ? 1 : b.degree?.includes('Higher') ? 2 : 3);
      return orderA - orderB;
    });
  }, [education]);

  const heroStats = useMemo(() => {
    const highestDegree = sortedEducation[0]?.degree?.includes('BCA')
      ? 'BCA 2026'
      : (sortedEducation[0]?.degree || "BCA '26");
    const institutionText = sortedEducation[0]?.institution || 'Presidency College';
    const projCount = projects.length > 0 ? `${projects.length}+ Projects` : '5+ Projects';
    const rowsText = profile.stats?.rowsProcessed || '150K+';
    const accuracyText = profile.stats?.forecastAccuracy || '98.5%';
    return { highestDegree, institutionText, projCount, rowsText, accuracyText };
  }, [sortedEducation, projects.length, profile.stats]);

  // Contact Form Submission
  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormLoading(true);
    setFormSuccess(null);
    setFormError(null);

    try {
      await api.sendMessage(formData);
      setFormSuccess('Message transmitted successfully! A notification has been sent directly to Sagar.');
      setFormData({ name: '', email: '', subject: '', message: '' });
      setTimeout(() => setFormSuccess(null), 8000);
    } catch (err: any) {
      setFormError(err.message || 'Failed to send message. Please reach out via WhatsApp or email directly.');
    } finally {
      setFormLoading(false);
    }
  };

  return (
    <div className="min-h-screen overflow-x-hidden bg-transparent text-[#231f1d] relative selection:bg-[#9a5534]/20 selection:text-[#9a5534] font-sans-inter">
      
      {/* Clean 3D Three.js Light-Mode Crystalline Wave Backdrop */}
      <Light3DBackground />

      {/* ========================================================================= */}
      {/* 1. TOP NAVBAR (TRANSPARENT EDITORIAL UI MATCHING DARK MODE)               */}
      {/* ========================================================================= */}
      <header className="sticky top-0 z-50 bg-transparent transition-colors duration-100">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-4">
          
          {/* Identity: SS + Portfolio (no duplicate Sagar Singh) */}
          <div className="flex items-center gap-2.5 shrink-0">
            <a
              href="#"
              className="flex items-center gap-2.5 shrink-0 group touch-manipulation"
            >
              <div
                className="w-7 h-7 rounded-lg flex items-center justify-center shadow-sm"
                style={{ background: 'linear-gradient(135deg, #9a5534, #6e3920)' }}
              >
                <span className="text-white font-bold text-[11px] font-mono">SS</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-mono font-semibold tracking-wider uppercase text-[#231f1d]">
                  Portfolio
                </span>
                <span className="w-1.5 h-1.5 rounded-full bg-[#10b981] animate-pulse" />
              </div>
            </a>
          </div>

          {/* Fast Desktop/Tablet Navigation */}
          <nav className="hidden md:flex items-center gap-1">
            {[
              { href: '#skills', label: 'Stack' },
              { href: '#projects', label: 'Projects' },
              { href: '#methodology', label: 'Approach' },
              { href: '#education', label: 'Education' },
              { href: '#resume', label: 'Resume' },
              { href: '#contact', label: 'Contact' },
            ].map((navItem) => (
              <a
                key={navItem.href}
                href={navItem.href}
                className="px-2.5 py-1.5 rounded-full text-xs font-mono font-semibold text-[#5c534a] hover:text-[#9a5534] hover:bg-[#ebe2d5]/80 transition-colors duration-100 touch-manipulation"
              >
                {navItem.label}
              </a>
            ))}
          </nav>

          {/* Right Actions Aligned: Demo -> Music Icon -> Theme Switcher */}
          <div className="flex items-center gap-2 shrink-0">
            {/* 1. Intro Audio & Video Modal Trigger */}
            <button
              type="button"
              onClick={() => {
                setIntroTab('audio');
                setIsDemoOpen(true);
              }}
              title="Open Audio & Video Intro"
              className="h-9 px-3.5 rounded-full bg-[#efe4d8] hover:bg-[#e5d4c2] text-[#8a4829] border border-[#dcc7b3] shadow-2xs transition-all duration-100 cursor-pointer flex items-center gap-1.5 active:scale-95 text-xs font-mono font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9a5534]/40"
              aria-label="Open Intro"
            >
              <Play className="w-3.5 h-3.5 fill-current text-[#9a5534] shrink-0" />
              <span>Intro</span>
            </button>

            {/* 2. Audio Toggle (Icon-only circular button matching aligned style) */}
            <SoundButton />

            {/* 3. Dark Mode Switcher */}
            <button
              type="button"
              onClick={toggleTheme}
              title="Switch to Dark Mode"
              className="h-9 px-3.5 rounded-full bg-white/15 backdrop-blur-md hover:bg-[#efe8dc] text-[#3a332d] border border-[#dfd5c6] shadow-2xs transition-all duration-100 cursor-pointer flex items-center gap-1.5 active:scale-95 text-xs font-mono font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9a5534]/40"
              aria-label="Toggle theme mode"
            >
              <Moon className="w-3.5 h-3.5 text-[#3a332d] shrink-0" />
              <span className="hidden sm:inline text-[#3a332d]">Dark</span>
            </button>
          </div>

        </div>
      </header>

      {/* Main Content Area (Exact max-w-7xl width & vertical rhythm matching Dark Mode) */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-20 md:pb-8 space-y-14 sm:space-y-16 relative z-10">

        {/* ========================================================================= */}
        {/* 2. HERO SECTION - SAGAR SINGH WITH LIVING EYE-BLINK PHOTO AVATAR          */}
        {/* ========================================================================= */}
        <section id="hero" className="min-h-[calc(100vh-4.5rem)] flex flex-col justify-center py-8 md:py-12 space-y-8">
          {/* MOBILE & TABLET HEADER (Exact 1:1 parity with Dark Mode Hero) */}
          <div className="lg:hidden flex flex-col items-center text-center space-y-4">
            {profile.isAvailable !== false && (
              <div>
                <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-300/80 shadow-2xs font-mono">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 shadow-[0_0_6px_#22c55e] animate-pulse shrink-0"></span>
                  <span>{profile.availabilityStatus || 'Available for Data Analyst & Entry-Level Tech Roles'}</span>
                </span>
              </div>
            )}

            <div className="space-y-2 w-full">
              <h1 className="font-serif-luxury text-4xl xs:text-5xl sm:text-6xl font-black text-[#231f1d] tracking-wide leading-[1.12]">
                {(profile.name || 'Sagar Singh').split(/\s+/)[0]}{' '}
                <span className="text-[#9a5534]">
                  {(profile.name || 'Sagar Singh').split(/\s+/).slice(1).join(' ') || 'Singh'}
                </span>
              </h1>
              <div className="min-h-[2.5rem] sm:min-h-[3rem] flex items-center justify-center w-full overflow-hidden">
                <span className="text-base sm:text-xl font-bold tracking-tight text-[#9a5534]">
                  <LightTypewriterText texts={LIGHT_TYPING_ROLES} />
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
            {/* Photo Avatar + Core Analytics Stack Card (Shown first on mobile/tablet like Dark Mode, right column on desktop) */}
            <div className="lg:col-span-5 lg:order-2 flex flex-col items-center gap-5 pt-2 lg:pt-0">
              <div className="relative bg-transparent">
                <ProfessionalPhotoAvatar showStatusIndicator={true} />
              </div>

              <div className="w-full max-w-sm p-4 rounded-2xl border bg-white/15 backdrop-blur-md border-[#dfd4c4] space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 text-left">
                    <p className="font-bold text-sm text-[#231f1d] truncate">
                      Core Analytics Stack
                    </p>
                    <p className="text-[11px] text-[#6a5f55] truncate">
                      BCA Graduate · Presidency College 2026
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 shrink-0 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Verified</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  {heroQuickSkills.map((item, i) => (
                    <div
                      key={i}
                      className="p-2.5 rounded-xl flex items-center gap-2 font-medium border border-[#e3d9c8] bg-white/15 backdrop-blur-md text-[#231f1d] text-[11px] min-w-0 transition-all hover:border-[#9a5534]"
                    >
                      {item.icon}
                      <span className="truncate">{item.label}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Left Column on Desktop: Intro, Headline (Desktop only), Tags, Action Buttons & Connect */}
            <div className="lg:col-span-7 lg:order-1 space-y-6 text-center lg:text-left flex flex-col items-center lg:items-start">
              {/* Availability Pill (Desktop only; mobile shows above photo) */}
              {profile.isAvailable !== false && (
                <div className="hidden lg:block">
                  <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-300/80 shadow-2xs font-mono">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 shadow-[0_0_6px_#22c55e] animate-pulse shrink-0"></span>
                    <span>{profile.availabilityStatus || 'Available for Data Analyst & Entry-Level Tech Roles'}</span>
                  </span>
                </div>
              )}

              {/* Main Headline & Role Typewriter (Desktop only; mobile shows above photo) */}
              <div className="hidden lg:block space-y-3 w-full">
                <h1 className="font-serif-luxury text-4xl xs:text-5xl sm:text-6xl md:text-7xl font-black text-[#231f1d] tracking-wide leading-[1.12]">
                  {(profile.name || 'Sagar Singh').split(/\s+/)[0]}{' '}
                  <span className="text-[#9a5534]">
                    {(profile.name || 'Sagar Singh').split(/\s+/).slice(1).join(' ') || 'Singh'}
                  </span>
                </h1>

                <div className="min-h-[2.5rem] sm:min-h-[3rem] flex items-center justify-center lg:justify-start w-full overflow-hidden">
                  <span className="text-base sm:text-xl font-bold tracking-tight text-[#9a5534]">
                    <LightTypewriterText texts={LIGHT_TYPING_ROLES} />
                  </span>
                </div>
              </div>

              <div
                role="button"
                tabIndex={0}
                onClick={() => window.dispatchEvent(new CustomEvent('open-sagar-intro', { detail: { tab: 'audio' } }))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    window.dispatchEvent(new CustomEvent('open-sagar-intro', { detail: { tab: 'audio' } }));
                  }
                }}
                title="Click to hear Sagar's Voice Intro with 3D Sound Sphere"
                className="group cursor-pointer space-y-1.5 max-w-xl mx-auto lg:mx-0"
              >
                <p className="text-sm sm:text-base text-[#524941] group-hover:text-[#231f1d] font-medium leading-relaxed transition-colors">
                  {profile.intro || (
                    <>
                      BCA 2026 Graduate specializing in <strong>Data Analytics, Power BI, Advanced Excel, MySQL, and Python</strong>. Turning complex transactional datasets into clear execution.
                    </>
                  )}
                </p>
              </div>

              {/* Location & Credentials Tags (Warm Parchment Editorial Pills) */}
              <div className="flex flex-wrap items-center justify-center lg:justify-start gap-2 pt-0.5 text-xs font-medium text-[#524941]">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 backdrop-blur-md border border-[#dfd5c6] shadow-2xs">
                  <MapPin className="w-3.5 h-3.5 text-[#9a5534]" />
                  <span>{profile.location || 'Bengaluru, Karnataka, India'}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 backdrop-blur-md border border-[#dfd5c6] shadow-2xs">
                  <GraduationCap className="w-3.5 h-3.5 text-[#9a5534]" />
                  <span>Presidency College (BCA 2026)</span>
                </span>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 backdrop-blur-md border border-[#dfd5c6] shadow-2xs font-mono font-bold text-[#231f1d]">
                  <Award className="w-3.5 h-3.5 text-[#9a5534]" />
                  <span>Power BI · MySQL · Python</span>
                </span>
              </div>

              {/* CTA Action Buttons */}
              <div className="flex flex-wrap items-center justify-center lg:justify-start gap-3 pt-1 w-full">
                <a
                  href="#projects"
                  className="px-6 py-3 rounded-full bg-[#7a4b35] hover:bg-[#613927] text-[#fdfbf7] font-bold text-xs sm:text-sm tracking-wide shadow-md shadow-[#7a4b35]/20 transition-all duration-100 flex items-center justify-center gap-2 cursor-pointer active:scale-95"
                >
                  <span>EXPLORE PROJECTS</span>
                  <ArrowRight className="w-4 h-4" />
                </a>

                <button
                  type="button"
                  onClick={onDownloadResume}
                  className="px-5 py-3 rounded-full bg-white/15 backdrop-blur-md hover:bg-[#efe8dc] text-[#2d2723] font-semibold text-xs sm:text-sm border border-[#d6cbb9] shadow-2xs transition-all duration-100 flex items-center justify-center gap-2 cursor-pointer active:scale-95"
                >
                  <Download className="w-3.5 h-3.5 text-[#9a5534]" />
                  <span>RESUME</span>
                </button>

                <a
                  href="#contact"
                  className="px-6 py-3 rounded-full bg-[#f5efe6] hover:bg-[#ebe1d3] text-[#2d2723] font-semibold text-xs sm:text-sm border border-[#dfd5c6] shadow-2xs transition-all duration-100 flex items-center justify-center gap-2 cursor-pointer active:scale-95"
                >
                  <span>GET IN TOUCH</span>
                </a>
              </div>

              {/* Direct Connect Links matching Dark Mode Hero */}
              <div className="pt-1 flex items-center justify-center lg:justify-start gap-3">
                <span className="text-xs uppercase tracking-widest font-mono text-[#7a6f64]">
                  Connect:
                </span>
                {[
                  { href: profile.linkedinUrl || 'https://linkedin.com/in/sagarsingh2005', icon: <Linkedin className="w-4 h-4" />, label: 'LinkedIn' },
                  { href: profile.githubUrl || 'https://github.com/Sagar99-cmyk', icon: <Github className="w-4 h-4" />, label: 'GitHub' },
                  { href: `mailto:${profile.email || 'sirroshan999@gmail.com'}`, icon: <Mail className="w-4 h-4" />, label: 'Email' },
                ].map(({ href, icon, label }) => (
                  <a
                    key={label}
                    href={href}
                    target="_blank"
                    rel="noreferrer"
                    className="p-2.5 rounded-full border bg-white/15 backdrop-blur-md text-[#574e46] border-[#d8cdbc] shadow-2xs hover:border-[#9a5534] hover:bg-[#7a4b35] hover:text-white transition-all duration-100 hover:scale-105"
                    title={label}
                  >
                    {icon}
                  </a>
                ))}
              </div>
            </div>
          </div>

          {/* ========================================================================= */}
          {/* 4 STAT METRIC BOXES (4-COLUMN FIRST-PAGE STRIP MATCHING DARK MODE)        */}
          {/* ========================================================================= */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5 sm:gap-4 pt-4 border-t border-[#e2d7c7]">
            
            {/* Box 1: Degree */}
            <div className="p-4 sm:p-5 rounded-2xl bg-white/15 backdrop-blur-md border border-[#e3d9c8] shadow-2xs text-center space-y-1 hover:border-[#9a5534]/50 transition-colors duration-100">
              <GraduationCap className="w-5 h-5 mx-auto text-[#9a5534] mb-1.5" />
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#8c7f73] block">
                DEGREE
              </span>
              <p className="text-xl sm:text-2xl font-black font-mono text-[#9a5534] tracking-tight">
                {heroStats.highestDegree}
              </p>
              <p className="text-[11px] text-[#6a5f55] font-medium truncate">
                {heroStats.institutionText}
              </p>
            </div>

            {/* Box 2: Evaluation / Projects */}
            <div className="p-4 sm:p-5 rounded-2xl bg-white/15 backdrop-blur-md border border-[#e3d9c8] shadow-2xs text-center space-y-1 hover:border-sky-400/50 transition-colors duration-100">
              <FolderGit2 className="w-5 h-5 mx-auto text-sky-600 mb-1.5" />
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#8c7f73] block">
                EVALUATION
              </span>
              <p className="text-xl sm:text-2xl font-black font-mono text-sky-700 tracking-tight">
                {heroStats.projCount}
              </p>
              <p className="text-[11px] text-[#6a5f55] font-medium">
                Major & Minor Capstones
              </p>
            </div>

            {/* Box 3: Records Processed */}
            <div className="p-4 sm:p-5 rounded-2xl bg-white/15 backdrop-blur-md border border-[#e3d9c8] shadow-2xs text-center space-y-1 hover:border-emerald-400/50 transition-colors duration-100">
              <Trophy className="w-5 h-5 mx-auto text-emerald-600 mb-1.5" />
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#8c7f73] block">
                RECORDS PROCESSED
              </span>
              <p className="text-xl sm:text-2xl font-black font-mono text-emerald-700 tracking-tight">
                {heroStats.rowsText}
              </p>
              <p className="text-[11px] text-[#6a5f55] font-medium">
                Structured & Unstructured
              </p>
            </div>

            {/* Box 4: Accuracy */}
            <div className="p-4 sm:p-5 rounded-2xl bg-white/15 backdrop-blur-md border border-[#e3d9c8] shadow-2xs text-center space-y-1 hover:border-amber-400/50 transition-colors duration-100">
              <ShieldCheck className="w-5 h-5 mx-auto text-amber-600 mb-1.5" />
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#8c7f73] block">
                ACCURACY
              </span>
              <p className="text-xl sm:text-2xl font-black font-mono text-amber-700 tracking-tight">
                {heroStats.accuracyText}
              </p>
              <p className="text-[11px] text-[#6a5f55] font-medium">
                Forecast & ML Precision
              </p>
            </div>

          </div>

        </section>

        {/* ========================================================================= */}
        {/* 3. TECHNICAL STACK (STACK MATRIX)                                         */}
        {/* ========================================================================= */}
        <section id="skills" className="space-y-6 pt-4 scroll-mt-20">
          
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <span className="text-xs font-mono font-bold uppercase tracking-widest text-[#9a5534]">
                STACK MATRIX
              </span>
              <h2 className="font-serif-luxury text-2xl sm:text-3xl md:text-4xl font-bold text-[#231f1d] tracking-tight">
                Technical Stack
              </h2>
            </div>

            <a
              href="#resume"
              className="text-xs font-mono font-semibold text-[#9a5534] hover:text-[#6e3920] flex items-center gap-1 transition-colors duration-100 self-start sm:self-auto"
            >
              <span>View Docs & Dossier</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </a>
          </div>

          {/* Filter Tabs */}
          <div className="flex flex-wrap items-center gap-2">
            {(['ALL', 'BI & Analytics', 'Databases', 'Programming'] as const).map(tab => (
              <button
                key={tab}
                onClick={() => setActiveStackTab(tab)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold font-mono transition-all duration-100 cursor-pointer ${
                  activeStackTab === tab
                    ? 'bg-[#7a4b35] text-white shadow-xs'
                    : 'bg-white/15 backdrop-blur-md text-[#574e46] hover:bg-[#efe8dc] border border-[#e2d7c7] shadow-2xs'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          {/* 8 Skill Matrix Cards (2 Columns on mobile, 4 Columns on desktop) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
            {filteredStackItems.map((item, idx) => {
              const IconComp = item.icon;
              return (
                <div
                  key={idx}
                  className="p-4 sm:p-5 rounded-2xl bg-white/15 backdrop-blur-md border border-[#e2d7c7] shadow-2xs hover:border-[#9a5534]/50 hover:shadow-sm transition-all duration-100 space-y-2.5 flex flex-col justify-between"
                >
                  <div className="space-y-2">
                    <div className={`w-9 h-9 rounded-xl border flex items-center justify-center ${item.color}`}>
                      <IconComp className="w-4 h-4" />
                    </div>
                    <h3 className="text-sm font-bold text-[#231f1d]">
                      {item.name}
                    </h3>
                    <p className="text-xs text-[#6a5f55] leading-relaxed font-sans">
                      {item.desc}
                    </p>
                  </div>
                  <span className="text-[10px] font-mono text-[#8c7f73] uppercase pt-1 block">
                    {item.category}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Core Specialisms Pills at Bottom of Stack */}
          <div className="flex flex-wrap items-center gap-2 pt-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-mono font-medium bg-rose-50 text-rose-700 border border-rose-200/80">
              <span className="w-1.5 h-1.5 rounded-full bg-[#e11d48]"></span>
              CORE SPECIALISM: DATA STRUCT & ALGORITHMS
            </span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-mono font-medium bg-emerald-50 text-emerald-700 border border-emerald-200/80">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
              PREDICTIVE ANALYTICS
            </span>
          </div>

        </section>

        {/* ========================================================================= */}
        {/* 4. FEATURED ANALYTICAL PROJECTS (URCHIN EDIT EDITORIAL GALLERY UI)       */}
        {/* ========================================================================= */}
        <section id="projects" className="space-y-8 pt-4 scroll-mt-20">
          
          {/* Editorial Header */}
          <div className="text-center space-y-2 max-w-2xl mx-auto">
            <span className="text-[10px] font-mono font-bold uppercase tracking-[0.28em] text-[#68746b] block">
              DATA ANALYTICS JOURNAL / VOL. 01
            </span>
            <h2 className="font-serif-luxury text-3xl sm:text-4xl md:text-5xl font-bold text-[#263b36] tracking-tight">
              Featured Projects<span className="text-[#b96346] text-2xl sm:text-3xl align-top ml-1">✳</span>
            </h2>
            <p className="text-sm sm:text-base italic text-[#64736a]">
              Turning raw metrics into executive decisions — tap ♡ to collect favorites or inspect any case study.
            </p>
          </div>

          {/* Smooth Pill Filter Bar + View Toggle + Surprise Me */}
          <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-2.5">
            {([
              { id: 'ALL', label: 'All Projects' },
              { id: 'BI Dashboards', label: 'BI Dashboards' },
              { id: 'Python ETL', label: 'Python ETL' },
              { id: 'Favorites', label: `Favorites${favoriteProjects.length ? ` (${favoriteProjects.length})` : ''}` },
            ] as const).map(tab => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveProjectFilter(tab.id)}
                className={`px-4 py-2 rounded-full text-xs sm:text-sm font-medium border transition-colors duration-150 cursor-pointer active:scale-95 ${
                  activeProjectFilter === tab.id
                    ? 'bg-[#263b36] text-white border-[#263b36]'
                    : 'bg-transparent text-[#263b36] border-[#aeb5a6] hover:bg-[#263b36] hover:text-white hover:border-[#263b36]'
                }`}
              >
                {tab.label}
              </button>
            ))}

            {/* Flow / Grid Switch Pill */}
            <div className="inline-flex items-center rounded-full border border-[#aeb5a6] p-0.5 bg-transparent">
              <button
                type="button"
                onClick={() => setProjectViewMode('grid')}
                className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors duration-150 cursor-pointer ${
                  projectViewMode === 'grid'
                    ? 'bg-[#263b36] text-white'
                    : 'text-[#263b36] hover:bg-[#263b36]/10'
                }`}
              >
                Grid
              </button>
              <button
                type="button"
                onClick={() => setProjectViewMode('flow')}
                className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors duration-150 cursor-pointer flex items-center gap-1 ${
                  projectViewMode === 'flow'
                    ? 'bg-[#263b36] text-white'
                    : 'text-[#263b36] hover:bg-[#263b36]/10'
                }`}
              >
                <Layers className="w-3 h-3" />
                <span>Flow</span>
              </button>
            </div>

            {projectViewMode === 'flow' && (
              <div className="inline-flex items-center gap-1 border border-[#aeb5a6] rounded-full p-0.5">
                <button
                  type="button"
                  onClick={() => stepProjects('left')}
                  title="Scroll Left"
                  className="p-1.5 rounded-full text-[#263b36] hover:bg-[#263b36] hover:text-white transition-colors duration-150 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => stepProjects('right')}
                  title="Scroll Right"
                  className="p-1.5 rounded-full text-[#263b36] hover:bg-[#263b36] hover:text-white transition-colors duration-150 cursor-pointer"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          {/* Render Flow Stream Mode (Smooth continuous auto-flow, pauses on hover, drag/swipe left-right) */}
          {projectViewMode === 'flow' ? (
            <div
              className="relative w-full overflow-hidden py-3"
              onMouseEnter={() => setIsProjectsHovered(true)}
              onMouseLeave={() => {
                setIsProjectsHovered(false);
                isDraggingProjectsRef.current = false;
              }}
              onMouseDown={(e) => {
                const el = scrollProjectsRef.current;
                if (!el) return;
                isDraggingProjectsRef.current = true;
                hasDraggedProjectsRef.current = false;
                startXProjectsRef.current = e.pageX - el.offsetLeft;
                scrollLeftStartProjectsRef.current = el.scrollLeft;
              }}
              onMouseMove={(e) => {
                if (!isDraggingProjectsRef.current) return;
                const el = scrollProjectsRef.current;
                if (!el) return;
                e.preventDefault();
                const x = e.pageX - el.offsetLeft;
                const walk = (x - startXProjectsRef.current) * 1.5;
                if (Math.abs(walk) > 5) {
                  hasDraggedProjectsRef.current = true;
                }
                el.scrollLeft = scrollLeftStartProjectsRef.current - walk;
              }}
              onMouseUp={() => {
                isDraggingProjectsRef.current = false;
              }}
              onTouchStart={(e) => {
                const el = scrollProjectsRef.current;
                if (!el || !e.touches[0]) return;
                setIsProjectsHovered(true);
                isDraggingProjectsRef.current = true;
                hasDraggedProjectsRef.current = false;
                startXProjectsRef.current = e.touches[0].pageX - el.offsetLeft;
                scrollLeftStartProjectsRef.current = el.scrollLeft;
              }}
              onTouchMove={(e) => {
                if (!isDraggingProjectsRef.current || !e.touches[0]) return;
                const el = scrollProjectsRef.current;
                if (!el) return;
                const x = e.touches[0].pageX - el.offsetLeft;
                const walk = (x - startXProjectsRef.current) * 1.5;
                if (Math.abs(walk) > 5) {
                  hasDraggedProjectsRef.current = true;
                }
                el.scrollLeft = scrollLeftStartProjectsRef.current - walk;
              }}
              onTouchEnd={() => {
                isDraggingProjectsRef.current = false;
                setIsProjectsHovered(false);
              }}
            >
              {/* Horizontal Scroll Track (Clean edge-to-edge without bright corner overlays) */}
              <div
                ref={scrollProjectsRef}
                className="flex items-center gap-5 sm:gap-6 overflow-x-hidden no-scrollbar w-full select-none cursor-grab active:cursor-grabbing py-2 px-1"
                style={{ scrollBehavior: 'auto' }}
              >
                {carouselProjects.map((proj, idx) => {
                  const coverUrl = resolveImageUrl(proj.thumbnailUrl, proj);
                  const fallbackUrl = getRelatedProjectImage(proj);
                  const favKey = String(proj.id || proj.title);
                  const isFav = favoriteProjects.includes(favKey);
                  return (
                  <article
                    key={`${proj.id || proj.title}-${idx}`}
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      if (hasDraggedProjectsRef.current) return;
                      setSelectedCaseStudy(proj);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedCaseStudy(proj);
                      }
                    }}
                    className="group relative w-[84vw] max-w-sm sm:w-[340px] md:w-[360px] shrink-0 flex flex-col cursor-pointer touch-manipulation space-y-3 focus-visible:outline-2 focus-visible:outline-[#b96346] rounded-[18px]"
                  >
                    {/* Urchin-Style Rounded Visual Container */}
                    <div className="relative h-56 sm:h-60 rounded-[18px] bg-[#dce5d9] overflow-hidden border border-[#cbd1c5]/70">
                      <img
                        src={coverUrl}
                        alt={proj.title}
                        loading="lazy"
                        decoding="async"
                        className="w-full h-full object-cover object-center"
                        onError={(e) => {
                          const img = e.target as HTMLImageElement;
                          if (img.dataset.fallbackApplied) return;
                          img.dataset.fallbackApplied = '1';
                          img.src = fallbackUrl;
                        }}
                      />
                      <small className="absolute bottom-2.5 left-3 text-[10px] font-medium text-[#263b36] bg-white/25 backdrop-blur-md backdrop-blur-xs px-2.5 py-0.5 rounded-full">
                        {proj.category || (proj.technologies || ['Analytics'])[0]}
                      </small>
                      {proj.featured && (
                        <span className="absolute top-2.5 left-3 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-[#b96346] text-white">
                          Featured
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleFavoriteProject(favKey);
                        }}
                        aria-label="Toggle favorite"
                        aria-pressed={isFav}
                        className={`absolute right-2.5 top-2.5 w-9 h-9 rounded-full flex items-center justify-center text-lg transition-colors cursor-pointer ${
                          isFav
                            ? 'bg-white text-[#b4414b] shadow-xs'
                            : 'bg-white/65 hover:bg-white text-[#263b36]'
                        }`}
                      >
                        {isFav ? '♥' : '♡'}
                      </button>
                    </div>

                    {/* Clean Editorial Title & Description Below */}
                    <div className="px-1 space-y-1">
                      <h3 className="font-serif-luxury text-lg sm:text-xl font-bold text-[#263b36] group-hover:text-[#b96346] transition-colors line-clamp-1">
                        {proj.title}
                      </h3>
                      <p className="text-xs text-[#64736a] leading-relaxed line-clamp-2">
                        {proj.shortDescription || proj.caseStudy?.overview || ''}
                      </p>
                      <div className="pt-1 flex items-center justify-between text-[11px]">
                        <span className="text-[#68746b] font-mono truncate">
                          {(proj.technologies || ['Power BI', 'Python']).slice(0, 3).join(' · ')}
                        </span>
                        <span className="text-[#b96346] font-semibold shrink-0 ml-2">
                          Inspect ↗
                        </span>
                      </div>
                    </div>
                  </article>
                  );
                })}
              </div>
            </div>
          ) : (
            /* Render Editorial Grid Mode (Urchin Edit Aesthetic) */
            filteredProjects.length === 0 ? (
              <div className="py-12 text-center text-sm text-[#64736a]">
                No saved favorite projects yet. Tap ♡ on any project card to collect it here.
              </div>
            ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-7">
              {filteredProjects.map((proj, idx) => {
                const coverUrl = resolveImageUrl(proj.thumbnailUrl, proj);
                const fallbackUrl = getRelatedProjectImage(proj);
                const favKey = String(proj.id || proj.title);
                const isFav = favoriteProjects.includes(favKey);
                return (
                <article
                  key={`${proj.id || proj.title}-${idx}`}
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedCaseStudy(proj)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedCaseStudy(proj);
                    }
                  }}
                  className="flex flex-col group cursor-pointer touch-manipulation space-y-3 focus-visible:outline-2 focus-visible:outline-[#b96346] rounded-[18px]"
                >
                  {/* Urchin-Style Rounded Visual Container */}
                  <div className="relative h-56 sm:h-60 rounded-[18px] bg-[#dce5d9] overflow-hidden border border-[#cbd1c5]/70">
                    <img
                      src={coverUrl}
                      alt={proj.title}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover object-center"
                      onError={(e) => {
                        const img = e.target as HTMLImageElement;
                        if (img.dataset.fallbackApplied) return;
                        img.dataset.fallbackApplied = '1';
                        img.src = fallbackUrl;
                      }}
                    />
                    <small className="absolute bottom-2.5 left-3 text-[10px] font-medium text-[#263b36] bg-white/25 backdrop-blur-md backdrop-blur-xs px-2.5 py-0.5 rounded-full">
                      {proj.category || (proj.technologies || ['Analytics'])[0]}
                    </small>
                    {proj.featured && (
                      <span className="absolute top-2.5 left-3 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-[#b96346] text-white">
                        Featured
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleFavoriteProject(favKey);
                      }}
                      aria-label="Toggle favorite"
                      aria-pressed={isFav}
                      className={`absolute right-2.5 top-2.5 w-9 h-9 rounded-full flex items-center justify-center text-lg transition-colors cursor-pointer ${
                        isFav
                          ? 'bg-white text-[#b4414b] shadow-xs'
                          : 'bg-white/65 hover:bg-white text-[#263b36]'
                      }`}
                    >
                      {isFav ? '♥' : '♡'}
                    </button>
                  </div>

                  {/* Clean Editorial Title & Description Below */}
                  <div className="px-1 space-y-1">
                    <h3 className="font-serif-luxury text-lg sm:text-xl font-bold text-[#263b36] group-hover:text-[#b96346] transition-colors">
                      {proj.title}
                    </h3>

                    <p className="text-xs text-[#64736a] leading-relaxed line-clamp-2">
                      {proj.shortDescription || proj.caseStudy?.overview || ''}
                    </p>

                    <div className="pt-1 flex items-center justify-between text-[11px]">
                      <span className="text-[#68746b] font-mono truncate">
                        {(proj.technologies || ['Power BI', 'Python']).slice(0, 3).join(' · ')}
                      </span>
                      <span className="text-[#b96346] font-semibold shrink-0 ml-2">
                        Inspect ↗
                      </span>
                    </div>
                  </div>
                </article>
                );
              })}
            </div>
            )
          )}

        </section>

        {/* ========================================================================= */}
        {/* 5. METHODOLOGY: BRIDGING DATA ENGINEERING & BUSINESS DECISIONS             */}
        {/* ========================================================================= */}
        <section id="methodology" className="space-y-6 pt-4 scroll-mt-20">
          
          <div>
            <span className="text-xs font-mono font-bold uppercase tracking-widest text-[#9a5534]">
              METHODOLOGY
            </span>
            <h2 className="font-serif-luxury text-2xl sm:text-3xl md:text-4xl font-bold text-[#231f1d] tracking-tight">
              Bridging Data Engineering & Business Decisions
            </h2>
          </div>

          <div className="space-y-3.5">
            
            {/* Step 1 */}
            <div className="p-5 sm:p-6 rounded-2xl bg-white/15 backdrop-blur-md border border-[#e2d7c7] shadow-2xs flex items-start gap-4 hover:border-[#9a5534]/50 transition-all duration-100">
              <div className="w-8 h-8 rounded-full bg-[#7a4b35] text-white flex items-center justify-center font-bold text-xs shrink-0 shadow-2xs">
                1
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-bold text-[#231f1d]">
                  Business Intelligence & Dashboards
                </h3>
                <p className="text-xs sm:text-sm text-[#5c534a] leading-relaxed">
                  Crafting executive KPI interfaces that eliminate guesswork and reveal quantitative trends at a glance.
                </p>
              </div>
            </div>

            {/* Step 2 */}
            <div className="p-5 sm:p-6 rounded-2xl bg-white/15 backdrop-blur-md border border-[#e2d7c7] shadow-2xs flex items-start gap-4 hover:border-emerald-400/50 transition-all duration-100">
              <div className="w-8 h-8 rounded-full bg-emerald-700 text-white flex items-center justify-center font-bold text-xs shrink-0 shadow-2xs">
                2
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-bold text-[#231f1d]">
                  SQL & Relational Databases
                </h3>
                <p className="text-xs sm:text-sm text-[#5c534a] leading-relaxed">
                  Writing query plans, complex joins, subqueries, partitions, and schema normalization to ensure data streams run with zero friction.
                </p>
              </div>
            </div>

            {/* Step 3 */}
            <div className="p-5 sm:p-6 rounded-2xl bg-white/15 backdrop-blur-md border border-[#e2d7c7] shadow-2xs flex items-start gap-4 hover:border-amber-400/50 transition-all duration-100">
              <div className="w-8 h-8 rounded-full bg-amber-700 text-white flex items-center justify-center font-bold text-xs shrink-0 shadow-2xs">
                3
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-bold text-[#231f1d]">
                  Python Data Wrangling
                </h3>
                <p className="text-xs sm:text-sm text-[#5c534a] leading-relaxed">
                  Automating ETL, sanitizing irregular unstructured flows, and engineering features for statistical and exploratory research.
                </p>
              </div>
            </div>

          </div>

        </section>

        {/* ========================================================================= */}
        {/* 6. FOUNDATION: EDUCATION & MILESTONES                                      */}
        {/* ========================================================================= */}
        <section id="education" className="space-y-6 pt-4 scroll-mt-20">
          
          <div>
            <span className="text-xs font-mono font-bold uppercase tracking-widest text-[#9a5534]">
              FOUNDATION
            </span>
            <h2 className="font-serif-luxury text-2xl sm:text-3xl md:text-4xl font-bold text-[#231f1d] tracking-tight">
              Education & Milestones
            </h2>
          </div>

          {/* Dynamic Accurate Education Timeline (synced with Admin/DB + Preserving White Mode Layout) */}
          <div className="space-y-5 relative before:absolute before:inset-0 before:left-3.5 before:w-0.5 before:bg-stone-200 pl-8">
            {sortedEducation.map((edu, idx) => {
              const dotClass =
                idx === 0 ? 'bg-[#e11d48]' : idx === 1 ? 'bg-emerald-500' : 'bg-amber-500';
              const badgeClass =
                idx === 0
                  ? 'bg-rose-100 text-rose-700'
                  : idx === 1
                  ? 'bg-emerald-100 text-emerald-700'
                  : 'bg-amber-100 text-amber-700';
              const gradeText = edu.gradeGpa || (edu as any).grade_gpa || edu.period;

              return (
                <div key={edu.id || idx} className="relative space-y-1">
                  <div className={`absolute -left-8 top-1.5 w-3.5 h-3.5 rounded-full ${dotClass} border-2 border-white shadow-2xs`} />
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <h3 className="text-sm sm:text-base font-bold text-stone-900">
                      {edu.degree}
                    </h3>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold ${badgeClass}`}>
                      {gradeText}
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-stone-700">
                    {edu.institution}{edu.location ? `, ${edu.location}` : ''} · {edu.period}
                  </p>
                  <p className="text-xs text-stone-500 leading-relaxed">
                    {edu.description}
                  </p>
                </div>
              );
            })}
          </div>

          {/* Achievements & Verified Honors Badges (so no credentials are lost in Light Mode) */}
          {achievements && achievements.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              {achievements.map((ach, idx) => (
                <div
                  key={ach.id || idx}
                  className="p-4 rounded-2xl bg-white/15 backdrop-blur-md border border-stone-200/90 shadow-2xs flex items-start gap-3 hover:border-amber-300 transition-colors"
                >
                  <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                    <Trophy className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 space-y-0.5">
                    <h4 className="text-xs font-bold text-stone-900">{ach.title}</h4>
                    <p className="text-[11px] font-mono text-stone-500">
                      {ach.issuer} · {ach.issueDate || (ach as any).issue_date || '2025'}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* 4 Feature Milestone Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 pt-2">
            
            <div className="p-4 rounded-2xl bg-white/15 backdrop-blur-md border border-stone-200/90 shadow-2xs space-y-1.5">
              <div className="w-8 h-8 rounded-lg bg-rose-50 text-[#e11d48] flex items-center justify-center">
                <Building2 className="w-4 h-4" />
              </div>
              <h4 className="text-xs font-bold text-stone-900">Presidency College (B-School)</h4>
              <p className="text-[11px] text-stone-500 leading-relaxed">
                Technical foundation spanning Web, DB, and Applied Stats.
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-white/15 backdrop-blur-md border border-stone-200/90 shadow-2xs space-y-1.5">
              <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
                <Database className="w-4 h-4" />
              </div>
              <h4 className="text-xs font-bold text-stone-900">SQL & Database Arc</h4>
              <p className="text-[11px] text-stone-500 leading-relaxed">
                Relational schema design, normalization, ACID safety.
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-white/15 backdrop-blur-md border border-stone-200/90 shadow-2xs space-y-1.5">
              <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
                <BarChart3 className="w-4 h-4" />
              </div>
              <h4 className="text-xs font-bold text-stone-900">Power BI Visualization</h4>
              <p className="text-[11px] text-stone-500 leading-relaxed">
                Executive suite reporting with DAX modeling.
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-white/15 backdrop-blur-md border border-stone-200/90 shadow-2xs space-y-1.5">
              <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
                <Binary className="w-4 h-4" />
              </div>
              <h4 className="text-xs font-bold text-stone-900">Statistical Modeling</h4>
              <p className="text-[11px] text-stone-500 leading-relaxed">
                Multivariate analysis, testing hypotheses with Python.
              </p>
            </div>

          </div>

        </section>

        {/* ========================================================================= */}
        {/* 7. CURRICULUM VITAE (VERIFIED DOSSIER BANNER)                              */}
        {/* ========================================================================= */}
        <section id="resume" className="pt-2 scroll-mt-20">
          
          <div className="p-6 sm:p-8 rounded-3xl bg-white/15 backdrop-blur-md border border-[#e2d7c7] shadow-sm flex flex-col sm:flex-row items-center justify-between gap-5">
            
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-[#efe4d8] text-[#9a5534] border border-[#dcc7b3] flex items-center justify-center shrink-0 shadow-2xs">
                <FileText className="w-6 h-6" />
              </div>
              <div className="space-y-1 text-center sm:text-left">
                <div className="flex items-center justify-center sm:justify-start gap-2">
                  <h3 className="font-serif-luxury text-xl font-bold text-[#231f1d]">
                    Curriculum Vitae
                  </h3>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-100 text-emerald-800">
                    VERIFIED DOSSIER
                  </span>
                </div>
                <p className="text-xs text-[#6a5f55] max-w-md">
                  Comprehensive dossier detailing professional experience, technical competencies, and project portfolio.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0 w-full sm:w-auto justify-center">
              <a
                href={profile.resumeUrl || '/assets/Sagar_Singh_Resume.pdf'}
                target="_blank"
                rel="noreferrer"
                className="px-4 py-2.5 rounded-full bg-white/15 backdrop-blur-md hover:bg-[#efe8dc] text-[#2d2723] font-semibold text-xs border border-[#d6cbb9] shadow-2xs transition-all duration-100 flex items-center gap-1.5 cursor-pointer active:scale-95"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Preview Dossier</span>
              </a>

              <button
                onClick={onDownloadResume}
                className="px-5 py-2.5 rounded-full bg-[#7a4b35] hover:bg-[#613927] text-white font-semibold text-xs tracking-wide shadow-sm shadow-[#7a4b35]/20 transition-all duration-100 flex items-center gap-1.5 cursor-pointer active:scale-95"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download PDF</span>
              </button>
            </div>

          </div>

        </section>

        {/* ========================================================================= */}
        {/* 8. DISCUSSION: LET'S CONNECT                                               */}
        {/* ========================================================================= */}
        <section id="contact" className="py-6 sm:py-8 space-y-6 scroll-mt-20">
          
          <div className="text-center space-y-1.5 max-w-lg mx-auto">
            <span className="text-xs font-mono font-bold uppercase tracking-widest text-[#9a5534] block">
              DISCUSSION
            </span>
            <h2 className="font-serif-luxury text-2xl sm:text-3xl md:text-4xl font-bold text-[#231f1d] tracking-tight">
              Let's Connect
            </h2>
            <p className="text-xs sm:text-sm text-[#6a5f55]">
              Have an open position or project inquiry? I typically respond within 1-2 hours.
            </p>
          </div>

          {/* Contact Cards (Email, Phone & WhatsApp, Location) — Clean Transparent & Aligned */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 items-stretch">
            {/* Email */}
            <a
              href={`mailto:${profile.email || 'sirroshan999@gmail.com'}`}
              className="p-4 rounded-2xl bg-transparent backdrop-blur-sm border border-[#9a5534]/20 hover:border-[#9a5534]/50 transition-colors flex items-center gap-3 group"
            >
              <div className="w-9 h-9 rounded-xl border border-[#9a5534]/25 text-[#9a5534] flex items-center justify-center shrink-0">
                <Mail className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <span className="text-[10px] font-mono text-[#6a5f55] block uppercase">Primary Email</span>
                <span className="text-xs font-bold text-[#231f1d] truncate block">{profile.email || 'sirroshan999@gmail.com'}</span>
              </div>
            </a>

            {/* Phone & WhatsApp */}
            <div className="p-4 rounded-2xl bg-transparent backdrop-blur-sm border border-[#9a5534]/20 hover:border-emerald-600/45 transition-colors flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl border border-emerald-700/25 text-emerald-700 flex items-center justify-center shrink-0">
                  <Phone className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <span className="text-[10px] font-mono text-[#6a5f55] block uppercase">Phone &amp; WhatsApp</span>
                  <span className="text-xs font-bold text-[#231f1d] truncate block select-all">{profile.phone || '+91 78925 70634'}</span>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <a
                  href={`tel:${(profile.phone || '+917892570634').replace(/[^0-9+]/g, '')}`}
                  title="Make Direct Phone Call"
                  className="px-2.5 py-1.5 rounded-lg border border-emerald-700/25 hover:bg-emerald-700/10 text-emerald-800 font-mono text-[11px] font-bold flex items-center gap-1 transition-colors"
                >
                  <Phone className="w-3 h-3" />
                  <span>Call</span>
                </a>
                <a
                  href={`https://wa.me/${(profile.phone || '+917892570634').replace(/[^0-9]/g, '')}?text=Hi%20Sagar%2C%20I%20reviewed%20your%20Data%20Analytics%20portfolio%20and%20would%20like%20to%20connect%20regarding%20an%20opportunity!`}
                  target="_blank"
                  rel="noreferrer"
                  title="Instant WhatsApp Message"
                  className="px-2.5 py-1.5 rounded-lg border border-emerald-700/25 hover:bg-emerald-700/10 text-[#128C7E] font-mono text-[11px] font-bold flex items-center gap-1 transition-colors"
                >
                  <span>WhatsApp</span>
                </a>
              </div>
            </div>

            {/* Location */}
            <div className="p-4 rounded-2xl bg-transparent backdrop-blur-sm border border-[#9a5534]/20 flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl border border-[#9a5534]/25 text-[#9a5534] flex items-center justify-center shrink-0">
                <MapPin className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <span className="text-[10px] font-mono text-[#6a5f55] block uppercase">Location</span>
                <span className="text-xs font-bold text-[#231f1d] truncate block">{profile.location || 'Bengaluru, Karnataka, India'}</span>
              </div>
            </div>
          </div>

          {/* Transparent Contact Form (No white fills) */}
          <form
            onSubmit={handleContactSubmit}
            className="max-w-2xl mx-auto p-5 sm:p-6 rounded-2xl bg-transparent backdrop-blur-sm border border-[#9a5534]/20 space-y-4"
          >
            {formSuccess && (
              <div className="p-3 rounded-xl border border-emerald-600/30 text-emerald-800 text-xs flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{formSuccess}</span>
              </div>
            )}

            {formError && (
              <div className="p-3 rounded-xl border border-rose-600/30 text-rose-800 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-[#3a332d] font-mono">
                  Your Name
                </label>
                <input
                  type="text"
                  required
                  value={formData.name}
                  onChange={e => setFormData({ ...formData, name: e.target.value })}
                  placeholder="e.g. Maya Sharma"
                  className="w-full px-3.5 py-2.5 text-xs rounded-xl bg-transparent border border-[#9a5534]/25 text-[#231f1d] placeholder-[#6a5f55]/60 focus:outline-none focus:border-[#9a5534] transition-colors"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-[#3a332d] font-mono">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  value={formData.email}
                  onChange={e => setFormData({ ...formData, email: e.target.value })}
                  placeholder="maya@company.com"
                  className="w-full px-3.5 py-2.5 text-xs rounded-xl bg-transparent border border-[#9a5534]/25 text-[#231f1d] placeholder-[#6a5f55]/60 focus:outline-none focus:border-[#9a5534] transition-colors"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-[#3a332d] font-mono">
                Subject
              </label>
              <input
                type="text"
                required
                value={formData.subject}
                onChange={e => setFormData({ ...formData, subject: e.target.value })}
                placeholder="Data Analysis Query / Freelance Project"
                className="w-full px-3.5 py-2.5 text-xs rounded-xl bg-transparent border border-[#9a5534]/25 text-[#231f1d] placeholder-[#6a5f55]/60 focus:outline-none focus:border-[#9a5534] transition-colors"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-[#3a332d] font-mono">
                Message
              </label>
              <textarea
                required
                rows={4}
                value={formData.message}
                onChange={e => setFormData({ ...formData, message: e.target.value })}
                placeholder="Tell me about your team or project requirements..."
                className="w-full px-3.5 py-2.5 text-xs rounded-xl bg-transparent border border-[#9a5534]/25 text-[#231f1d] placeholder-[#6a5f55]/60 focus:outline-none focus:border-[#9a5534] transition-colors"
              />
            </div>

            <button
              type="submit"
              disabled={formLoading}
              className="w-full py-3 rounded-xl bg-[#7a4b35] hover:bg-[#613927] text-white font-bold text-xs sm:text-sm tracking-wide flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
              <span>{formLoading ? 'Transmitting Message...' : 'Send Message'}</span>
            </button>
          </form>

        </section>

      </main>

      {/* ========================================================================= */}
      {/* 9. FOOTER BAR                                                             */}
      {/* ========================================================================= */}
      <footer className="bg-transparent py-6 text-xs font-mono text-[#6a5f55] relative z-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4">
          
          <div>
            © {new Date().getFullYear()} {profile.name || 'Sagar Singh'} · Data Analytics & BI Portfolio
          </div>

          <div className="flex items-center gap-5">
            <a
              href={profile.githubUrl || 'https://github.com/Sagar99-cmyk'}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1.5 text-stone-600 hover:text-stone-900 transition-colors"
            >
              <Github className="w-4 h-4" />
              <span>GitHub</span>
            </a>

            <a
              href={profile.linkedinUrl || 'https://linkedin.com/in/sagarsingh2005'}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1.5 text-stone-600 hover:text-sky-600 transition-colors"
            >
              <Linkedin className="w-4 h-4" />
              <span>LinkedIn</span>
            </a>

            <a
              href="#contact"
              className="flex items-center gap-1.5 text-stone-600 hover:text-[#e11d48] transition-colors"
            >
              <Mail className="w-4 h-4" />
              <span>Contact</span>
            </a>
          </div>

        </div>
      </footer>

      {/* Mobile Sticky Bottom Navigation Dock (Home, Skills, Projects, Resume, Contact) */}
      <nav className="fixed bottom-0 inset-x-0 z-40 px-4 py-2.5 flex items-center justify-around shadow-2xl md:hidden backdrop-blur-lg border-t bg-white/15 backdrop-blur-md border-stone-200 text-stone-600 transition-colors">
        <a
          href="#hero"
          className="flex flex-col items-center gap-0.5 text-xs font-semibold hover:text-[#e11d48] transition-colors"
        >
          <Home className="w-4 h-4" />
          <span className="text-[10px]">Home</span>
        </a>
        <a
          href="#skills"
          className="flex flex-col items-center gap-0.5 text-xs font-semibold hover:text-[#e11d48] transition-colors"
        >
          <Cpu className="w-4 h-4" />
          <span className="text-[10px]">Skills</span>
        </a>
        <a
          href="#projects"
          className="flex flex-col items-center gap-0.5 text-xs font-semibold text-[#e11d48] transition-colors"
        >
          <FolderGit2 className="w-4 h-4" />
          <span className="text-[10px]">Projects</span>
        </a>
        <a
          href="#resume"
          className="flex flex-col items-center gap-0.5 text-xs font-semibold hover:text-[#e11d48] transition-colors"
        >
          <FileText className="w-4 h-4" />
          <span className="text-[10px]">Resume</span>
        </a>
        <a
          href="#contact"
          className="flex flex-col items-center gap-0.5 text-xs font-semibold hover:text-[#e11d48] transition-colors"
        >
          <Send className="w-4 h-4" />
          <span className="text-[10px]">Contact</span>
        </a>
      </nav>

      {/* Deep-Dive Case Study Modal */}
      {selectedCaseStudy && (
        <CaseStudyModal
          project={selectedCaseStudy}
          onClose={() => setSelectedCaseStudy(null)}
        />
      )}

      {/* Intro Modal: Sound Sphere Audio Intro & Video Intro */}
      <DemoVideoModal
        isOpen={isDemoOpen}
        initialTab={introTab}
        onClose={() => setIsDemoOpen(false)}
      />

    </div>
  );
};
