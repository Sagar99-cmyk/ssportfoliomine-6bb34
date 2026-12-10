import React, { useEffect } from 'react';
import { Light3DBackground } from './Light3DBackground';

/**
 * Full-viewport fitted studio backgrounds:
 * - Dark Mode: Static clean dark background image (no video) with a subtle vignette overlay.
 * - Light Mode: Dreamy Figma/Canva pastel mesh & editorial paper grain (`/light-figma-bg.svg`).
 */
export const ThreeDataBackground: React.FC<{ isDark?: boolean }> = ({ isDark = true }) => {
  if (!isDark) {
    return <Light3DBackground />;
  }

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none z-0 overflow-hidden bg-[#060709]"
    >
      {/* Static dark background image — replaced the scroll-scrubbed video with a clean image */}
      <div
        className="absolute inset-0 w-full h-full"
        style={{
          backgroundImage: "url('/video/dark-bg-poster.jpg')",
          backgroundSize: 'cover',
          backgroundPosition: 'center center',
          backgroundRepeat: 'no-repeat',
          backgroundAttachment: 'fixed',
        }}
      />

      {/* Deep dark overlay so content stays readable over the image */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 90% 80% at 50% 40%, rgba(6,7,10,0.25) 0%, rgba(6,7,10,0.65) 55%, rgba(4,4,6,0.92) 100%)',
        }}
      />

      {/* Subtle edge vignette */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 88% 78% at 50% 45%, rgba(6,7,10,0.05) 0%, rgba(6,7,10,0.16) 68%, rgba(4,4,6,0.36) 100%)',
        }}
      />
    </div>
  );
};

export default ThreeDataBackground;
