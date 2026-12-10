import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Volume2, VolumeX, AudioLines, Video } from 'lucide-react';
import { SoundSpherePlayer } from './SoundSpherePlayer';

interface DemoVideoModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: 'audio' | 'video';
}

export const DemoVideoModal: React.FC<DemoVideoModalProps> = ({
  isOpen,
  onClose,
  initialTab = 'audio',
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [activeTab, setActiveTab] = useState<'audio' | 'video'>(initialTab);
  const [isMuted, setIsMuted] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (!isOpen) return;

    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = originalOverflow;
    };
  }, [isOpen, onClose]);

  // Play video only when Video Intro tab is active, pause otherwise
  useEffect(() => {
    if (isOpen && activeTab === 'video') {
      if (videoRef.current) {
        videoRef.current.currentTime = 0;
        videoRef.current.play().catch(() => {
          if (videoRef.current) {
            videoRef.current.muted = true;
            setIsMuted(true);
            videoRef.current.play().catch(() => {});
          }
        });
      }
    } else if (videoRef.current) {
      videoRef.current.pause();
    }
  }, [isOpen, activeTab]);

  if (!isOpen || !mounted || typeof document === 'undefined') return null;

  const modalContent = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Sagar Singh Intro — Audio & Video"
      className="fixed inset-0 !z-[999999] flex items-center justify-center bg-black/45 backdrop-blur-sm p-2 sm:p-6 animate-fadeIn select-none"
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        width: '100vw',
        height: '100vh',
      }}
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-3xl max-h-[92vh] flex flex-col items-center justify-center rounded-2xl overflow-hidden bg-white/[0.04] backdrop-blur-xl shadow-[0_0_70px_rgba(0,0,0,0.65)] border border-white/[0.16]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Bar: Audio Intro / Video Intro Tabs + Controls */}
        <div className="w-full px-4 py-3 border-b border-white/[0.12] bg-white/[0.04] backdrop-blur-md flex items-center justify-between gap-3 z-40">
          <div className="flex items-center gap-1.5 bg-white/5 p-1 rounded-full border border-white/10">
            <button
              type="button"
              onClick={() => setActiveTab('audio')}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'audio'
                  ? 'bg-[#ff8a4c] text-black shadow-sm'
                  : 'text-stone-300 hover:text-white'
              }`}
            >
              <AudioLines className="w-3.5 h-3.5" />
              <span>Audio Intro</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('video')}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'video'
                  ? 'bg-rose-600 text-white shadow-sm'
                  : 'text-stone-300 hover:text-white'
              }`}
            >
              <Video className="w-3.5 h-3.5" />
              <span>Video Intro</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            {activeTab === 'video' && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (videoRef.current) {
                    videoRef.current.muted = !videoRef.current.muted;
                    setIsMuted(videoRef.current.muted);
                  }
                }}
                aria-label={isMuted ? 'Unmute Video' : 'Mute Video'}
                className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-white border border-white/20 flex items-center justify-center transition-all cursor-pointer active:scale-90"
                title={isMuted ? 'Unmute Audio' : 'Mute Audio'}
              >
                {isMuted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4 text-emerald-400" />}
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close Intro"
              className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-white border border-white/20 flex items-center justify-center transition-all cursor-pointer active:scale-90"
              title="Close (Esc)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Modal Body: Sound Sphere Audio Intro vs Existing Video Intro */}
        {activeTab === 'audio' ? (
          <SoundSpherePlayer autoPlay />
        ) : (
          <div className="w-full p-2 sm:p-4 flex items-center justify-center bg-transparent">
            <video
              ref={videoRef}
              src="/videos/intro.mp4"
              controls
              autoPlay
              playsInline
              loop
              preload="auto"
              className="w-full max-h-[75vh] aspect-video object-contain rounded-xl bg-transparent"
            >
              <source src="/videos/intro.mp4" type="video/mp4" />
              Your browser does not support HTML5 video.
            </video>
          </div>
        )}
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
};
