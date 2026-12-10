import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { useTheme } from '../context/ThemeContext';
import {
  AvatarExpressionKey,
  createSagarHumanoid,
  updateHumanoidPose,
} from './3d/AvatarBuilder';
import { createConfiguredGLTFLoader } from './3d/gltfLoader';

export type AvatarExpression =
  | 'happy'
  | 'confident'
  | 'thinking'
  | 'surprised'
  | 'winking'
  | 'sad';

interface Realistic3DAvatarProps {
  className?: string;
  onExpressionChange?: (expr: string) => void;
  selectedExpression?: AvatarExpression;
  showChips?: boolean;
  modelUrl?: string;
}

const EXPRESSION_MAP: Record<AvatarExpression, AvatarExpressionKey> = {
  confident: 'confident',
  happy: 'happy',
  thinking: 'thinking',
  winking: 'winking',
  surprised: 'thinking',
  sad: 'confident',
};

export const Realistic3DAvatar: React.FC<Realistic3DAvatarProps> = ({
  className = '',
  onExpressionChange,
  selectedExpression,
  showChips = true,
  modelUrl = '/models/sagar-executive-avatar.glb',
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const [currentExpression, setCurrentExpression] = useState<AvatarExpression>(
    selectedExpression || 'confident'
  );
  const [avatarReady, setAvatarReady] = useState(false);
  const { theme } = useTheme();
  const isLight = theme === 'light';

  const expressionRef = useRef<AvatarExpression>(currentExpression);
  expressionRef.current = currentExpression;

  const nodProgressRef = useRef<number>(0);
  const updateLightingThemeRef = useRef<((lightMode: boolean) => void) | null>(null);

  useEffect(() => {
    if (selectedExpression) {
      setCurrentExpression(selectedExpression);
      expressionRef.current = selectedExpression;
    }
  }, [selectedExpression]);

  useEffect(() => {
    updateLightingThemeRef.current?.(isLight);
  }, [isLight]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let width = container.clientWidth || 280;
    let height = container.clientHeight || 280;

    const scene = new THREE.Scene();

    // 85mm studio portrait framing centered cleanly on Sagar's head, glasses, collar & crimson tie
    const camera = new THREE.PerspectiveCamera(34, width / height, 0.08, 25);
    camera.position.set(0, 1.54, 0.94);
    camera.lookAt(0, 1.50, 0);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: true,
        powerPreference: 'high-performance',
      });
    } catch {
      return;
    }

    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = isLight ? 1.18 : 1.08;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const hemiLight = new THREE.HemisphereLight(0xf8fafc, 0x334155, isLight ? 1.05 : 0.78);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(isLight ? 0xfffbf5 : 0xfff3ea, isLight ? 2.1 : 1.9);
    keyLight.position.set(1.6, 2.4, 2.2);
    keyLight.castShadow = true;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(isLight ? 0xf1f5f9 : 0xbae6fd, isLight ? 0.95 : 1.1);
    fillLight.position.set(-2.0, 1.4, 1.8);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(isLight ? 0xf43f5e : 0xe11d48, isLight ? 1.3 : 2.2);
    rimLight.position.set(-1.3, 2.2, -1.8);
    scene.add(rimLight);

    updateLightingThemeRef.current = (light: boolean) => {
      renderer.toneMappingExposure = light ? 1.18 : 1.08;
      hemiLight.intensity = light ? 1.05 : 0.78;
      keyLight.intensity = light ? 2.1 : 1.9;
      fillLight.intensity = light ? 0.95 : 1.1;
      rimLight.color.setHex(light ? 0xf43f5e : 0xe11d48);
      rimLight.intensity = light ? 1.3 : 2.2;
    };

    const loader = createConfiguredGLTFLoader();
    const avatarRig = createSagarHumanoid(loader, {
      castShadow: true,
      modelUrl,
      onLoaded: () => {
        avatarRig.setContactShadowVisible(false);
        setAvatarReady(true);
      },
    });
    scene.add(avatarRig.root);

    let targetMouseX = 0;
    let targetMouseY = 0;
    let smoothMouseX = 0;
    let smoothMouseY = 0;

    const onPointerMove = (e: PointerEvent) => {
      targetMouseX = THREE.MathUtils.clamp((e.clientX / window.innerWidth) * 2 - 1, -1, 1);
      targetMouseY = THREE.MathUtils.clamp(-(e.clientY / window.innerHeight) * 2 + 1, -1, 1);
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    const resizeObserver = new ResizeObserver(() => {
      if (!container) return;
      const w = container.clientWidth || 280;
      const h = container.clientHeight || 280;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    const clock = new THREE.Clock();
    let animId = 0;

    const animate = () => {
      animId = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.getElapsedTime();

      smoothMouseX = THREE.MathUtils.lerp(smoothMouseX, targetMouseX, 0.08);
      smoothMouseY = THREE.MathUtils.lerp(smoothMouseY, targetMouseY, 0.08);

      let nodPitch = 0;
      if (nodProgressRef.current > 0) {
        nodProgressRef.current = Math.max(0, nodProgressRef.current - dt * 1.4);
        const p = 1 - nodProgressRef.current;
        nodPitch = Math.sin(p * Math.PI * 3.0) * Math.exp(-p * 2.2) * 0.24;
      }

      const expr = expressionRef.current;
      const yawOffset = expr === 'thinking' ? 0.14 : 0;
      const pitchOffset = expr === 'sad' ? -0.10 : expr === 'thinking' ? 0.06 : 0;

      updateHumanoidPose(avatarRig, {
        elapsed,
        dt,
        speedNorm: 0,
        isRunning: false,
        expression: EXPRESSION_MAP[expr],
        headYawTarget: smoothMouseX * 0.28 + yawOffset,
        headPitchTarget: smoothMouseY * 0.16 + pitchOffset - nodPitch,
      });

      renderer.render(scene, camera);
    };

    animate();

    return () => {
      cancelAnimationFrame(animId);
      resizeObserver.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      avatarRig.dispose();
      renderer.dispose();
      if (renderer.domElement && container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [modelUrl]);

  const switchExpression = (expr: AvatarExpression) => {
    setCurrentExpression(expr);
    expressionRef.current = expr;
    onExpressionChange?.(expr);
  };

  const expressions: { key: AvatarExpression; label: string; icon: string }[] = [
    { key: 'confident', label: 'Confident', icon: '😎' },
    { key: 'happy', label: 'Smile', icon: '😊' },
    { key: 'thinking', label: 'Thinking', icon: '🤔' },
    { key: 'winking', label: 'Wink', icon: '😉' },
  ];

  return (
    <div className={`relative flex flex-col items-center select-none bg-transparent ${className}`}>
      <div
        onClick={() => {
          nodProgressRef.current = 1.0;
        }}
        title="Interactive 3D Avatar · Move pointer to track · Click to nod"
        className={`relative w-56 h-56 sm:w-64 sm:h-64 md:w-72 md:h-72 lg:w-80 lg:h-80 rounded-full border-2 ${
          isLight
            ? 'border-rose-400 ring-4 ring-rose-400/20 shadow-[0_0_28px_rgba(244,63,94,0.25)]'
            : 'border-rose-500/60 ring-4 ring-rose-500/20 shadow-[0_0_35px_rgba(225,29,72,0.38)]'
        } flex items-center justify-center overflow-hidden bg-transparent cursor-pointer group select-none transition-transform duration-300 hover:scale-[1.02]`}
      >
        {!avatarReady && (
          <img
            src="/profile-transparent-open.png"
            alt="Sagar Singh"
            className="absolute inset-0 w-full h-full object-cover pointer-events-none opacity-85"
          />
        )}
        <div
          ref={mountRef}
          className="w-full h-full bg-transparent flex items-center justify-center pointer-events-auto relative z-10"
        />

        <span className="absolute bottom-3 right-8 z-20 flex h-3.5 w-3.5 pointer-events-none">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
          <span className="relative inline-flex rounded-full h-3.5 w-3.5 bg-emerald-500 border-2 border-white dark:border-[#09090b] shadow-sm"></span>
        </span>
      </div>

      {showChips && (
        <div className="flex flex-wrap items-center justify-center gap-1.5 pt-2.5">
          {expressions.map((e) => (
            <button
              key={e.key}
              onClick={() => switchExpression(e.key)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition-all flex items-center gap-1 cursor-pointer border ${
                currentExpression === e.key
                  ? 'bg-rose-500 text-white border-rose-600 shadow-sm shadow-rose-500/30 scale-105'
                  : isLight
                    ? 'bg-stone-100 text-stone-700 border-stone-200 hover:border-rose-400'
                    : 'bg-stone-900/60 text-stone-300 border-white/10 hover:border-rose-400'
              }`}
            >
              <span>{e.icon}</span>
              <span>{e.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
