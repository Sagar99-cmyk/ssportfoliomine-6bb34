import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Upload, Play, Pause, Globe, ChevronDown, Check } from 'lucide-react';

interface SoundSpherePlayerProps {
  src?: string;
  autoPlay?: boolean;
}

const INTRO_TRACKS = [
  { id: 'en', label: 'English', nativeLabel: 'English', src: '/audio/sagar-intro-en.mp3' },
  { id: 'ne', label: 'Nepali', nativeLabel: 'नेपाली', src: '/audio/sagar-intro-ne.mp3' },
  { id: 'hi', label: 'Hindi', nativeLabel: 'हिन्दी', src: '/audio/sagar-intro-hi.mp3' },
] as const;

type IntroLang = (typeof INTRO_TRACKS)[number]['id'];

const formatTime = (sec: number): string => {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
};

export const SoundSpherePlayer: React.FC<SoundSpherePlayerProps> = ({
  src = '/audio/sagar-intro-en.mp3',
  autoPlay = true,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const sourceRef = useRef<MediaElementAudioSourceNode | null>(null);
  const freqDataRef = useRef<Uint8Array<ArrayBuffer> | null>(null);

  const burstImpulseRef = useRef(0);
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [trackName, setTrackName] = useState('Sagar Singh — English Intro');
  const [selectedLang, setSelectedLang] = useState<IntroLang | 'custom'>('en');
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const [audioSrc, setAudioSrc] = useState(src);
  const [isDragOver, setIsDragOver] = useState(false);

  const handleSelectLanguage = (track: (typeof INTRO_TRACKS)[number]) => {
    setSelectedLang(track.id);
    setTrackName(`Sagar Singh — ${track.label} Intro`);
    setCurrentTime(0);
    setLangMenuOpen(false);
    ensureAudioGraph();
    if (audioSrc === track.src && audioRef.current) {
      audioRef.current.currentTime = 0;
      audioRef.current.play().then(() => setIsPlaying(true)).catch(() => {});
    } else {
      setAudioSrc(track.src);
    }
  };

  const ensureAudioGraph = () => {
    const audio = audioRef.current;
    if (!audio) return;

    if (!audioCtxRef.current) {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.84;

      const source = ctx.createMediaElementSource(audio);
      source.connect(analyser);
      analyser.connect(ctx.destination);

      audioCtxRef.current = ctx;
      analyserRef.current = analyser;
      sourceRef.current = source;
      freqDataRef.current = new Uint8Array(analyser.frequencyBinCount) as Uint8Array<ArrayBuffer>;
    }

    if (audioCtxRef.current?.state === 'suspended') {
      audioCtxRef.current.resume().catch(() => {});
    }
  };

  const togglePlay = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    ensureAudioGraph();

    if (audio.paused) {
      try {
        await audio.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
    } else {
      audio.pause();
      setIsPlaying(false);
    }
  };

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    if (autoPlay) {
      ensureAudioGraph();
      audio.currentTime = 0;
      audio
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    }

    return () => {
      audio.pause();
    };
  }, [audioSrc, autoPlay]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && (e.target as HTMLElement)?.tagName !== 'INPUT') {
        e.preventDefault();
        togglePlay();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    return () => {
      try {
        sourceRef.current?.disconnect();
        analyserRef.current?.disconnect();
        if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
          audioCtxRef.current.close().catch(() => {});
        }
      } catch {}
    };
  }, []);

  // Three.js Pure Shimmering Sandy Particle Sphere
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      return;
    }

    const getSize = () => ({
      w: canvas.clientWidth || 720,
      h: canvas.clientHeight || 480,
    });

    const { w, h } = getSize();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    renderer.setClearColor(0x000000, 0);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 100);
    // Extra zoomed-out default framing so the whole particle sphere fits with generous room
    camera.position.set(0, 0.2, w < 560 ? 9.5 : 8.6);

    // Slow-motion 360° OrbitControls
    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.045;
    controls.enablePan = false;
    controls.minDistance = 4.0;
    controls.maxDistance = 14.0;
    controls.autoRotate = true;
    controls.autoRotateSpeed = 0.4;
    controls.rotateSpeed = 0.65;

    // Fewer, cleaner sandy particles
    const particleCount = 1800;
    const basePositions = new Float32Array(particleCount * 3);
    const randomDirs = new Float32Array(particleCount * 3);
    const seeds = new Float32Array(particleCount);

    // Fibonacci sphere distribution for cohesive sandy shell
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < particleCount; i++) {
      const y = 1 - (i / (particleCount - 1)) * 2;
      const radiusAtY = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = goldenAngle * i;

      const x = Math.cos(theta) * radiusAtY;
      const z = Math.sin(theta) * radiusAtY;

      // Compact base radius so expansion & scatter remain cleanly inside viewport
      const r = 1.24 + (Math.random() - 0.5) * 0.05;
      basePositions[i * 3] = x * r;
      basePositions[i * 3 + 1] = y * r;
      basePositions[i * 3 + 2] = z * r;

      // Random sandy scatter direction for click dispersion
      const rx = (Math.random() - 0.5) * 2.0;
      const ry = (Math.random() - 0.5) * 2.0;
      const rz = (Math.random() - 0.5) * 2.0;
      const rLen = Math.hypot(rx, ry, rz) || 1;
      randomDirs[i * 3] = rx / rLen;
      randomDirs[i * 3 + 1] = ry / rLen;
      randomDirs[i * 3 + 2] = rz / rLen;

      seeds[i] = Math.random();
    }

    const particleGeo = new THREE.BufferGeometry();
    particleGeo.setAttribute('position', new THREE.BufferAttribute(basePositions, 3));
    particleGeo.setAttribute('aRandomDir', new THREE.BufferAttribute(randomDirs, 3));
    particleGeo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));

    const particleMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uVoice: { value: 0 },
        uBurst: { value: 0 },
        uPixelRatio: { value: dpr },
      },
      vertexShader: /* glsl */ `
        attribute vec3 aRandomDir;
        attribute float aSeed;
        uniform float uTime;
        uniform float uVoice;
        uniform float uBurst;
        uniform float uPixelRatio;
        varying float vActivity;
        varying float vFresnel;
        varying float vHue;

        void main() {
          vec3 dir = normalize(position);

          // Tightly connected when silent (uVoice = 0); controlled, compact flow outward when speaking
          float voiceDrift = uVoice * (0.07 + 0.16 * aSeed);
          float harmonicWave = sin(dir.x * 4.5 + uTime * 2.0) * cos(dir.y * 4.5 - uTime * 1.6) * (0.008 + uVoice * 0.08);

          // Click/tap compact sandy distribution scatter that smoothly springs back
          vec3 sandScatter = (dir * 0.24 + aRandomDir * 0.36) * uBurst * (0.45 + aSeed * 0.65);

          vec3 displaced = position + dir * (voiceDrift + harmonicWave) + sandScatter;

          vActivity = clamp(uVoice * 1.15 + uBurst * 0.95, 0.0, 1.0);
          vHue = fract(aSeed * 3.1 + uTime * (0.18 + uVoice * 0.45) + dir.y * 0.35);

          vec4 mvPos = modelViewMatrix * vec4(displaced, 1.0);
          vec3 viewNormal = normalize(normalMatrix * dir);
          vec3 viewDir = normalize(-mvPos.xyz);
          vFresnel = pow(1.0 - abs(dot(viewNormal, viewDir)), 1.5);

          gl_Position = projectionMatrix * mvPos;
          gl_PointSize = (2.2 + aSeed * 1.8 + uVoice * 1.3 + uBurst * 0.9) * uPixelRatio * (4.4 / -mvPos.z);
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vActivity;
        varying float vFresnel;
        varying float vHue;

        vec3 hsl2rgb(float h) {
          vec3 rgb = clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
          return rgb;
        }

        void main() {
          float dist = length(gl_PointCoord - vec2(0.5));
          if (dist > 0.5) discard;

          float alpha = pow(1.0 - dist * 2.0, 1.85);
          vec3 pureWhite = vec3(1.0, 1.0, 1.0);
          vec3 discoRgb = mix(pureWhite, hsl2rgb(vHue), 0.78);

          // Luminous white base with shimmering RGB disco facets when speaking/scattered/twinkling
          float sparkleMix = clamp(0.26 + vActivity * 0.62 + vFresnel * 0.25, 0.0, 0.92);
          vec3 col = mix(pureWhite, discoRgb, sparkleMix);

          gl_FragColor = vec4(col, alpha * (0.58 + vFresnel * 0.42));
        }
      `,
    });

    const sandSphere = new THREE.Points(particleGeo, particleMat);
    scene.add(sandSphere);

    const resizeObserver = new ResizeObserver(() => {
      if (!renderer) return;
      const next = getSize();
      camera.aspect = next.w / Math.max(1, next.h);
      camera.updateProjectionMatrix();
      renderer.setSize(next.w, next.h, false);
    });
    resizeObserver.observe(canvas);

    let rafId = 0;
    let lastTime = performance.now();
    let elapsed = 0;
    let smoothVoice = 0;

    const animate = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      elapsed += dt;

      let voiceEnergy = 0;

      if (analyserRef.current && freqDataRef.current && audioRef.current && !audioRef.current.paused) {
        analyserRef.current.getByteFrequencyData(freqDataRef.current);
        const data = freqDataRef.current;
        let sum = 0;
        // Focus on speech/vocal range + bass warmth
        const voiceBins = Math.floor(data.length * 0.6);
        for (let i = 0; i < voiceBins; i++) {
          sum += data[i] / 255;
        }
        voiceEnergy = Math.min(1, (sum / Math.max(1, voiceBins)) * 2.2);
      } else {
        voiceEnergy = 0;
      }

      // Smoothly pull close when silent, drift smoothly outward when speaking
      const voiceDamp = 1 - Math.exp(-dt * 7.5);
      smoothVoice += (voiceEnergy - smoothVoice) * voiceDamp;

      // Smooth elastic settle after click sandy dispersion
      burstImpulseRef.current *= Math.exp(-dt * 2.8);
      if (burstImpulseRef.current < 0.001) burstImpulseRef.current = 0;

      particleMat.uniforms.uTime.value = elapsed;
      particleMat.uniforms.uVoice.value = smoothVoice;
      particleMat.uniforms.uBurst.value = burstImpulseRef.current;

      sandSphere.rotation.y += dt * (0.06 + smoothVoice * 0.22);

      controls.update();
      renderer!.render(scene, camera);
      rafId = requestAnimationFrame(animate);
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      controls.dispose();
      particleGeo.dispose();
      particleMat.dispose();
      renderer?.dispose();
    };
  }, []);

  const loadAudioFile = (file?: File) => {
    if (!file || !file.type.startsWith('audio/')) return;
    const url = URL.createObjectURL(file);
    setSelectedLang('custom');
    setLangMenuOpen(false);
    setTrackName(file.name);
    setAudioSrc(url);
  };

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div
      className="relative w-full h-[68vh] sm:h-[74vh] min-h-[400px] bg-black text-[#e9e7ee] overflow-hidden rounded-xl select-none"
      style={{ fontFamily: "'Hanken Grotesk', system-ui, sans-serif" }}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragOver(true);
      }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragOver(false);
        const file = e.dataTransfer.files?.[0];
        loadAudioFile(file);
      }}
    >
      {/* Luxury dark cosmic background image behind 3D particles */}
      <div
        aria-hidden="true"
        className="absolute inset-0 w-full h-full pointer-events-none"
        style={{
          backgroundImage: "url('/audio-dark-bg.jpg')",
          backgroundSize: 'cover',
          backgroundPosition: 'center center',
        }}
      />

      {/* Interactive 360° Canvas: Drag to orbit · Short click scatters sandy particles gently */}
      <canvas
        ref={canvasRef}
        className="absolute inset-0 w-full h-full block cursor-grab active:cursor-grabbing"
        style={{ touchAction: 'none' }}
        onPointerDown={(e) => {
          pointerDownPosRef.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerUp={(e) => {
          if (!pointerDownPosRef.current) return;
          const dx = Math.abs(e.clientX - pointerDownPosRef.current.x);
          const dy = Math.abs(e.clientY - pointerDownPosRef.current.y);
          pointerDownPosRef.current = null;
          if (dx < 6 && dy < 6) {
            burstImpulseRef.current = 1.0;
          }
        }}
      />

      {/* Compact Transparent Language Selector (Top-Right) */}
      <div className="absolute top-3 right-3 z-30">
        <button
          type="button"
          onClick={() => setLangMenuOpen((v) => !v)}
          aria-haspopup="listbox"
          aria-expanded={langMenuOpen}
          title="Select Voice Intro Language"
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border border-white/15 bg-white/[0.06] hover:bg-white/[0.12] text-stone-200 backdrop-blur-md transition-colors cursor-pointer"
        >
          <Globe className="w-3 h-3 text-[#ff8a4c]" />
          <span>
            {INTRO_TRACKS.find((t) => t.id === selectedLang)?.label || 'Custom'}
          </span>
          <ChevronDown className={`w-3 h-3 text-stone-400 transition-transform duration-150 ${langMenuOpen ? 'rotate-180' : ''}`} />
        </button>

        {langMenuOpen && (
          <div
            role="listbox"
            aria-label="Voice Intro Language"
            className="mt-1.5 w-36 rounded-xl border border-white/15 bg-black/75 backdrop-blur-xl p-1 shadow-xl space-y-0.5"
          >
            {INTRO_TRACKS.map((track) => {
              const active = selectedLang === track.id;
              return (
                <button
                  key={track.id}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => handleSelectLanguage(track)}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-[11px] transition-colors cursor-pointer ${
                    active
                      ? 'bg-white/15 text-white font-semibold'
                      : 'text-stone-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <span>{track.label}</span>
                  <span className="text-[10px] text-stone-400 flex items-center gap-1">
                    {track.nativeLabel !== track.label && <span>{track.nativeLabel}</span>}
                    {active && <Check className="w-3 h-3 text-[#ff8a4c]" />}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Bottom Sleek Playback Bar */}
      <div
        role="group"
        aria-label="Playback"
        className="absolute left-1/2 bottom-4 -translate-x-1/2 w-[min(540px,calc(100%-24px))] flex items-center gap-1.5 p-1.5 rounded-[3px] border border-white/15 bg-[#0a090e]/75 backdrop-blur-md z-30"
      >
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          aria-label="Upload audio file"
          title="Upload audio file"
          className="grid place-items-center w-10 h-10 shrink-0 rounded-[2px] border border-transparent hover:border-white/15 hover:bg-white/5 text-[#e9e7ee] cursor-pointer transition-colors"
        >
          <Upload className="w-[18px] h-[18px]" strokeWidth={1.75} />
        </button>

        <button
          type="button"
          onClick={togglePlay}
          aria-label={isPlaying ? 'Pause' : 'Play'}
          title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
          className="grid place-items-center w-10 h-10 shrink-0 rounded-[2px] border border-transparent hover:border-white/15 hover:bg-white/5 text-[#ff8a4c] cursor-pointer transition-colors"
        >
          {isPlaying ? (
            <Pause className="w-[18px] h-[18px]" strokeWidth={1.75} />
          ) : (
            <Play className="w-[18px] h-[18px]" strokeWidth={1.75} />
          )}
        </button>

        <span className="min-w-[38px] text-xs text-[#8a8794] tabular-nums text-center">
          {formatTime(currentTime)}
        </span>

        <input
          type="range"
          min={0}
          max={1000}
          value={duration > 0 ? Math.round((currentTime / duration) * 1000) : 0}
          onChange={(e) => {
            const audio = audioRef.current;
            if (!audio || !duration) return;
            const nextTime = (Number(e.target.value) / 1000) * duration;
            audio.currentTime = nextTime;
            setCurrentTime(nextTime);
          }}
          aria-label="Seek"
          className="flex-1 min-w-0 h-10 bg-transparent appearance-none cursor-pointer accent-[#ff8a4c]"
          style={{
            background: `linear-gradient(90deg, #ff8a4c ${progressPct}%, rgba(255,255,255,0.16) ${progressPct}%)`,
            height: '2px',
          }}
        />

        <span className="min-w-[38px] text-xs text-[#8a8794] tabular-nums text-center">
          {formatTime(duration)}
        </span>
      </div>

      {/* Hidden File Input & Audio Element */}
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*"
        hidden
        onChange={(e) => loadAudioFile(e.target.files?.[0])}
      />

      <audio
        ref={audioRef}
        src={audioSrc}
        preload="auto"
        crossOrigin="anonymous"
        onLoadedMetadata={(e) => setDuration((e.target as HTMLAudioElement).duration || 0)}
        onTimeUpdate={(e) => setCurrentTime((e.target as HTMLAudioElement).currentTime || 0)}
        onEnded={() => setIsPlaying(false)}
      />

      {/* Drag & Drop Overlay */}
      <div
        className={`absolute inset-3 border border-dashed border-[#ff8a4c] rounded-[3px] grid place-items-center bg-black/65 text-base font-medium transition-opacity duration-150 pointer-events-none ${
          isDragOver ? 'opacity-100' : 'opacity-0'
        }`}
      >
        Drop to visualize
      </div>
    </div>
  );
};

export default SoundSpherePlayer;
