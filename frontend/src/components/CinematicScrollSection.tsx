import React, { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { VideoScrubber } from '../utils/videoScrubber';

gsap.registerPlugin(ScrollTrigger);

const formatSeconds = (sec: number): string => {
  if (!Number.isFinite(sec) || sec < 0) return '00:00';
  const whole = Math.floor(sec);
  const mins = Math.floor(whole / 60);
  const secs = whole % 60;
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
};

export const CinematicScrollSection: React.FC = () => {
  const sectionRef = useRef<HTMLElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const scrubberRef = useRef<VideoScrubber | null>(null);
  const lastProgressRef = useRef(0);

  // Pick desktop vs compressed mobile source once so both are never downloaded simultaneously
  const [videoSrc] = useState<string>(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      return '/video/92718-637669246-mobile.mp4';
    }
    return '/video/92718-637669246.mp4';
  });

  const [isLoading, setIsLoading] = useState(true);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [direction, setDirection] = useState<'down' | 'up'>('down');
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(11.25);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const section = sectionRef.current;
    const video = videoRef.current;
    if (!section || !video) return;

    const scrubber = new VideoScrubber(video, {
      onReady: (dur) => {
        setDuration(dur);
        setIsLoading(false);
        if (reducedMotion) {
          scrubber.setProgress(1);
        }
      },
      onTimeUpdate: (time, dur) => {
        setCurrentTime(time);
        if (dur > 0) setDuration(dur);
      },
      onError: (msg) => {
        setIsLoading(false);
        setVideoError(msg);
      },
    });
    scrubberRef.current = scrubber;

    if (reducedMotion) {
      return () => {
        scrubber.destroy();
        scrubberRef.current = null;
      };
    }

    const trigger = ScrollTrigger.create({
      trigger: section,
      start: 'top top',
      end: '+=340%',
      pin: true,
      scrub: true,
      anticipatePin: 1,
      invalidateOnRefresh: true,
      onUpdate: (self) => {
        const p = self.progress;
        if (Math.abs(p - lastProgressRef.current) > 0.0005) {
          setDirection(p >= lastProgressRef.current ? 'down' : 'up');
          lastProgressRef.current = p;
        }
        setProgress(p);
        scrubber.setProgress(p);
      },
    });

    const handleResize = () => {
      ScrollTrigger.refresh();
    };
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      trigger.kill();
      scrubber.destroy();
      scrubberRef.current = null;
    };
  }, [reducedMotion]);

  // Smooth end-of-video dissolve into the portfolio below (preserves final frame, no black screen)
  const exitFade = progress > 0.92 ? Math.min((progress - 0.92) / 0.08, 1) : 0;

  return (
    <section
      ref={sectionRef}
      id="cinematic-intro"
      aria-label="Scroll-Controlled Cinematic Sequence"
      className="relative w-full h-[100dvh] overflow-hidden select-none bg-[#09090b]"
    >
      {/* Full-Viewport HTML5 Video (No browser controls, no autoplay, scrub-only) */}
      <video
        ref={videoRef}
        src={videoSrc}
        poster="/video/92718-637669246-poster.jpg"
        preload="metadata"
        muted
        playsInline
        disablePictureInPicture
        className="w-full h-full object-cover block will-change-transform"
        style={{
          opacity: 1 - exitFade * 0.55,
          transform: `scale(${1 + exitFade * 0.03})`,
        }}
      />

      {/* Smooth End-of-Video Atmospheric Blend into Portfolio (Zero Black Screen) */}
      <div
        aria-hidden="true"
        className="absolute inset-x-0 bottom-0 h-32 pointer-events-none"
        style={{
          background:
            'linear-gradient(to bottom, transparent 0%, rgba(6,7,9,0.55) 75%, rgba(6,7,9,0.92) 100%)',
          opacity: 0.45 + exitFade * 0.55,
        }}
      />

      {/* Minimal Loading Indicator */}
      {isLoading && !videoError && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/35 backdrop-blur-xs pointer-events-none z-20">
          <div className="flex items-center gap-2.5 px-4 py-2 rounded-full bg-black/60 border border-white/15 text-xs font-mono text-stone-200">
            <span className="w-2 h-2 rounded-full bg-orange-400 animate-ping" />
            <span>Loading Cinematic Sequence...</span>
          </div>
        </div>
      )}

      {/* Subtle Error Fallback */}
      {videoError && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-20">
          <span className="px-4 py-2 rounded-full bg-black/70 border border-white/15 text-xs font-mono text-stone-300">
            {videoError}
          </span>
        </div>
      )}

      {/* Minimal Progress HUD: Thin Orange Line + Direction + Subtle Timestamp */}
      <div className="absolute inset-x-0 bottom-0 z-30 pointer-events-none">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-4 flex items-center justify-between text-[11px] font-mono text-white/85 drop-shadow-[0_1px_4px_rgba(0,0,0,0.8)]">
          <div className="inline-flex items-center gap-1.5">
            {direction === 'down' ? (
              <ArrowDown className="w-3.5 h-3.5 text-orange-400" />
            ) : (
              <ArrowUp className="w-3.5 h-3.5 text-orange-400" />
            )}
            <span className="uppercase tracking-wider">
              {progress >= 0.99
                ? 'Portfolio Ready'
                : progress <= 0.01
                ? 'Scroll to Explore'
                : direction === 'down'
                ? 'Scrolling Forward'
                : 'Reversing'}
            </span>
          </div>

          <div className="tabular-nums text-white/75">
            {formatSeconds(currentTime)} / {formatSeconds(duration)}
          </div>
        </div>

        {/* Thin Orange ScrollTrigger Progress Line */}
        <div className="w-full h-[3px] bg-white/15 overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-orange-500 via-amber-400 to-orange-500 transition-[width] duration-75 ease-out"
            style={{ width: `${Math.round(progress * 1000) / 10}%` }}
          />
        </div>
      </div>
    </section>
  );
};

export default CinematicScrollSection;
