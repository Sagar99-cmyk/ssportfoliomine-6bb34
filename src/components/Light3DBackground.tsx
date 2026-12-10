import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';

/**
 * Light-Mode 3D Three.js Background:
 * Spaced, colorless translucent wireframe triangular & geometric crystals
 * that drift in calm slow motion at rest and accelerate smoothly on scroll.
 */
export const Light3DBackground: React.FC = () => {
  const mountRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      50,
      window.innerWidth / Math.max(window.innerHeight, 1),
      0.1,
      1000
    );
    camera.position.set(0, 0, 34);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: true,
        powerPreference: 'high-performance',
      });
    } catch (error) {
      // No WebGL context available: keep the static page background instead of
      // letting the renderer error crash the app.
      console.warn('[Light3D] WebGL is unavailable; using static fallback.', error);
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setClearColor(0x000000, 0);
    container.appendChild(renderer.domElement);

    // Spaced, colorless translucent triangular & geometric wireframe objects
    const geometries = [
      new THREE.TetrahedronGeometry(2.6, 0),
      new THREE.OctahedronGeometry(2.4, 0),
      new THREE.IcosahedronGeometry(2.8, 0),
    ];

    const material = new THREE.MeshBasicMaterial({
      color: 0x64748b, // neutral monochrome slate
      wireframe: true,
      transparent: true,
      opacity: 0.11,
    });

    interface CrystalItem {
      mesh: THREE.Mesh;
      baseX: number;
      baseY: number;
      rotSpeedX: number;
      rotSpeedY: number;
      phase: number;
    }

    const crystals: CrystalItem[] = [];
    // Wide, well-separated 4x3 grid with slight organic offset so objects never crowd
    const cols = 4;
    const rows = 3;
    const spacingX = 16;
    const spacingY = 12;

    let idx = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const geo = geometries[idx % geometries.length];
        const mesh = new THREE.Mesh(geo, material);

        const offsetX = (c - (cols - 1) / 2) * spacingX + ((r % 2 === 0 ? -1.8 : 1.8));
        const offsetY = (r - (rows - 1) / 2) * spacingY + ((c % 2 === 0 ? 1.4 : -1.4));
        const z = -6 - (idx % 3) * 5;

        mesh.position.set(offsetX, offsetY, z);
        mesh.rotation.set(idx * 0.7, idx * 1.1, 0);
        scene.add(mesh);

        crystals.push({
          mesh,
          baseX: offsetX,
          baseY: offsetY,
          rotSpeedX: 0.0014 + (idx % 3) * 0.0005,
          rotSpeedY: 0.0018 + (idx % 2) * 0.0006,
          phase: idx * 1.3,
        });
        idx++;
      }
    }

    // Track scroll velocity for responsive scroll-driven motion
    let lastScrollY = window.scrollY || 0;
    let scrollVelocity = 0;
    let scrollOffset = 0;

    const onScroll = () => {
      const currentY = window.scrollY || 0;
      const delta = currentY - lastScrollY;
      lastScrollY = currentY;
      // Boost velocity on scroll up or down, clamped for smoothness
      scrollVelocity = Math.max(-2.5, Math.min(2.5, scrollVelocity + delta * 0.018));
    };
    window.addEventListener('scroll', onScroll, { passive: true });

    const onResize = () => {
      camera.aspect = window.innerWidth / Math.max(window.innerHeight, 1);
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    };
    window.addEventListener('resize', onResize);

    let frameId = 0;
    let t = 0;

    const animate = () => {
      if (!prefersReducedMotion) {
        // Calm slow motion at rest + faster motion when scrolling
        const speedMultiplier = 1 + Math.abs(scrollVelocity) * 4.5;
        t += 0.008 * speedMultiplier;
        scrollOffset += scrollVelocity * 0.35;
        // Smoothly decay scroll velocity back to calm slow motion
        scrollVelocity *= 0.92;
      }

      for (const item of crystals) {
        const boost = 1 + Math.abs(scrollVelocity) * 6;
        item.mesh.rotation.x += item.rotSpeedX * boost;
        item.mesh.rotation.y += item.rotSpeedY * boost;

        // Gentle vertical drift + scroll up/down parallax wrap
        const floatY = Math.sin(t + item.phase) * 0.9;
        let y = item.baseY + floatY - scrollOffset * 0.65;
        // Wrap seamlessly within vertical bounds
        const bound = 20;
        y = ((((y + bound) % (bound * 2)) + bound * 2) % (bound * 2)) - bound;
        item.mesh.position.y = y;
      }

      renderer.render(scene, camera);
      if (!prefersReducedMotion) {
        frameId = requestAnimationFrame(animate);
      }
    };

    animate();

    return () => {
      cancelAnimationFrame(frameId);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      geometries.forEach((g) => g.dispose());
      material.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none z-0 overflow-hidden bg-white"
    >
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />
    </div>
  );
};
