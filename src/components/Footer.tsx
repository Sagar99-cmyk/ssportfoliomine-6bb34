import React from 'react';
import { ArrowUp, Github, Linkedin } from 'lucide-react';
import { Profile } from '../types';
import { useTheme } from '../context/ThemeContext';

interface FooterProps {
  profile?: Profile;
}

export const Footer: React.FC<FooterProps> = () => {
  const { theme } = useTheme();
  const isLight = theme === 'light';

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <footer
      className={`relative py-8 overflow-hidden select-none bg-transparent transition-colors ${
        isLight ? 'text-stone-700' : 'text-stone-300'
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
        <div
          className={`flex flex-col sm:flex-row items-center justify-between gap-4 text-xs font-mono ${
            isLight ? 'text-stone-600' : 'text-stone-400'
          }`}
        >
          <div className="flex items-center gap-4">
            <span>© {new Date().getFullYear()} All rights reserved.</span>
            <a
              href="https://github.com/Sagar99-cmyk"
              target="_blank"
              rel="noreferrer"
              className={`transition-colors ${
                isLight ? 'text-stone-600 hover:text-stone-900' : 'text-stone-400 hover:text-white'
              }`}
              title="GitHub"
            >
              <Github className="w-4 h-4" />
            </a>
            <a
              href="https://linkedin.com/in/sagarsingh2005"
              target="_blank"
              rel="noreferrer"
              className={`transition-colors ${
                isLight ? 'text-stone-600 hover:text-sky-600' : 'text-stone-400 hover:text-sky-400'
              }`}
              title="LinkedIn"
            >
              <Linkedin className="w-4 h-4" />
            </a>
          </div>

          <button
            type="button"
            onClick={scrollToTop}
            aria-label="Back to Top"
            className={`group flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[11px] border transition-colors cursor-pointer ${
              isLight
                ? 'border-stone-300 bg-stone-100 hover:bg-stone-200 text-stone-800'
                : 'border-white/[0.14] bg-white/[0.04] hover:bg-white/[0.10] text-stone-300 hover:text-white'
            }`}
          >
            <ArrowUp className="w-3.5 h-3.5 text-rose-400" />
            <span>Top</span>
          </button>
        </div>
      </div>
    </footer>
  );
};
