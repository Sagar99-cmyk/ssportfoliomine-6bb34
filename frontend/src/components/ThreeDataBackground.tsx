import React, { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { VideoScrubber } from '../utils/videoScrubber';
import { Light3DBackground } from './Light3DBackground';

gsap.registerPlugin(ScrollTrigger);

/**
 * Full-viewport fitted studio backgrounds:
 * - Dark Mode: Bidirectional GSAP ScrollTrigger + VideoScrubber driving the user's
 *   scrub-optimized HTML5 video (`/video/dark-bg-video.mp4` on desktop,
 *   `/video/dark-bg-mobile.mp4` on mobile) directly from page scroll position (0% -> 100%).
 * - Light Mode: Dreamy Figma/Canva pastel mesh & editorial paper grain (`/light-figma-bg.svg`).
 */
export const ThreeDataBackground: React.FC<{ isDark?: boolean }> = ({ isDark = true }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const scrubberRef = useRef<VideoScrubber | null>(null);

  // Pick desktop vs compressed mobile video once so both are never downloaded simultaneously
  const [videoSrc] = useState<string>(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      return '/video/dark-bg-mobile.mp4';
    }
    return '/video/dark-bg-video.mp4';
  });

  const [scrollProgress, setScrollProgress] = useState(0);
  const [videoError, setVideoError] = useState(false);

  useEffect(() => {
    if (!isDark) return;
    const video = videoRef.current;
    if (!video) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const scrubber = new VideoScrubber(video, {
      onReady: () => {
        if (prefersReducedMotion) {
          scrubber.setProgress(0);
        } else {
          const maxScroll = Math.max(
            document.documentElement.scrollHeight - window.innerHeight,
            1
          );
          scrubber.setProgress(Math.min(Math.max(window.scrollY / maxScroll, 0), 1));
        }
      },
      onError: () => {
        setVideoError(true);
      },
    });
    scrubberRef.current = scrubber;

    if (prefersReducedMotion) {
      return () => {
        scrubber.destroy();
        scrubberRef.current = null;
      };
    }

    const trigger = ScrollTrigger.create({
      start: 0,
      end: 'max',
      scrub: true,
      invalidateOnRefresh: true,
      onUpdate: (self) => {
        setScrollProgress(self.progress);
        scrubber.setProgress(self.progress);
      },
    });

    const onResize = () => {
      ScrollTrigger.refresh();
    };
    window.addEventListener('resize', onResize, { passive: true });

    return () => {
      window.removeEventListener('resize', onResize);
      trigger.kill();
      scrubber.destroy();
      scrubberRef.current = null;
    };
  }, [isDark]);

  if (!isDark) {
    return <Light3DBackground />;
  }

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none z-0 overflow-hidden bg-[#060709]"
    >
      {!videoError ? (
        <video
          ref={videoRef}
          src={videoSrc}
          poster="/video/dark-bg-poster.jpg"
          muted
          playsInline
          preload="metadata"
          className="absolute inset-0 w-full h-full object-cover"
        />
      ) : (
        <div
          className="absolute inset-0 w-full h-full"
          style={{
            backgroundImage: "url('/video/dark-bg-poster.jpg')",
            backgroundSize: 'cover',
            backgroundPosition: 'center center',
          }}
        />
      )}

      {/* Very light edge vignette so the scroll-scrubbed video shines clearly through every div */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 88% 78% at 50% 45%, rgba(6,7,10,0.05) 0%, rgba(6,7,10,0.16) 68%, rgba(4,4,6,0.36) 100%)',
        }}
      />

      {/* Minimal ScrollTrigger orange progress hairline */}
      <div
        className="fixed top-0 left-0 h-[2px] z-50 bg-[#ff8a4c] transition-[width] duration-75"
        style={{ width: `${(scrollProgress * 100).toFixed(2)}%` }}
      />
    </div>
  );
};

export default ThreeDataBackground;
