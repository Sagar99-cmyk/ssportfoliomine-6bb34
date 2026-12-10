import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Flame, Code2, Database, Wrench, BarChart3, Compass,
  MessageSquare, Zap, Shield, Lightbulb,
} from 'lucide-react';
import { Skill } from '../types';
import { getTechLogo } from './TechLogos';
import { useTheme } from '../context/ThemeContext';

interface SkillsSectionProps {
  skills: Skill[];
}

const CATEGORY_ICONS: Record<string, React.ReactNode> = {
  'Data Analytics': <BarChart3 className="w-3.5 h-3.5 text-rose-500" />,
  'Programming': <Code2 className="w-3.5 h-3.5 text-rose-500" />,
  'Databases': <Database className="w-3.5 h-3.5 text-rose-500" />,
  'Tools': <Wrench className="w-3.5 h-3.5 text-rose-500" />,
};

export const SkillsSection: React.FC<SkillsSectionProps> = ({ skills }) => {
  const { theme } = useTheme();
  const isLight = theme === 'light';
  const [selectedCategory, setSelectedCategory] = useState<string>(() => {
    if (typeof window === 'undefined') return 'All';
    return sessionStorage.getItem('dark_skills_cat') || 'All';
  });

  useEffect(() => {
    try {
      sessionStorage.setItem('dark_skills_cat', selectedCategory);
    } catch {}
  }, [selectedCategory]);
  const [activeSkill, setActiveSkill] = useState<string | null>(null);
  const activeTimerRef = useRef<number | null>(null);

  // Enforce unique skills by lowercase trimmed name so duplicates NEVER appear
  const uniqueSkills = useMemo(() => {
    const seen = new Set<string>();
    return skills.filter(s => {
      const key = (s.name || '').trim().toLowerCase();
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [skills]);

  // Extract unique categories dynamically from database skills
  const categories = useMemo(() => {
    return ['All', ...Array.from(new Set(uniqueSkills.map(s => s.category).filter(Boolean)))];
  }, [uniqueSkills]);

  const filteredSkills = useMemo(() => {
    return selectedCategory === 'All'
      ? uniqueSkills
      : uniqueSkills.filter(s => s.category === selectedCategory);
  }, [selectedCategory, uniqueSkills]);

  // Handle skill click: crisp instant highlight and auto-clears after 1.5 seconds
  const handleSkillClick = (skillName: string) => {
    setActiveSkill(skillName);
    if (activeTimerRef.current) clearTimeout(activeTimerRef.current);
    activeTimerRef.current = window.setTimeout(() => {
      setActiveSkill(null);
    }, 1500);
  };

  useEffect(() => {
    return () => {
      if (activeTimerRef.current) clearTimeout(activeTimerRef.current);
    };
  }, []);

  return (
    <section id="skills" className="py-20 scroll-mt-20 relative overflow-hidden select-none">
      {/* Background ambient crimson/ruby red atmospheric glow */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 w-full max-w-5xl h-80 bg-rose-950/25 blur-[120px] pointer-events-none" />
      <div className="absolute bottom-10 left-1/3 w-96 h-96 bg-rose-900/15 blur-[120px] pointer-events-none" />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10 relative z-10">
        
        {/* Header */}
        <div className="text-center space-y-2 max-w-3xl mx-auto">
          <h2 className={`text-3xl sm:text-5xl font-extrabold tracking-tight ${
            isLight
              ? 'text-stone-900 drop-shadow-xs'
              : 'bg-gradient-to-r from-rose-400 via-rose-300 to-amber-300 bg-clip-text text-transparent drop-shadow'
          }`}>
            Technical Skills
          </h2>

          <p className={`text-sm sm:text-base font-medium tracking-wide ${
            isLight ? 'text-stone-600' : 'text-stone-400'
          }`}>
            My Tech Stack & Tools
          </p>
        </div>

        {/* Category Filter Pills */}
        <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
          {categories.map(cat => (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className={`px-4 py-2 rounded-xl text-xs font-mono font-semibold transition-colors duration-150 flex items-center gap-2 cursor-pointer touch-manipulation border ${
                selectedCategory === cat
                  ? (isLight
                      ? 'bg-[#e11d48] text-white border-[#e11d48] shadow-sm shadow-rose-500/20'
                      : 'bg-rose-500/20 text-rose-300 border-rose-500/50 shadow-[0_0_15px_rgba(244,63,94,0.25)]')
                  : (isLight
                      ? 'bg-white/90 text-stone-700 hover:text-stone-900 border-stone-200 hover:bg-stone-50 shadow-2xs'
                      : 'bg-white/[0.035] backdrop-blur-[4px] text-stone-300 hover:text-white border-white/[0.10] hover:border-white/[0.22]')
              }`}
            >
              {CATEGORY_ICONS[cat] || <Compass className="w-3.5 h-3.5 text-stone-400" />}
              <span>{cat}</span>
              <span className={`px-1.5 py-0.2 rounded text-[10px] ${
                selectedCategory === cat
                  ? (isLight ? 'bg-white/20 text-white' : 'bg-rose-500/30 text-rose-200')
                  : (isLight ? 'bg-stone-100 text-stone-600' : 'bg-stone-800 text-stone-500')
              }`}>
                {cat === 'All' ? uniqueSkills.length : uniqueSkills.filter(s => s.category === cat).length}
              </span>
            </button>
          ))}
        </div>

        {/* Clean Responsive Grid Cards View */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4 sm:gap-6">
          {filteredSkills.map((skill) => {
            const isActive = activeSkill === skill.name;
            return (
              <button
                type="button"
                key={skill.id || skill.name}
                onClick={() => handleSkillClick(skill.name)}
                className={`group relative rounded-2xl p-6 sm:p-7 flex flex-col items-center justify-center text-center cursor-pointer touch-manipulation transition-all duration-150 hover:-translate-y-1 backdrop-blur-[4px] border ${
                  isActive
                    ? (isLight
                        ? 'bg-rose-50 border-rose-400 shadow-[0_0_16px_rgba(244,63,94,0.18)]'
                        : 'bg-rose-500/10 border-rose-500/40 shadow-[0_0_16px_rgba(244,63,94,0.22)]')
                    : (isLight
                        ? 'bg-white/90 hover:bg-white border-stone-200/90 hover:border-rose-300 shadow-2xs hover:shadow-sm'
                        : 'bg-white/[0.015] hover:bg-white/[0.06] border-white/[0.12] hover:border-white/30')
                }`}
              >
                {/* Active Click Indicator Dot */}
                {isActive && (
                  <span className="absolute top-2.5 right-2.5 flex h-2 w-2">
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-rose-500 shadow-[0_0_6px_#f43f5e]"></span>
                  </span>
                )}

                {/* Subtle top inner gradient */}
                <div className="absolute inset-x-0 top-0 h-1/2 rounded-t-2xl bg-gradient-to-b from-white/[0.03] to-transparent pointer-events-none" />

                {/* Logo Center */}
                <div className="relative z-10 w-14 h-14 sm:w-16 sm:h-16 flex items-center justify-center transition-transform duration-150 group-hover:scale-105">
                  {getTechLogo(skill.name, skill.iconUrl, 'w-14 h-14 sm:w-16 sm:h-16')}
                </div>

                {/* Skill Name Underneath */}
                <h3 className={`relative z-10 mt-4 text-sm sm:text-base font-bold tracking-wide transition-colors duration-150 ${
                  isActive
                    ? (isLight ? 'text-rose-700 font-extrabold' : 'text-rose-100 font-extrabold')
                    : (isLight ? 'text-stone-900 group-hover:text-rose-600 font-bold' : 'text-white group-hover:text-rose-200')
                }`}>
                  {skill.name}
                </h3>
              </button>
            );
          })}
        </div>

        {/* Soft Skills & Work Habits Banner */}
        <div className={`p-6 rounded-2xl backdrop-blur-[6px] border space-y-4 shadow-xl ${
          isLight
            ? 'bg-white/90 border-stone-200/90 text-stone-900 shadow-md'
            : 'bg-white/[0.015] border-white/[0.12]'
        }`}>
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-rose-500/10 text-rose-500 border border-rose-500/20">
              <Flame className="w-4 h-4" />
            </div>
            <div>
              <h4 className={`text-sm font-bold ${isLight ? 'text-stone-900' : 'text-white'}`}>
                Everyday Professional Habits
              </h4>
              <p className={`text-xs ${isLight ? 'text-stone-600' : 'text-stone-400'}`}>
                Practiced through academic projects, team collaborations, and NCC training
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
            {[
              { label: 'Clean Code & Logic', desc: 'Writing readable, structured, and modular code', icon: <Code2 className="w-3.5 h-3.5 shrink-0 text-rose-500" /> },
              { label: 'Clear Communication', desc: 'Active listening and concise updates', icon: <MessageSquare className="w-3.5 h-3.5 shrink-0 text-rose-500" /> },
              { label: 'Fast & Curious Learner', desc: 'Adapting to modern frameworks quickly', icon: <Zap className="w-3.5 h-3.5 shrink-0 text-rose-500" /> },
              { label: 'Discipline & NCC Spirit', desc: 'Ownership, punctuality, and resilience', icon: <Shield className="w-3.5 h-3.5 shrink-0 text-rose-500" /> },
              { label: 'Problem Solver', desc: 'Analytical debugging and root-cause analysis', icon: <Lightbulb className="w-3.5 h-3.5 shrink-0 text-rose-500" /> },
            ].map(item => (
              <div
                key={item.label}
                className={`p-3.5 rounded-xl backdrop-blur-[4px] border space-y-1 transition-colors ${
                  isLight
                    ? 'bg-stone-50 border-stone-200 hover:border-rose-400'
                    : 'bg-white/[0.025] border-white/[0.08] hover:border-rose-500/30'
                }`}
              >
                <div className={`flex items-center gap-1.5 text-xs font-bold ${
                  isLight ? 'text-rose-600' : 'text-rose-300'
                }`}>
                  {item.icon}
                  <span>{item.label}</span>
                </div>
                <p className={`text-[11px] leading-tight ${
                  isLight ? 'text-stone-600' : 'text-stone-400'
                }`}>
                  {item.desc}
                </p>
              </div>
            ))}
          </div>
        </div>

      </div>
    </section>
  );
};