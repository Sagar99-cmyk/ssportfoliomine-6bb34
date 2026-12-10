import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

export type VoiceOrbState = 'idle' | 'listening' | 'processing' | 'speaking' | 'interrupted';

interface VoiceOrbVisualizerProps {
  state: VoiceOrbState;
  /** Returns real analyser energy from 0 to 1. Called once per animation frame. */
  getEnergy: () => number;
  intensity?: number;
  reducedMotion?: boolean;
  isDark?: boolean;
  className?: string;
}

const STATE_TINT: Record<VoiceOrbState, number> = {
  idle: 0x9aa4b2,
  listening: 0x34d399,
  processing: 0xa78bfa,
  speaking: 0x22d3ee,
  interrupted: 0xfb7185,
};

/**
 * Voice-reactive particle sphere. This intentionally reuses the visual language
 * of the existing SoundSphere audio intro (Fibonacci sandy shell, additive
 * shimmer, orbit + click burst) without duplicating a second visualizer UI.
 */
export const VoiceOrbVisualizer: React.FC<VoiceOrbVisualizerProps> = ({
  state,
  getEnergy,
  intensity = 1,
  reducedMotion = false,
  isDark = true,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef<VoiceOrbState>(state);
  const energyRef = useRef(getEnergy);
  const intensityRef = useRef(intensity);
  const reducedMotionRef = useRef(reducedMotion);
  const burstRef = useRef(0);
  const pointerDownRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    energyRef.current = getEnergy;
  }, [getEnergy]);

  useEffect(() => {
    intensityRef.current = Math.max(0.2, Math.min(1.6, intensity));
  }, [intensity]);

  useEffect(() => {
    reducedMotionRef.current = reducedMotion;
  }, [reducedMotion]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: false,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      return;
    }

    const getSize = () => ({
      w: Math.max(1, canvas.clientWidth || 640),
      h: Math.max(1, canvas.clientHeight || 320),
    });

    const { w, h } = getSize();
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    renderer.setClearColor(0x000000, 0);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 100);
    camera.position.set(0, 0.18, w < 520 ? 9.2 : 8.4);

    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.enablePan = false;
    controls.enableZoom = false;
    controls.minDistance = 4.2;
    controls.maxDistance = 13;
    controls.autoRotate = !reducedMotion;
    controls.autoRotateSpeed = 0.42;
    controls.rotateSpeed = 0.55;

    const particleCount = 1600;
    const basePositions = new Float32Array(particleCount * 3);
    const randomDirs = new Float32Array(particleCount * 3);
    const seeds = new Float32Array(particleCount);
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));

    for (let i = 0; i < particleCount; i++) {
      const y = 1 - (i / (particleCount - 1)) * 2;
      const radiusAtY = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = goldenAngle * i;
      const x = Math.cos(theta) * radiusAtY;
      const z = Math.sin(theta) * radiusAtY;
      const r = 1.24 + (Math.random() - 0.5) * 0.05;

      basePositions[i * 3] = x * r;
      basePositions[i * 3 + 1] = y * r;
      basePositions[i * 3 + 2] = z * r;

      const rx = (Math.random() - 0.5) * 2;
      const ry = (Math.random() - 0.5) * 2;
      const rz = (Math.random() - 0.5) * 2;
      const length = Math.hypot(rx, ry, rz) || 1;
      randomDirs[i * 3] = rx / length;
      randomDirs[i * 3 + 1] = ry / length;
      randomDirs[i * 3 + 2] = rz / length;
      seeds[i] = Math.random();
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(basePositions, 3));
    geometry.setAttribute('aRandomDir', new THREE.BufferAttribute(randomDirs, 3));
    geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));

    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uVoice: { value: 0 },
        uBurst: { value: 0 },
        uPixelRatio: { value: dpr },
        uTint: { value: new THREE.Color(STATE_TINT.idle) },
        uTintMix: { value: 0.04 },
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
          float voiceDrift = uVoice * (0.06 + 0.17 * aSeed);
          float harmonicWave = sin(dir.x * 4.5 + uTime * 2.0) * cos(dir.y * 4.5 - uTime * 1.6) * (0.006 + uVoice * 0.075);
          vec3 sandScatter = (dir * 0.22 + aRandomDir * 0.34) * uBurst * (0.45 + aSeed * 0.65);

          vec3 displaced = position + dir * (voiceDrift + harmonicWave) + sandScatter;

          vActivity = clamp(uVoice * 1.15 + uBurst * 0.95, 0.0, 1.0);
          vHue = fract(aSeed * 3.1 + uTime * (0.16 + uVoice * 0.45) + dir.y * 0.35);

          vec4 mvPos = modelViewMatrix * vec4(displaced, 1.0);
          vec3 viewNormal = normalize(normalMatrix * dir);
          vec3 viewDir = normalize(-mvPos.xyz);
          vFresnel = pow(1.0 - abs(dot(viewNormal, viewDir)), 1.5);

          gl_Position = projectionMatrix * mvPos;
          gl_PointSize = (2.1 + aSeed * 1.7 + uVoice * 1.2 + uBurst * 0.85) * uPixelRatio * (4.4 / -mvPos.z);
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vActivity;
        varying float vFresnel;
        varying float vHue;
        uniform vec3 uTint;
        uniform float uTintMix;

        vec3 hsl2rgb(float h) {
          vec3 rgb = clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
          return rgb;
        }

        void main() {
          float dist = length(gl_PointCoord - vec2(0.5));
          if (dist > 0.5) discard;

          float alpha = pow(1.0 - dist * 2.0, 1.85);
          vec3 pureWhite = vec3(1.0, 1.0, 1.0);
          vec3 discoRgb = mix(pureWhite, hsl2rgb(vHue), 0.72);
          float sparkleMix = clamp(0.24 + vActivity * 0.6 + vFresnel * 0.22, 0.0, 0.92);
          vec3 col = mix(pureWhite, discoRgb, sparkleMix);
          col = mix(col, uTint, uTintMix * (0.35 + vActivity * 0.65));

          gl_FragColor = vec4(col, alpha * (0.56 + vFresnel * 0.42));
        }
      `,
    });

    const sphere = new THREE.Points(geometry, material);
    scene.add(sphere);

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
    let smoothTintMix = 0.04;
    const tint = new THREE.Color(STATE_TINT.idle);
    const targetTint = new THREE.Color(STATE_TINT.idle);

    const animate = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      elapsed += dt;

      if (document.visibilityState === 'hidden') {
        rafId = requestAnimationFrame(animate);
        return;
      }

      const currentState = stateRef.current;
      let baseline = 0.025;
      if (currentState === 'listening') baseline = 0.16;
      else if (currentState === 'speaking') baseline = 0.22;
      else if (currentState === 'processing') baseline = 0.24;
      else if (currentState === 'interrupted') baseline = 0.1;

      const processingPulse =
        currentState === 'processing' ? 0.08 + Math.abs(Math.sin(elapsed * 2.4)) * 0.1 : 0;
      let measured = 0;
      try {
        measured = Math.max(0, Math.min(1, energyRef.current() || 0));
      } catch {
        measured = 0;
      }

      const target = Math.min(
        1.15,
        Math.max(baseline + processingPulse, measured * 1.12) * intensityRef.current
      );
      const damp = 1 - Math.exp(-dt * (currentState === 'idle' ? 5.5 : 8.5));
      smoothVoice += (target - smoothVoice) * damp;

      burstRef.current *= Math.exp(-dt * 2.8);
      if (burstRef.current < 0.001) burstRef.current = 0;

      targetTint.setHex(STATE_TINT[currentState] || STATE_TINT.idle);
      tint.lerp(targetTint, 1 - Math.exp(-dt * 4.5));
      smoothTintMix +=
        ((currentState === 'idle' ? 0.035 : 0.2) - smoothTintMix) * (1 - Math.exp(-dt * 3.5));

      material.uniforms.uTime.value = elapsed;
      material.uniforms.uVoice.value = smoothVoice;
      material.uniforms.uBurst.value = burstRef.current;
      material.uniforms.uTint.value.copy(tint);
      material.uniforms.uTintMix.value = smoothTintMix;

      sphere.rotation.y += dt * (reducedMotionRef.current ? 0.02 : 0.055 + smoothVoice * 0.2);
      controls.autoRotate = !reducedMotionRef.current;
      controls.update();
      renderer!.render(scene, camera);
      rafId = requestAnimationFrame(animate);
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      controls.dispose();
      geometry.dispose();
      material.dispose();
      renderer?.dispose();
    };
  }, [isDark]);

  return (
    <canvas
      ref={canvasRef}
      className={`absolute inset-0 w-full h-full block cursor-grab active:cursor-grabbing ${className}`}
      style={{ touchAction: 'none' }}
      onPointerDown={(event) => {
        pointerDownRef.current = { x: event.clientX, y: event.clientY };
      }}
      onPointerUp={(event) => {
        if (!pointerDownRef.current) return;
        const dx = Math.abs(event.clientX - pointerDownRef.current.x);
        const dy = Math.abs(event.clientY - pointerDownRef.current.y);
        pointerDownRef.current = null;
        if (dx < 6 && dy < 6) burstRef.current = 1;
      }}
      onPointerCancel={() => {
        pointerDownRef.current = null;
      }}
    />
  );
};

export default VoiceOrbVisualizer;
