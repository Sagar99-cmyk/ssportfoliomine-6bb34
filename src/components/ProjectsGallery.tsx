import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Layers,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
} from 'lucide-react';
import { motion } from 'motion/react';
import { Project } from '../types';
import { resolveImageUrl } from '../services/api';
import { getRelatedProjectImage } from '../utils/projectImages';
import { CaseStudyModal } from './CaseStudyModal';
import { useTheme } from '../context/ThemeContext';

interface ProjectsGalleryProps {
  projects: Project[];
}

export const ProjectsGallery: React.FC<ProjectsGalleryProps> = ({ projects }) => {
  const { theme } = useTheme();
  const isLight = theme === 'light';

  const [selectedProject, setSelectedProject] = useState<Project | null>(null);

  // Match Light Mode filter tabs: ALL | BI Dashboards | Python ETL | Favorites
  const [activeFilter, setActiveFilter] = useState<'ALL' | 'BI Dashboards' | 'Python ETL' | 'Favorites'>(() => {
    if (typeof window === 'undefined') return 'ALL';
    return (sessionStorage.getItem('dark_proj_filter_v2') as any) || 'ALL';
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

  // Match Light Mode Grid / Flow toggle (defaulting to 'grid' or persisted choice)
  const [viewMode, setViewMode] = useState<'grid' | 'flow'>(() => {
    if (typeof window === 'undefined') return 'grid';
    return (sessionStorage.getItem('dark_proj_mode_v2') as any) || 'grid';
  });

  useEffect(() => {
    try {
      sessionStorage.setItem('dark_proj_filter_v2', activeFilter);
      sessionStorage.setItem('dark_proj_mode_v2', viewMode);
    } catch {}
  }, [activeFilter, viewMode]);

  const [isHovered, setIsHovered] = useState(false);
  const [isPausedByUser, setIsPausedByUser] = useState(false);

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const isDraggingRef = useRef(false);
  const hasDraggedRef = useRef(false);
  const startXRef = useRef(0);
  const scrollLeftStartRef = useRef(0);

  const stepProjects = (dir: 'left' | 'right') => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const amount = el.clientWidth * 0.72;
    el.scrollBy({ left: dir === 'right' ? amount : -amount, behavior: 'smooth' });
  };

  const filteredProjects = useMemo(() => {
    return projects.filter((p) => {
      const pTitle = (p.title || '').toLowerCase();
      const pTechs = Array.isArray(p.technologies) ? p.technologies : [];

      if (activeFilter === 'Favorites') {
        return favoriteProjects.includes(String(p.id || p.title));
      }
      if (activeFilter === 'BI Dashboards') {
        const text = `${p.category || ''} ${pTitle} ${pTechs.join(' ')}`.toLowerCase();
        return text.includes('bi') || text.includes('dashboard') || text.includes('excel') || text.includes('sales');
      }
      if (activeFilter === 'Python ETL') {
        const text = `${p.category || ''} ${pTitle} ${pTechs.join(' ')}`.toLowerCase();
        return text.includes('python') || text.includes('etl') || text.includes('sql') || text.includes('pandas');
      }
      return true;
    });
  }, [projects, activeFilter, favoriteProjects]);

  const flowProjects = useMemo(() => {
    if (filteredProjects.length === 0) return [];
    return [...filteredProjects, ...filteredProjects, ...filteredProjects];
  }, [filteredProjects]);

  useEffect(() => {
    if (viewMode !== 'flow') return;
    const el = scrollContainerRef.current;
    if (!el) return;

    let animId: number;
    const tick = () => {
      if (el && !isDraggingRef.current && !isPausedByUser && !isHovered) {
        el.scrollLeft += 0.85;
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
  }, [viewMode, isHovered, isPausedByUser, filteredProjects.length]);

  const renderProjectCard = (proj: Project, idx: number, isFlow: boolean) => {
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
          if (isFlow && hasDraggedRef.current) return;
          setSelectedProject(proj);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setSelectedProject(proj);
          }
        }}
        className={`group relative flex flex-col cursor-pointer touch-manipulation rounded-[20px] p-3 border backdrop-blur-[4px] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-rose-400 ${
          isFlow ? 'w-[84vw] max-w-sm sm:w-[340px] md:w-[360px] shrink-0' : ''
        } ${
          isLight
            ? 'bg-white/90 border-stone-200/80 shadow-sm hover:border-rose-400'
            : 'bg-white/[0.015] border-white/[0.12] hover:border-white/35 shadow-[0_18px_45px_rgba(0,0,0,0.48)] hover:bg-white/[0.06]'
        }`}
      >
        {/* Rounded Visual Container (Zero zoom-in/zoom-out) */}
        <div
          className={`relative h-52 sm:h-56 rounded-[15px] overflow-hidden border ${
            isLight ? 'bg-[#dce5d9] border-[#cbd1c5]/70' : 'bg-[#090b0f]/75 border-white/[0.08]'
          }`}
        >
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

          <small
            className={`absolute bottom-2.5 left-3 text-[10px] font-medium px-2.5 py-0.5 rounded-full backdrop-blur-[4px] border ${
              isLight
                ? 'text-[#263b36] bg-[#f6f3eb]/90 border-transparent'
                : 'text-stone-100 bg-[#090b10]/80 border-white/15'
            }`}
          >
            {proj.category || (proj.technologies || ['Analytics'])[0]}
          </small>

          {proj.featured && (
            <span className="absolute top-2.5 left-3 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-rose-600 text-white shadow-sm">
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
            className={`absolute right-2.5 top-2.5 w-9 h-9 rounded-full flex items-center justify-center text-lg transition-colors cursor-pointer backdrop-blur-[4px] border ${
              isFav
                ? 'bg-rose-500/90 text-white border-rose-400 shadow-sm'
                : isLight
                ? 'bg-white/75 hover:bg-white text-[#263b36] border-transparent'
                : 'bg-black/55 hover:bg-black/80 text-stone-200 border-white/15'
            }`}
          >
            {isFav ? '♥' : '♡'}
          </button>
        </div>

        {/* Clean Editorial Title, Description & Inspect Link */}
        <div className="px-1.5 pt-3 pb-1 space-y-1.5">
          <h3
            className={`text-lg font-bold tracking-tight line-clamp-1 transition-colors ${
              isLight
                ? 'text-[#263b36] group-hover:text-[#b96346]'
                : 'text-white group-hover:text-rose-200'
            }`}
          >
            {proj.title}
          </h3>
          <p
            className={`text-xs leading-relaxed line-clamp-2 ${
              isLight ? 'text-[#64736a]' : 'text-stone-300/85'
            }`}
          >
            {proj.shortDescription || (proj as any).short_description || proj.caseStudy?.overview || ''}
          </p>
          <div className="pt-1.5 flex items-center justify-between text-[11px]">
            <span className={`font-mono truncate ${isLight ? 'text-[#68746b]' : 'text-stone-400'}`}>
              {(proj.technologies || ['Power BI', 'Python']).slice(0, 3).join(' · ')}
            </span>
            <span className={`font-semibold shrink-0 ml-2 transition-colors ${isLight ? 'text-[#b96346]' : 'text-rose-300 group-hover:text-white'}`}>
              Inspect ↗
            </span>
          </div>
        </div>
      </article>
    );
  };

  return (
    <section id="projects" className="py-20 scroll-mt-20 relative overflow-hidden select-none">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8 relative z-10">
        {/* Section Header in Translucent Obsidian Glass Frame */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.55 }}
          className={`rounded-3xl p-6 sm:p-8 border backdrop-blur-[4px] ${
            isLight
              ? 'bg-white/85 border-stone-200/80'
              : 'bg-white/[0.015] border-white/[0.11] shadow-[0_20px_50px_rgba(0,0,0,0.48)]'
          }`}
        >
          <div className="space-y-2.5 max-w-2xl">
            <div
              className={`inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold font-mono tracking-wider uppercase border ${
                isLight
                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                  : 'bg-rose-500/12 text-rose-300 border-rose-400/25'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Curated Works · Editorial Showcase</span>
            </div>

            <h2
              className={`text-3xl sm:text-5xl font-extrabold tracking-tight ${
                isLight ? 'text-stone-900' : 'text-white'
              }`}
            >
              Featured Projects
            </h2>

            <p className={`text-sm sm:text-base ${isLight ? 'text-stone-600' : 'text-stone-300/85'}`}>
              Explore projects in a clean editorial Grid or interactive Flow stream. Tap any card to inspect the full case study, architecture, and metrics.
            </p>
          </div>

          {/* Clean Aligned Pill Controls Bar */}
          <div className="mt-6 pt-5 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
            {/* Filter Pills */}
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: 'ALL', label: 'All Works' },
                  { id: 'BI Dashboards', label: 'BI Dashboards' },
                  { id: 'Python ETL', label: 'Python ETL' },
                  { id: 'Favorites', label: `Favorites${favoriteProjects.length ? ` (${favoriteProjects.length})` : ''}` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveFilter(tab.id)}
                  className={`px-4 py-2 rounded-full text-xs sm:text-sm font-medium border transition-colors duration-150 cursor-pointer ${
                    activeFilter === tab.id
                      ? isLight
                        ? 'bg-[#263b36] text-white border-[#263b36]'
                        : 'bg-rose-600 text-white border-rose-500 shadow-sm'
                      : isLight
                      ? 'bg-transparent text-[#263b36] border-[#aeb5a6] hover:bg-[#263b36] hover:text-white'
                      : 'bg-white/[0.02] text-stone-300 border-white/[0.14] hover:border-white/35 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Right Controls: Grid / Flow Pill + Step Buttons */}
            <div className="flex flex-wrap items-center gap-2.5 ml-auto">
              <div
                className={`inline-flex items-center rounded-full border p-0.5 ${
                  isLight ? 'border-[#aeb5a6] bg-transparent' : 'border-white/[0.14] bg-white/[0.02]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors duration-150 cursor-pointer ${
                    viewMode === 'grid'
                      ? isLight
                        ? 'bg-[#263b36] text-white'
                        : 'bg-white/15 text-white'
                      : isLight
                      ? 'text-[#263b36] hover:bg-[#263b36]/10'
                      : 'text-stone-400 hover:text-white'
                  }`}
                >
                  Grid
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('flow')}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors duration-150 cursor-pointer flex items-center gap-1 ${
                    viewMode === 'flow'
                      ? isLight
                        ? 'bg-[#263b36] text-white'
                        : 'bg-white/15 text-white'
                      : isLight
                      ? 'text-[#263b36] hover:bg-[#263b36]/10'
                      : 'text-stone-400 hover:text-white'
                  }`}
                >
                  <Layers className="w-3 h-3" />
                  <span>Flow</span>
                </button>
              </div>

              {viewMode === 'flow' && (
                <>
                  <div
                    className={`inline-flex items-center gap-1 border rounded-full p-0.5 ${
                      isLight ? 'border-[#aeb5a6]' : 'border-white/[0.14] bg-white/[0.02]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => stepProjects('left')}
                      title="Scroll Left"
                      className="p-1.5 rounded-full text-stone-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => stepProjects('right')}
                      title="Scroll Right"
                      className="p-1.5 rounded-full text-stone-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setIsPausedByUser(!isPausedByUser)}
                    title={isPausedByUser ? 'Resume Flow' : 'Pause Flow'}
                    className={`p-2 rounded-full border transition-colors cursor-pointer ${
                      isLight
                        ? 'border-[#aeb5a6] text-[#263b36]'
                        : 'border-white/[0.14] bg-white/[0.02] text-stone-300 hover:text-white'
                    }`}
                  >
                    {isPausedByUser ? <Play className="w-3.5 h-3.5 text-rose-400" /> : <Pause className="w-3.5 h-3.5" />}
                  </button>
                </>
              )}
            </div>
          </div>
        </motion.div>

        {/* Flow Stream or Editorial Grid */}
        {viewMode === 'flow' ? (
          <div
            className="relative w-full overflow-hidden py-2"
            onMouseEnter={() => setIsHovered(true)}
            onMouseLeave={() => {
              setIsHovered(false);
              isDraggingRef.current = false;
            }}
            onMouseDown={(e) => {
              const el = scrollContainerRef.current;
              if (!el) return;
              isDraggingRef.current = true;
              hasDraggedRef.current = false;
              startXRef.current = e.pageX - el.offsetLeft;
              scrollLeftStartRef.current = el.scrollLeft;
            }}
            onMouseMove={(e) => {
              if (!isDraggingRef.current) return;
              const el = scrollContainerRef.current;
              if (!el) return;
              e.preventDefault();
              const x = e.pageX - el.offsetLeft;
              const walk = (x - startXRef.current) * 1.5;
              if (Math.abs(walk) > 5) hasDraggedRef.current = true;
              el.scrollLeft = scrollLeftStartRef.current - walk;
            }}
            onMouseUp={() => {
              isDraggingRef.current = false;
            }}
            onTouchStart={(e) => {
              const el = scrollContainerRef.current;
              if (!el || !e.touches[0]) return;
              setIsHovered(true);
              isDraggingRef.current = true;
              hasDraggedRef.current = false;
              startXRef.current = e.touches[0].pageX - el.offsetLeft;
              scrollLeftStartRef.current = el.scrollLeft;
            }}
            onTouchMove={(e) => {
              if (!isDraggingRef.current || !e.touches[0]) return;
              const el = scrollContainerRef.current;
              if (!el) return;
              const x = e.touches[0].pageX - el.offsetLeft;
              const walk = (x - startXRef.current) * 1.5;
              if (Math.abs(walk) > 5) hasDraggedRef.current = true;
              el.scrollLeft = scrollLeftStartRef.current - walk;
            }}
            onTouchEnd={() => {
              isDraggingRef.current = false;
              setIsHovered(false);
            }}
          >
            <div
              ref={scrollContainerRef}
              className="flex items-stretch gap-5 sm:gap-6 overflow-x-hidden no-scrollbar w-full select-none cursor-grab active:cursor-grabbing py-2 px-1"
              style={{ scrollBehavior: 'auto' }}
            >
              {flowProjects.map((proj, idx) => renderProjectCard(proj, idx, true))}
            </div>
          </div>
        ) : filteredProjects.length === 0 ? (
          <div className="py-12 text-center text-sm text-stone-400 rounded-2xl bg-white/[0.015] border border-white/[0.10] backdrop-blur-[4px]">
            {activeFilter === 'Favorites'
              ? 'No saved favorite projects yet. Tap ♡ on any project card to collect it here.'
              : 'No projects matched your filter.'}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-7">
            {filteredProjects.map((proj, idx) => renderProjectCard(proj, idx, false))}
          </div>
        )}
      </div>

      {selectedProject && (
        <CaseStudyModal project={selectedProject} onClose={() => setSelectedProject(null)} />
      )}
    </section>
  );
};
