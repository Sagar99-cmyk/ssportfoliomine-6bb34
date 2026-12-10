import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

// Fast 3D Simplex Noise for subtle organic star-core surface shimmer
class SimplexNoise {
  private grad3: number[][];
  private p: number[];
  private perm: number[];

  constructor() {
    this.grad3 = [
      [1, 1, 0], [-1, 1, 0], [1, -1, 0], [-1, -1, 0],
      [1, 0, 1], [-1, 0, 1], [1, 0, -1], [-1, 0, -1],
      [0, 1, 1], [0, -1, 1], [0, 1, -1], [0, -1, -1],
    ];
    this.p = [];
    for (let i = 0; i < 256; i++) this.p[i] = Math.floor(Math.random() * 256);
    this.perm = [];
    for (let i = 0; i < 512; i++) this.perm[i] = this.p[i & 255];
  }

  private dot(g: number[], x: number, y: number, z: number): number {
    return g[0] * x + g[1] * y + g[2] * z;
  }

  public noise3D(xin: number, yin: number, zin: number): number {
    let n0: number, n1: number, n2: number, n3: number;
    const F3 = 1.0 / 3.0;
    const s = (xin + yin + zin) * F3;
    const i = Math.floor(xin + s);
    const j = Math.floor(yin + s);
    const k = Math.floor(zin + s);
    const G3 = 1.0 / 6.0;
    const t = (i + j + k) * G3;
    const X0 = i - t;
    const Y0 = j - t;
    const Z0 = k - t;
    const x0 = xin - X0;
    const y0 = yin - Y0;
    const z0 = zin - Z0;

    let i1: number, j1: number, k1: number;
    let i2: number, j2: number, k2: number;

    if (x0 >= y0) {
      if (y0 >= z0) {
        i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 1; k2 = 0;
      } else if (x0 >= z0) {
        i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 0; k2 = 1;
      } else {
        i1 = 0; j1 = 0; k1 = 1; i2 = 1; j2 = 0; k2 = 1;
      }
    } else {
      if (y0 < z0) {
        i1 = 0; j1 = 0; k1 = 1; i2 = 0; j2 = 1; k2 = 1;
      } else if (x0 < z0) {
        i1 = 0; j1 = 1; k1 = 0; i2 = 0; j2 = 1; k2 = 1;
      } else {
        i1 = 0; j1 = 1; k1 = 0; i2 = 1; j2 = 1; k2 = 0;
      }
    }

    const x1 = x0 - i1 + G3;
    const y1 = y0 - j1 + G3;
    const z1 = z0 - k1 + G3;
    const x2 = x0 - i2 + 2.0 * G3;
    const y2 = y0 - j2 + 2.0 * G3;
    const z2 = z0 - k2 + 2.0 * G3;
    const x3 = x0 - 1.0 + 3.0 * G3;
    const y3 = y0 - 1.0 + 3.0 * G3;
    const z3 = z0 - 1.0 + 3.0 * G3;

    const ii = i & 255;
    const jj = j & 255;
    const kk = k & 255;
    const gi0 = this.perm[ii + this.perm[jj + this.perm[kk]]] % 12;
    const gi1 = this.perm[ii + i1 + this.perm[jj + j1 + this.perm[kk + k1]]] % 12;
    const gi2 = this.perm[ii + i2 + this.perm[jj + j2 + this.perm[kk + k2]]] % 12;
    const gi3 = this.perm[ii + 1 + this.perm[jj + 1 + this.perm[kk + 1]]] % 12;

    let t0 = 0.6 - x0 * x0 - y0 * y0 - z0 * z0;
    if (t0 < 0) n0 = 0.0;
    else {
      t0 *= t0;
      n0 = t0 * t0 * this.dot(this.grad3[gi0], x0, y0, z0);
    }

    let t1 = 0.6 - x1 * x1 - y1 * y1 - z1 * z1;
    if (t1 < 0) n1 = 0.0;
    else {
      t1 *= t1;
      n1 = t1 * t1 * this.dot(this.grad3[gi1], x1, y1, z1);
    }

    let t2 = 0.6 - x2 * x2 - y2 * y2 - z2 * z2;
    if (t2 < 0) n2 = 0.0;
    else {
      t2 *= t2;
      n2 = t2 * t2 * this.dot(this.grad3[gi2], x2, y2, z2);
    }

    let t3 = 0.6 - x3 * x3 - y3 * y3 - z3 * z3;
    if (t3 < 0) n3 = 0.0;
    else {
      t3 *= t3;
      n3 = t3 * t3 * this.dot(this.grad3[gi3], x3, y3, z3);
    }

    return 32.0 * (n0 + n1 + n2 + n3);
  }
}

function createStarSpriteTexture(core = '#ffffff', glow = '#ffe699'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0.0, core);
  grad.addColorStop(0.18, '#ffffff');
  grad.addColorStop(0.42, glow);
  grad.addColorStop(1.0, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createDeepUniverseDomeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  const base = ctx.createLinearGradient(0, 0, 1024, 512);
  base.addColorStop(0.0, '#04050b');
  base.addColorStop(0.5, '#090916');
  base.addColorStop(1.0, '#04050a');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 1024, 512);

  // Subtle cosmic Milky Way nebula dust bands across the dome
  const nebulae = [
    { x: 220, y: 240, r: 220, c: 'rgba(139, 92, 246, 0.14)' },
    { x: 512, y: 260, r: 260, c: 'rgba(225, 29, 72, 0.13)' },
    { x: 780, y: 210, r: 230, c: 'rgba(56, 189, 248, 0.12)' },
    { x: 420, y: 180, r: 170, c: 'rgba(245, 158, 11, 0.09)' },
  ];
  nebulae.forEach((n) => {
    const g = ctx.createRadialGradient(n.x, n.y, 10, n.x, n.y, n.r);
    g.addColorStop(0, n.c);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 1024, 512);
  });

  for (let i = 0; i < 900; i++) {
    const x = Math.random() * 1024;
    const y = Math.random() * 512;
    const r = Math.random() * 1.15;
    ctx.fillStyle = i % 7 === 0 ? 'rgba(186,230,253,0.85)' : i % 11 === 0 ? 'rgba(254,240,138,0.85)' : 'rgba(255,255,255,0.7)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createSolarNucleusTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(256, 256, 20, 256, 256, 256);
  grad.addColorStop(0.0, '#fffbeb');
  grad.addColorStop(0.35, '#fbbf24');
  grad.addColorStop(0.7, '#e11d48');
  grad.addColorStop(1.0, '#4c0519');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 42; i++) {
    ctx.beginPath();
    ctx.arc(Math.random() * 512, Math.random() * 512, Math.random() * 65 + 15, 0, Math.PI * 2);
    ctx.fillStyle = i % 2 === 0 ? 'rgba(254,240,138,0.18)' : 'rgba(190,18,60,0.20)';
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Hybrid 3D Universe Welcome Background:
 * - Surrounding 360° Deep-Space SkyDome (zero clipped screen edges)
 * - 24,000+ star Milky Way Spiral Galaxy (golden core -> rose -> violet -> cyan arms)
 * - Sculpted pulsing Galactic Nucleus Core + glowing corona sprite halo
 * - Surrounding 1,600 deep stars + gently orbiting/drifting cosmic stardust
 * - Interactive Drag-to-Orbit (`OrbitControls`) + smooth pointer parallax
 */
export const Welcome3DRedWave: React.FC<{ isEntering?: boolean }> = ({ isEntering = false }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const isEnteringRef = useRef(isEntering);
  isEnteringRef.current = isEntering;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let width = container.clientWidth || window.innerWidth;
    let height = container.clientHeight || window.innerHeight;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
      });
    } catch (error) {
      // Some browsers/environments have no WebGL context. Skip the 3D scene
      // instead of throwing and crashing the whole page.
      console.warn('[Welcome3D] WebGL is unavailable; using static fallback.', error);
      return;
    }

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x05060c);
    scene.fog = new THREE.FogExp2(0x05060c, 0.0022);

    const camera = new THREE.PerspectiveCamera(62, width / height, 0.1, 1000);
    const baseCamDist = width < 768 ? 56 : 46;
    // Start far back for a short 3D cinematic fly-through intro sequence
    camera.position.set(-22, 36, baseCamDist + 46);

    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    container.appendChild(renderer.domElement);

    // Interactive 360° Drag-to-Orbit Controls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.enablePan = false;
    controls.enableZoom = false;
    controls.autoRotate = true;
    controls.autoRotateSpeed = 0.36;
    controls.target.set(0, -1.5, 0);
    controls.update();

    // Lighting for central crystalline centerpiece
    scene.add(new THREE.AmbientLight(0xdbeafe, 0.7));
    const corePointLight = new THREE.PointLight(0x38bdf8, 3.2, 95, 1.4);
    corePointLight.position.set(0, 0, 0);
    scene.add(corePointLight);

    const rimLight = new THREE.DirectionalLight(0xf43f5e, 1.4);
    rimLight.position.set(18, 28, -20);
    scene.add(rimLight);

    // 1. Expansive 360° Deep Universe Dome (Camera sits cleanly INSIDE!)
    const domeTex = createDeepUniverseDomeTexture();
    const domeGeo = new THREE.SphereGeometry(380, 48, 32);
    const domeMat = new THREE.MeshBasicMaterial({
      side: THREE.BackSide,
      map: domeTex,
      transparent: false,
    });
    const universeDome = new THREE.Mesh(domeGeo, domeMat);
    scene.add(universeDome);

    // 2. Hybrid Milky Way 4-Arm Spiral Galaxy (24,000 luminous particles: Pearl White -> Rose -> Violet -> Ice Cyan)
    const galaxyGroup = new THREE.Group();
    galaxyGroup.position.set(0, -1.5, 0);
    galaxyGroup.rotation.x = 0.32;
    galaxyGroup.rotation.z = -0.14;
    scene.add(galaxyGroup);

    const starSpriteTex = createStarSpriteTexture('#ffffff', 'rgba(186, 230, 253, 0.75)');
    const coronaSpriteTex = createStarSpriteTexture('rgba(224, 242, 254, 0.78)', 'rgba(244, 63, 94, 0.36)');

    const particleCount = 24000;
    const galGeo = new THREE.BufferGeometry();
    const galPos = new Float32Array(particleCount * 3);
    const galCol = new Float32Array(particleCount * 3);

    const arms = 4;
    const maxRadius = 38.0;
    const coreRadius = 4.6;

    const colorCore = new THREE.Color(0xf8fafc);
    const colorAmber = new THREE.Color(0x38bdf8);
    const colorRose = new THREE.Color(0xf43f5e);
    const colorViolet = new THREE.Color(0xa855f7);
    const colorCyan = new THREE.Color(0x38bdf8);

    for (let i = 0; i < particleCount; i++) {
      const i3 = i * 3;
      const radiusRatio = Math.pow(Math.random(), 1.65);
      const radius = 2.4 + radiusRatio * maxRadius;

      const armIdx = i % arms;
      const spinAngle = (armIdx / arms) * Math.PI * 2;
      const curveAngle = radius * 0.38;

      const spreadFactor = radius * 0.17 + 0.35;
      const randX = Math.pow(Math.random(), 2.4) * (Math.random() < 0.5 ? 1 : -1) * spreadFactor;
      const randZ = Math.pow(Math.random(), 2.4) * (Math.random() < 0.5 ? 1 : -1) * spreadFactor;
      const diskThick = Math.max(0.25, (1 - radius / maxRadius) * 3.0);
      const randY = (Math.random() - 0.5) * diskThick;

      galPos[i3] = Math.cos(spinAngle + curveAngle) * radius + randX;
      galPos[i3 + 1] = randY;
      galPos[i3 + 2] = Math.sin(spinAngle + curveAngle) * radius + randZ;

      const c = new THREE.Color();
      if (radius < coreRadius + 2.0) {
        c.lerpColors(colorCore, colorAmber, Math.min(1, (radius - 2.4) / coreRadius));
      } else {
        const t = Math.min(1, (radius - coreRadius) / (maxRadius - coreRadius));
        if (t < 0.34) c.lerpColors(colorAmber, colorRose, t / 0.34);
        else if (t < 0.68) c.lerpColors(colorRose, colorViolet, (t - 0.34) / 0.34);
        else c.lerpColors(colorViolet, colorCyan, (t - 0.68) / 0.32);
      }
      if (Math.random() < 0.08) c.offsetHSL(0, 0, 0.2);

      galCol[i3] = c.r;
      galCol[i3 + 1] = c.g;
      galCol[i3 + 2] = c.b;
    }

    galGeo.setAttribute('position', new THREE.BufferAttribute(galPos, 3));
    galGeo.setAttribute('color', new THREE.BufferAttribute(galCol, 3));

    const galMat = new THREE.PointsMaterial({
      size: 0.36,
      map: starSpriteTex,
      sizeAttenuation: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexColors: true,
      transparent: true,
      opacity: 0.90,
    });
    const galaxyPoints = new THREE.Points(galGeo, galMat);
    galaxyGroup.add(galaxyPoints);

    // 3. Pure Open Cosmic Center (No central object — pure spiral stars & slow-motion snow)
    const coronaSpriteMat = new THREE.SpriteMaterial({
      map: coronaSpriteTex,
      transparent: true,
      opacity: 0.16,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const coronaSprite = new THREE.Sprite(coronaSpriteMat);
    coronaSprite.scale.set(14.0, 14.0, 1);
    galaxyGroup.add(coronaSprite);

    // 4. Deep Surrounding 360° Cosmos Starfield & Slow Drifting Warp Stars
    const deepCount = 1800;
    const deepGeo = new THREE.BufferGeometry();
    const deepPos = new Float32Array(deepCount * 3);
    const deepCol = new Float32Array(deepCount * 3);
    for (let i = 0; i < deepCount; i++) {
      const r = 48 + Math.random() * 240;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      deepPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      deepPos[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      deepPos[i * 3 + 2] = r * Math.cos(phi);

      const tint = i % 5 === 0 ? colorCyan : i % 7 === 0 ? colorCore : i % 11 === 0 ? colorRose : new THREE.Color(0xffffff);
      deepCol[i * 3] = tint.r;
      deepCol[i * 3 + 1] = tint.g;
      deepCol[i * 3 + 2] = tint.b;
    }
    deepGeo.setAttribute('position', new THREE.BufferAttribute(deepPos, 3));
    deepGeo.setAttribute('color', new THREE.BufferAttribute(deepCol, 3));
    const deepMat = new THREE.PointsMaterial({
      size: 0.75,
      map: starSpriteTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const deepStars = new THREE.Points(deepGeo, deepMat);
    scene.add(deepStars);

    // Gentle Warp Stardust streaming inward slowly through the universe
    const warpCount = 120;
    const warpGeo = new THREE.BufferGeometry();
    const warpPos = new Float32Array(warpCount * 3);
    const warpStart = new Float32Array(warpCount * 3);
    const warpSpeeds = new Float32Array(warpCount);

    for (let i = 0; i < warpCount; i++) {
      const r = 45 + Math.random() * 55;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const px = r * Math.sin(phi) * Math.cos(theta);
      const py = r * Math.sin(phi) * Math.sin(theta);
      const pz = r * Math.cos(phi);
      warpPos[i * 3] = px;
      warpPos[i * 3 + 1] = py;
      warpPos[i * 3 + 2] = pz;
      warpStart[i * 3] = px;
      warpStart[i * 3 + 1] = py;
      warpStart[i * 3 + 2] = pz;
      warpSpeeds[i] = 160 + Math.random() * 180;
    }
    warpGeo.setAttribute('position', new THREE.BufferAttribute(warpPos, 3));
    const warpMat = new THREE.PointsMaterial({
      size: 0.85,
      map: starSpriteTex,
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const warpStars = new THREE.Points(warpGeo, warpMat);
    galaxyGroup.add(warpStars);

    const noise = new SimplexNoise();
    const tmpVec = new THREE.Vector3();
    const clock = new THREE.Clock();
    let animId = 0;
    let warpBoost = 1.0;

    const animate = () => {
      animId = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.getElapsedTime();

      if (isEnteringRef.current) {
        // 6.5s Slow-Motion Snow & Silky Cinematic Camera Glide
        controls.enabled = false;
        warpBoost = THREE.MathUtils.lerp(warpBoost, 2.35, Math.min(1, dt * 0.45));
        camera.position.z = THREE.MathUtils.lerp(camera.position.z, 12.0, Math.min(1, dt * 0.35));
        camera.position.y = THREE.MathUtils.lerp(camera.position.y, 4.0, Math.min(1, dt * 0.32));
        camera.fov = THREE.MathUtils.lerp(camera.fov, 58, Math.min(1, dt * 0.4));
        camera.updateProjectionMatrix();
        camera.lookAt(0, -1.5, 0);
        warpMat.size = THREE.MathUtils.lerp(warpMat.size, 1.35, Math.min(1, dt * 0.45));
      } else if (elapsed < 3.0) {
        // Short 3D Cinematic Intro Fly-Through (glides from deep cosmos to crystal centerpiece)
        controls.enabled = false;
        const p = Math.min(1, elapsed / 3.0);
        const ease = 1 - Math.pow(1 - p, 3);
        camera.position.x = THREE.MathUtils.lerp(-22, 0, ease);
        camera.position.y = THREE.MathUtils.lerp(36, 19, ease);
        camera.position.z = THREE.MathUtils.lerp(baseCamDist + 46, baseCamDist, ease);
        camera.fov = THREE.MathUtils.lerp(62, 48, ease);
        camera.updateProjectionMatrix();
        camera.lookAt(0, -1.5, 0);
        warpBoost = THREE.MathUtils.lerp(2.8, 1.0, ease);
      } else {
        if (!controls.enabled) {
          controls.enabled = true;
        }
        controls.update();
      }

      // Smooth Galactic Spiral Spin & Deep Universe Drift
      galaxyGroup.rotation.y += dt * 0.045 * warpBoost;
      deepStars.rotation.y -= dt * 0.01 * warpBoost;
      universeDome.rotation.y = elapsed * 0.008;

      const coronaPulse = 13.5 + Math.sin(elapsed * 1.4) * 0.8;
      coronaSprite.scale.set(coronaPulse, coronaPulse, 1);

      // Slow Cosmic Warp Stardust (accelerates smoothly during Enter Portfolio dive)
      const wAttr = warpGeo.attributes.position as THREE.BufferAttribute;
      const wArr = wAttr.array as Float32Array;
      for (let i = 0; i < warpCount; i++) {
        const i3 = i * 3;
        const spd = warpSpeeds[i] / warpBoost;
        wArr[i3] += -wArr[i3] / spd;
        wArr[i3 + 1] += -wArr[i3 + 1] / spd;
        wArr[i3 + 2] += -wArr[i3 + 2] / spd;
        if (Math.hypot(wArr[i3], wArr[i3 + 1], wArr[i3 + 2]) < 3.2) {
          wArr[i3] = warpStart[i3];
          wArr[i3 + 1] = warpStart[i3 + 1];
          wArr[i3 + 2] = warpStart[i3 + 2];
        }
      }
      wAttr.needsUpdate = true;

      renderer.render(scene, camera);
    };

    animate();

    const handleResize = () => {
      if (!container) return;
      width = container.clientWidth || window.innerWidth;
      height = container.clientHeight || window.innerHeight;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', handleResize);
      controls.dispose();
      renderer.dispose();
      domeGeo.dispose();
      domeMat.dispose();
      domeTex.dispose();
      galGeo.dispose();
      galMat.dispose();
      coronaSpriteMat.dispose();
      starSpriteTex.dispose();
      coronaSpriteTex.dispose();
      deepGeo.dispose();
      deepMat.dispose();
      warpGeo.dispose();
      warpMat.dispose();
      if (container && renderer.domElement && container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div className="absolute inset-0 w-full h-full pointer-events-auto overflow-hidden select-none">
      <div ref={containerRef} className="w-full h-full cursor-grab active:cursor-grabbing" />
    </div>
  );
};
