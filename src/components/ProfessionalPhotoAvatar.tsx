import React, { useState, useEffect, useRef } from 'react';
import { useTheme } from '../context/ThemeContext';

interface ProfessionalPhotoAvatarProps {
  className?: string;
  sizeClassName?: string;
  showStatusIndicator?: boolean;
}

export const ProfessionalPhotoAvatar: React.FC<ProfessionalPhotoAvatarProps> = ({
  className = '',
  sizeClassName = 'w-44 h-44 xs:w-48 xs:h-48 sm:w-60 sm:h-60 md:w-68 md:h-68 lg:w-76 lg:h-76',
  showStatusIndicator = true,
}) => {
  const { theme } = useTheme();
  const isLight = theme === 'light';
  const [isBlinking, setIsBlinking] = useState(false);
  const clickBlinkTimerRef = useRef<number | null>(null);

  // Natural Human Eye Blink Cycle (4.5s to 6.2s intervals, 135ms duration, occasional double-blink)
  useEffect(() => {
    let blinkTimer: number;
    let finishTimer: number;
    let doubleBlinkStartTimer: number;
    let doubleBlinkEndTimer: number;

    const scheduleNextBlink = () => {
      // Natural randomized interval between 4500ms and 6200ms
      const intervalMs = Math.floor(Math.random() * 1700) + 4500;

      blinkTimer = window.setTimeout(() => {
        setIsBlinking(true);

        finishTimer = window.setTimeout(() => {
          setIsBlinking(false);

          // 12% probability of a natural human micro-double-blink
          if (Math.random() < 0.12) {
            doubleBlinkStartTimer = window.setTimeout(() => {
              setIsBlinking(true);
              doubleBlinkEndTimer = window.setTimeout(() => {
                setIsBlinking(false);
                scheduleNextBlink();
              }, 110);
            }, 90);
          } else {
            scheduleNextBlink();
          }
        }, 135);
      }, intervalMs);
    };

    scheduleNextBlink();

    return () => {
      clearTimeout(blinkTimer);
      clearTimeout(finishTimer);
      clearTimeout(doubleBlinkStartTimer);
      clearTimeout(doubleBlinkEndTimer);
      if (clickBlinkTimerRef.current) clearTimeout(clickBlinkTimerRef.current);
    };
  }, []);

  // Interactive Click / Tap: triggers an eye blink with zero background movement or zoom
  const handleInteraction = () => {
    if (clickBlinkTimerRef.current) clearTimeout(clickBlinkTimerRef.current);
    setIsBlinking(true);
    clickBlinkTimerRef.current = window.setTimeout(() => {
      setIsBlinking(false);
    }, 150);
  };

  return (
    <div
      className={`relative flex flex-col items-center select-none bg-transparent ${className}`}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/*
        Stationary Living Profile Frame:
        - Consistent transparent / translucent-white circular background & crimson ring (no movement, no tilt, no zoom)
        - Preserves natural human eye-blink animation cycle + instant click-to-blink
      */}
      <div
        onClick={handleInteraction}
        className={`relative ${sizeClassName} rounded-full border-2 flex items-center justify-center overflow-hidden cursor-pointer select-none bg-transparent ${
          isLight
            ? 'border-[#b08968]/70 shadow-sm'
            : 'border-white/25 shadow-sm'
        }`}
        style={{
          touchAction: 'manipulation',
          userSelect: 'none',
          WebkitUserSelect: 'none',
          WebkitTouchCallout: 'none',
        }}
      >
        {/* Inner Image Frame */}
        <div
          className="relative w-full h-full bg-transparent flex items-center justify-center select-none pointer-events-none"
          style={{
            filter: isLight
              ? 'drop-shadow(0 6px 16px rgba(15, 23, 42, 0.14))'
              : 'drop-shadow(0 12px 28px rgba(0, 0, 0, 0.45))',
          }}
        >
          {/* Base Open Eyes Portrait (100% Solid, Never Fades, Zero Flash) */}
          <img
            src="/profile-transparent-open.png"
            alt="Sagar Singh"
            draggable={false}
            onDragStart={(e) => e.preventDefault()}
            className="absolute inset-0 w-full h-full object-contain object-bottom select-none pointer-events-none"
            style={{
              imageRendering: 'auto',
              userSelect: 'none',
              WebkitUserSelect: 'none',
              WebkitTouchCallout: 'none',
            }}
            loading="eager"
            onError={(e) => {
              (e.target as HTMLImageElement).src = '/profile2.png';
            }}
          />

          {/* Eyelid Closed Overlay (Instant Cut - Natural Eye Blink) */}
          <img
            src="/profile-transparent-closed.png"
            alt="Sagar Singh Blink"
            draggable={false}
            onDragStart={(e) => e.preventDefault()}
            className="absolute inset-0 w-full h-full object-contain object-bottom select-none pointer-events-none z-10"
            style={{
              imageRendering: 'auto',
              display: isBlinking ? 'block' : 'none',
              userSelect: 'none',
              WebkitUserSelect: 'none',
              WebkitTouchCallout: 'none',
            }}
            loading="eager"
            onError={(e) => {
              (e.target as HTMLImageElement).src = '/profile2-closed.png';
            }}
          />
        </div>

        {/* Online Availability Pulse Indicator */}
        {showStatusIndicator && (
          <span className="absolute bottom-3 right-6 xs:right-8 flex h-3.5 w-3.5 pointer-events-none z-30">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-3.5 w-3.5 bg-emerald-500 border-2 border-white shadow-xs"></span>
          </span>
        )}
      </div>
    </div>
  );
};
