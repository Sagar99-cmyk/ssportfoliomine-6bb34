import React from 'react';
import {
  GraduationCap,
  ExternalLink,
  Calendar,
  MapPin,
  CheckCircle2,
  BookOpen,
  School,
  Trophy,
  ShieldCheck,
  Medal,
  Award,
} from 'lucide-react';
import { Education, Achievement } from '../types';
import { DEFAULT_EDUCATION, DEFAULT_ACHIEVEMENTS } from '../data/defaultData';
import { useTheme } from '../context/ThemeContext';

interface EducationAchievementsProps {
  education: Education[];
  achievements: Achievement[];
}

export const EducationAchievements: React.FC<EducationAchievementsProps> = ({
  education,
  achievements,
}) => {
  const { theme } = useTheme();
  const isLight = theme === 'light';
  const activeEducation = education && education.length > 0 ? education : DEFAULT_EDUCATION;
  const activeAchievements = achievements && achievements.length > 0 ? achievements : DEFAULT_ACHIEVEMENTS;

  // Sort in hierarchical order: Degree (Level 1) -> Higher Secondary (Level 2) -> Secondary (Level 3)
  const hierarchicalEducation = [...activeEducation].sort((a, b) => {
    const orderA =
      a.order ??
      (a as any).hierarchy_level ??
      (a.degree.includes('Bachelor') ? 1 : a.degree.includes('Higher') ? 2 : 3);
    const orderB =
      b.order ??
      (b as any).hierarchy_level ??
      (b.degree.includes('Bachelor') ? 1 : b.degree.includes('Higher') ? 2 : 3);
    return orderA - orderB;
  });

  const glassCardClass = isLight
    ? 'bg-white/95 border-stone-200/90 shadow-sm hover:shadow-md hover:border-[#FF7417]'
    : 'bg-[#141413]/85 backdrop-blur-md border-white/15 hover:border-[#FF7417]/50 hover:bg-[#1A1C1B]/90 shadow-lg';

  return (
    <section
      id="education"
      className="py-20 scroll-mt-20 border-t border-white/[0.08] relative overflow-hidden"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10 relative z-10">
        {/* Section Header in Translucent Obsidian Glass Frame */}
        <div
          className={`rounded-3xl p-6 sm:p-8 border backdrop-blur-md space-y-3 ${
            isLight
              ? 'bg-white/90 border-stone-200/80'
              : 'bg-[#141413]/85 border-white/15'
          }`}
        >
          <div
            className={`inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold font-mono tracking-wider uppercase border ${
              isLight
                ? 'bg-[#FFEDE6] text-[#793100] border-[#FF7417]/40'
                : 'bg-[#FF7417]/10 text-[#FF7417] border-[#FF7417]/30'
            }`}
          >
            <GraduationCap className="w-3.5 h-3.5" />
            <span>Foundation · Academic Hierarchy</span>
          </div>

          <h2
            className={`text-3xl sm:text-5xl font-extrabold tracking-tight ${
              isLight ? 'text-stone-900' : 'text-white'
            }`}
          >
            Education &amp; Milestones
          </h2>

          <p
            className={`text-sm sm:text-base leading-relaxed max-w-3xl ${
              isLight ? 'text-stone-600' : 'text-stone-300/85'
            }`}
          >
            Chronological academic hierarchy from Undergraduate Degree through Higher Secondary (+2) and Secondary (10th), paired with verified honors, NCC leadership credentials, and industry certifications.
          </p>
        </div>

        {/* 2-Column Layout matching Light Mode Hierarchy + Verified Honors */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Column: Clean Stepped Education Hierarchy (7 cols) */}
          <div className="lg:col-span-7 space-y-6">
            <div
              className={`flex items-center justify-between pb-3 border-b ${
                isLight ? 'border-stone-200' : 'border-white/[0.10]'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-lg bg-amber-500/10 text-amber-400 border border-amber-400/25">
                  <GraduationCap className="w-5 h-5" />
                </div>
                <div>
                  <h3 className={`text-lg font-bold ${isLight ? 'text-stone-900' : 'text-white'}`}>
                    Education Hierarchy
                  </h3>
                  <p className={`text-xs font-mono ${isLight ? 'text-stone-500' : 'text-stone-400'}`}>
                    Undergraduate Degree → Higher Secondary (+2) → Secondary (10th)
                  </p>
                </div>
              </div>
              <span
                className={`text-[11px] font-mono px-2.5 py-1 rounded-full border backdrop-blur-[4px] ${
                  isLight
                    ? 'bg-stone-100 text-stone-700 border-stone-200'
                    : 'bg-white/[0.02] text-amber-200 border-white/[0.12]'
                }`}
              >
                {hierarchicalEducation.length} Levels
              </span>
            </div>

            {/* Stepped Education Hierarchy Cards (Clean Stack without vertical line) */}
            <div className="space-y-5">
              {hierarchicalEducation.map((edu, idx) => {
                const degreeStr = edu.degree || '';
                const isUndergrad = degreeStr.includes('Bachelor') || idx === 0;
                const isHigherSec = degreeStr.includes('Higher') || idx === 1;
                const gradeStr = edu.gradeGpa || (edu as any).grade_gpa || '';

                const levelLabel =
                  edu.level || (edu as any).hierarchy_level
                    ? `Level ${edu.level || (edu as any).hierarchy_level} · ${
                        isUndergrad
                          ? 'Undergraduate Degree'
                          : isHigherSec
                          ? 'Higher Secondary (+2)'
                          : 'Secondary (10th)'
                      }`
                    : isUndergrad
                    ? 'Level 1 · Undergraduate Degree'
                    : isHigherSec
                    ? 'Level 2 · Higher Secondary (+2)'
                    : 'Level 3 · Secondary (10th)';

                return (
                  <div key={edu.id || idx} className="relative group">
                    {/* Translucent Obsidian Glass Card */}
                    <div className={`p-5 sm:p-6 rounded-2xl border transition-all duration-300 ${glassCardClass}`}>
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase tracking-wider border ${
                            isLight
                              ? 'bg-rose-50 text-rose-700 border-rose-200'
                              : isUndergrad
                              ? 'bg-rose-500/15 text-rose-300 border-rose-400/30'
                              : isHigherSec
                              ? 'bg-amber-500/15 text-amber-300 border-amber-400/30'
                              : 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30'
                          }`}
                        >
                          {levelLabel}
                        </span>

                        <div className={`flex items-center gap-1.5 text-xs font-mono ${isLight ? 'text-stone-500' : 'text-stone-400'}`}>
                          <Calendar className="w-3.5 h-3.5" />
                          <span>{edu.period}</span>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <h4 className={`text-lg font-bold tracking-tight ${isLight ? 'text-stone-900' : 'text-white'}`}>
                          {edu.degree}
                        </h4>

                        <div className={`flex flex-wrap items-center gap-2 text-xs font-medium ${isLight ? 'text-stone-700' : 'text-stone-300'}`}>
                          <School className="w-4 h-4 text-amber-400 shrink-0" />
                          <span className={`font-semibold ${isLight ? 'text-rose-700' : 'text-amber-200'}`}>
                            {edu.institution}
                          </span>
                          <span className="text-stone-500">·</span>
                          <MapPin className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                          <span className={isLight ? 'text-stone-600' : 'text-stone-400'}>{edu.location}</span>

                          {gradeStr && (
                            <>
                              <span className="text-stone-500">·</span>
                              <span
                                className={`px-2.5 py-0.5 rounded-full font-mono text-[11px] font-bold border ${
                                  isLight
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                                    : 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30'
                                }`}
                              >
                                {gradeStr}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <p className={`mt-3 text-xs sm:text-sm leading-relaxed ${isLight ? 'text-stone-600' : 'text-stone-300/90'}`}>
                        {edu.description}
                      </p>

                      {edu.highlights && edu.highlights.length > 0 && (
                        <div className={`mt-4 pt-3.5 border-t space-y-2 ${isLight ? 'border-stone-200' : 'border-white/[0.08]'}`}>
                          <span className={`text-[10px] font-mono uppercase tracking-wider font-semibold flex items-center gap-1.5 ${isLight ? 'text-stone-600' : 'text-stone-400'}`}>
                            <BookOpen className="w-3 h-3 text-amber-400" />
                            <span>Curriculum Focus &amp; Highlights</span>
                          </span>
                          <ul className="space-y-1.5">
                            {edu.highlights.map((h, i) => (
                              <li key={i} className={`flex items-start gap-2 text-xs leading-normal ${isLight ? 'text-stone-700' : 'text-stone-300'}`}>
                                <CheckCircle2 className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                                <span>{h}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right Column: Verified Honors & Certifications (5 cols) */}
          <div className="lg:col-span-5 space-y-6">
            <div
              className={`flex items-center justify-between pb-3 border-b ${
                isLight ? 'border-stone-200' : 'border-white/[0.10]'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-lg bg-amber-500/10 text-amber-400 border border-amber-400/25">
                  <Trophy className="w-5 h-5" />
                </div>
                <div>
                  <h3 className={`text-lg font-bold ${isLight ? 'text-stone-900' : 'text-white'}`}>
                    Achievements &amp; Honors
                  </h3>
                  <p className={`text-xs font-mono ${isLight ? 'text-stone-500' : 'text-stone-400'}`}>
                    Competitions, NCC Rank &amp; Certifications
                  </p>
                </div>
              </div>
              <span
                className={`text-[11px] font-mono px-2.5 py-1 rounded-full border backdrop-blur-[4px] ${
                  isLight
                    ? 'bg-stone-100 text-stone-700 border-stone-200'
                    : 'bg-white/[0.02] text-amber-200 border-white/[0.12]'
                }`}
              >
                {activeAchievements.length} Badges
              </span>
            </div>

            <div className="space-y-4">
              {activeAchievements.map((ach, aIdx) => {
                const year = ach.issueDate || (ach as any).issue_date || '2025';
                const credId = ach.credentialId || (ach as any).credential_id;
                const credUrl = ach.credentialUrl || (ach as any).credential_url;
                const skillsList = ach.skills || (ach as any).skills_tags || [];
                const achDesc = ach.description || (ach as any).desc || '';

                const isQuiz = ach.title.toLowerCase().includes('quiz') || ach.title.toLowerCase().includes('place');
                const isNCC = ach.title.toLowerCase().includes('ncc') || ach.title.toLowerCase().includes('sergeant');
                const isPBI = ach.title.toLowerCase().includes('power bi') || ach.title.toLowerCase().includes('bi');

                return (
                  <div
                    key={ach.id || aIdx}
                    className={`p-5 rounded-2xl border transition-all duration-300 space-y-3 group ${glassCardClass}`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1 flex-1">
                        <div className="flex items-center gap-1.5">
                          {isQuiz ? (
                            <span className="text-amber-400 text-xs font-mono font-bold flex items-center gap-1">
                              <Trophy className="w-3.5 h-3.5" />
                              <span>Competition Finalist</span>
                            </span>
                          ) : isNCC ? (
                            <span className="text-emerald-400 text-xs font-mono font-bold flex items-center gap-1">
                              <ShieldCheck className="w-3.5 h-3.5" />
                              <span>Defense Cadets · NCC</span>
                            </span>
                          ) : isPBI ? (
                            <span className="text-rose-400 text-xs font-mono font-bold flex items-center gap-1">
                              <Award className="w-3.5 h-3.5" />
                              <span>Analytics Specialization</span>
                            </span>
                          ) : (
                            <span className="text-sky-400 text-xs font-mono font-bold flex items-center gap-1">
                              <Medal className="w-3.5 h-3.5" />
                              <span>Industry Credential</span>
                            </span>
                          )}
                        </div>

                        <h4
                          className={`text-sm font-bold transition-colors ${
                            isLight ? 'text-stone-900 group-hover:text-amber-600' : 'text-white group-hover:text-amber-300'
                          }`}
                        >
                          {ach.title}
                        </h4>

                        <p className={`text-xs font-medium ${isLight ? 'text-stone-600' : 'text-stone-400'}`}>
                          {ach.issuer}
                        </p>
                      </div>

                      {credUrl && (
                        <a
                          href={credUrl}
                          target="_blank"
                          rel="noreferrer"
                          className={`p-2 rounded-xl border transition shrink-0 ${
                            isLight
                              ? 'text-stone-600 hover:text-amber-600 bg-stone-100 hover:bg-stone-200 border-stone-200'
                              : 'text-stone-300 hover:text-amber-300 bg-white/[0.02] border-white/[0.12] hover:border-amber-400/50'
                          }`}
                          title="View Verified Certificate"
                        >
                          <ExternalLink className="w-4 h-4" />
                        </a>
                      )}
                    </div>

                    {achDesc && (
                      <p className={`text-xs leading-relaxed pt-1 ${isLight ? 'text-stone-600' : 'text-stone-300/90'}`}>
                        {achDesc}
                      </p>
                    )}

                    <div className="flex items-center justify-between text-[11px] font-mono pt-1 text-stone-400">
                      <span>Year: {year}</span>
                      {credId && (
                        <span
                          className={`px-2 py-0.5 rounded border ${
                            isLight
                              ? 'text-stone-700 bg-stone-100 border-stone-200'
                              : 'text-stone-300 bg-white/[0.02] border-white/[0.12]'
                          }`}
                        >
                          {credId}
                        </span>
                      )}
                    </div>

                    {skillsList && skillsList.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        {skillsList.map((s: string, sIdx: number) => (
                          <span
                            key={sIdx}
                            className={`px-2 py-0.5 text-[10px] font-mono rounded border ${
                              isLight
                                ? 'bg-stone-100 text-stone-700 border-stone-200'
                                : 'bg-white/[0.02] text-stone-300 border-white/[0.12]'
                            }`}
                          >
                            {s}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Extracurricular Leadership & Discipline Banner */}
        <div className="w-full max-w-4xl mx-auto pt-2">
          <div
            className={`p-6 sm:p-8 rounded-3xl border text-left space-y-4 transition-all duration-300 relative overflow-hidden group backdrop-blur-[4px] ${
              isLight
                ? 'bg-white/95 border-stone-200/90 text-stone-900 shadow-md'
                : 'bg-white/[0.015] border-white/[0.12] hover:border-white/25'
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div
                  className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 border ${
                    isLight
                      ? 'bg-rose-50 border-rose-200 text-rose-600'
                      : 'bg-amber-500/15 border-amber-400/35 text-amber-300'
                  }`}
                >
                  <ShieldCheck className="w-6 h-6" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono font-bold uppercase tracking-wider text-amber-400">
                      National Cadets &amp; College Leadership
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold border ${
                        isLight
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                          : 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30'
                      }`}
                    >
                      Verified
                    </span>
                  </div>
                  <h3 className={`text-lg sm:text-xl font-bold tracking-tight ${isLight ? 'text-stone-900' : 'text-white'}`}>
                    Extracurricular Leadership &amp; Discipline Track Record
                  </h3>
                </div>
              </div>

              <span
                className={`px-3 py-1 rounded-full text-xs font-mono border shrink-0 ${
                  isLight ? 'bg-stone-100 border-stone-200 text-stone-700' : 'bg-white/[0.02] border-white/[0.12] text-stone-300'
                }`}
              >
                Presidency College &amp; NCC
              </span>
            </div>

            <p className={`text-xs sm:text-sm leading-relaxed max-w-3xl ${isLight ? 'text-stone-600' : 'text-stone-300/90'}`}>
              Volunteered in organizing multiple college and inter-college technical events at Presidency College. Completed rigorous National Cadet Corps (NCC) training camps (CATC1 &amp; CATC2), earning the distinguished <strong>Sergeant Rank</strong> and <strong>NCC &quot;B&quot; Certificate</strong> with exceptional leadership, teamwork, and tactical discipline ratings.
            </p>

            <div className={`flex flex-wrap items-center gap-2 pt-2 border-t ${isLight ? 'border-stone-200' : 'border-white/[0.08]'}`}>
              {[
                'NCC Sergeant Rank',
                'NCC "B" Certificate Recipient',
                'CATC1 & CATC2 Camps',
                'Presidency Tech Events Organizer',
                'Team Coordination & Discipline',
              ].map((badge, bIdx) => (
                <span
                  key={bIdx}
                  className={`px-3 py-1 text-xs font-mono font-medium rounded-full border transition-colors ${
                    isLight
                      ? 'bg-stone-100 text-stone-800 border-stone-200'
                      : 'bg-white/[0.02] text-stone-300 border-white/[0.12] hover:border-amber-400/45'
                  }`}
                >
                  {badge}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
