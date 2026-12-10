import { MutableRefObject, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

export type OrbVisualState =
  | "idle"
  | "listening"
  | "thinking"
  | "speaking"
  | "error";

export type OrbQualityLevel = "low" | "medium" | "high";
export type OrbPaletteMode = "sapphire" | "champagne";

interface GoldenSandCircle3DProps {
  isCallActive: boolean;
  isConnecting: boolean;
  isMuted: boolean;
  speakerState: "connecting" | "listening" | "speaking";
  orbState?: OrbVisualState;
  quality?: OrbQualityLevel;
  paletteMode?: OrbPaletteMode;
  inputLevelRef: MutableRefObject<number>;
  outputLevelRef: MutableRefObject<number>;
  scatterTrigger: number;
  className?: string;
}

const QUALITY_COUNTS: Record<
  OrbQualityLevel,
  { primary: number; trail: number }
> = {
  low: { primary: 950, trail: 350 }, // 1,300 total
  medium: { primary: 1650, trail: 600 }, // 2,250 total
  high: { primary: 2150, trail: 850 }, // 3,000 total
};

/* -------------------------------------------------------------------------- */
/*  1. Sand Particle Vertex & Fragment Shaders (Preserved Physics + Depth)    */
/* -------------------------------------------------------------------------- */
const SAND_VERTEX_SHADER = `
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uAudioOut;
  uniform float uAudioIn;
  uniform float uCallActive;
  uniform float uListen;
  uniform float uThink;
  uniform float uError;
  uniform float uScatter;
  uniform vec3 uMouse;
  uniform float uMouseActive;

  attribute float aAngle;
  attribute float aRadius;
  attribute float aSpeed;
  attribute float aSize;
  attribute float aTrailLag;
  attribute float aDepthLayer;
  attribute float aPalette;
  attribute vec2 aTilt;
  attribute vec3 aSeed;

  varying float vAlpha;
  varying float vPalette;
  varying float vCoreProximity;
  varying float vTrail;
  varying float vDepth;
  varying float vError;

  // Lightweight trigonometric 3D curl-like perturbation for GPU efficiency
  vec3 organicDrift(float angle, float t, vec3 seed) {
    float f1 = sin(angle * 3.0 + t * 1.15 + seed.x * 6.2831);
    float f2 = cos(angle * 5.0 - t * 0.85 + seed.y * 6.2831);
    float f3 = sin(angle * 2.0 + t * 1.65 + seed.z * 6.2831);
    return vec3(f1 * 0.055, f2 * 0.055, f3 * 0.095);
  }

  void main() {
    float effectiveTime = uTime - aTrailLag;

    // Speed scales smoothly for call, thinking spiral, speaking, and listening
    float speedBoost = 1.0
      + uCallActive * 0.32
      + uThink * 1.45
      + uAudioOut * 0.92
      + uAudioIn * 0.42;
    float theta = aAngle + effectiveTime * aSpeed * speedBoost;

    // Orbiting cluster attractors create naturally gathering & separating sand filaments
    float c1 = sin(theta * 2.0 - effectiveTime * 0.55);
    float c2 = cos(theta * 3.0 + effectiveTime * 0.42);
    float c3 = sin(theta * 5.0 - effectiveTime * 0.78 + aSeed.x * 3.14159);
    float clusterWave = c1 * 0.48 + c2 * 0.34 + c3 * 0.18;

    // Thinking mode spirals particles tighter into coherent rotating filaments
    float clusterCompression = 0.11 + uThink * 0.075;
    theta += clusterWave * clusterCompression * (0.65 + 0.35 * aSeed.y);
    theta += uThink * sin(aRadius * 3.2 - effectiveTime * 2.6) * 0.18;

    // Audio waves, inward listening gather, thinking swirl, and outward error/scatter pulse
    float audioWave = uAudioOut * 0.25 * (0.5 + 0.5 * sin(theta * 4.0 - uTime * 5.2))
                    + uAudioIn * 0.12 * sin(theta * 3.0 + uTime * 4.0);
    float listenGather = -uListen * (0.11 + 0.07 * aSeed.y);
    float thinkSpiralShift = -uThink * 0.06 * cos(theta * 2.0 - effectiveTime * 2.4);
    float scatterWave = (uScatter + uError * 0.75)
                      * (0.35 + 0.85 * aSeed.z)
                      * (0.6 + 0.4 * sin(aSeed.x * 12.0 + uTime * 3.0));
    float periodicBreath = sin(effectiveTime * 0.65 + aSeed.x * 6.2831) * 0.045;

    float r = aRadius
            + clusterWave * 0.085
            + periodicBreath
            + audioWave
            + listenGather
            + thinkSpiralShift
            + scatterWave;

    // Keep central viewing window balanced and unobstructed
    float minCore = mix(1.86, 1.62, clamp(abs(aDepthLayer), 0.0, 1.0));
    r = max(minCore, r);

    // 3D spherical distribution: primary circular stream + translucent inner/outer shell grains
    float shellLat = aDepthLayer * 1.15;
    float planarScale = mix(1.0, cos(shellLat), 0.45 * abs(aDepthLayer));
    vec3 pos = vec3(cos(theta) * r * planarScale, sin(theta) * r * planarScale, 0.0);

    // Per-particle 3D orbital plane tilt & spherical shell depth
    float zTilt = sin(theta + aSeed.y * 6.2831) * aTilt.x
                + cos(theta * 2.0 + aSeed.z * 6.2831) * aTilt.y;
    float sphereZ = aDepthLayer * 1.38 * (0.7 + 0.3 * sin(theta + aSeed.z * 6.2831));
    pos.z += zTilt + sphereZ;

    // Organic continuous turbulence
    pos += organicDrift(theta, effectiveTime, aSeed)
         * (0.72 + aTrailLag * 1.4 + uAudioOut * 1.15 + uThink * 0.45);

    // Mouse field interaction creates subtle liquid waves & gentle displacement
    if (uMouseActive > 0.001) {
      vec2 toParticle = pos.xy - uMouse.xy;
      float dist = length(toParticle);
      float influence = smoothstep(1.55, 0.0, dist) * uMouseActive;
      if (dist > 0.001) {
        vec2 radialDir = toParticle / dist;
        vec2 tangentDir = vec2(-radialDir.y, radialDir.x);
        float ripple = sin(dist * 7.0 - uTime * 4.5) * 0.085;
        pos.xy += radialDir * influence * (0.28 + ripple + 0.22 * aSeed.z);
        pos.xy += tangentDir * influence * 0.21 * sign(aSpeed);
        pos.z += influence * (aSeed.x - 0.5) * 0.62 + ripple * influence * 1.4;
      }
    }

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float distFromCore = abs(r - 2.02);
    vCoreProximity = 1.0 - smoothstep(0.0, 0.62, distFromCore);
    vPalette = clamp(aPalette + uAudioOut * 0.15, 0.0, 1.0);
    vTrail = step(0.001, aTrailLag);
    vError = uError;

    // Depth factor: closer grains feel crisper, deeper interior grains feel softer
    float normDepth = clamp((-mvPosition.z - 5.2) / 3.8, 0.0, 1.0);
    vDepth = 1.0 - normDepth;

    float trailFade = 1.0 - clamp(aTrailLag * 7.2, 0.0, 0.74);
    float clusterAlpha = 0.68 + 0.32 * clamp(clusterWave + 0.5, 0.0, 1.0);
    float depthAlpha = mix(0.38, 0.96, vDepth);
    float densityBoost = 1.0 + uThink * 0.18 + uAudioOut * 0.14;

    vAlpha = clamp(
      (0.32 + 0.68 * vCoreProximity) * trailFade * clusterAlpha * depthAlpha * densityBoost,
      0.06,
      1.0
    );

    float depthScale = mix(0.74, 1.24, vDepth);
    float basePtSize = aSize * depthScale * (1.0 + uAudioOut * 0.22) * (1.0 - vTrail * 0.28);
    gl_PointSize = clamp(
      basePtSize * uPixelRatio * (5.6 / max(1.0, -mvPosition.z)),
      1.0,
      20.0
    );
  }
`;

const SAND_FRAGMENT_SHADER = `
  uniform float uThemeMix;
  varying float vAlpha;
  varying float vPalette;
  varying float vCoreProximity;
  varying float vTrail;
  varying float vDepth;
  varying float vError;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv) * 2.0;
    if (d > 1.0) discard;

    // Fine luminous grain core with soft translucent glass-like falloff
    float coreGrain = exp(-d * d * 9.5);
    float softHalo = pow(1.0 - d, 2.5) * 0.36;
    float intensity = coreGrain + softHalo;

    // Champagne gold spectrum
    vec3 coolSilver = vec3(0.84, 0.88, 0.94);
    vec3 paleGold = vec3(0.93, 0.76, 0.48);
    vec3 champagne = vec3(0.98, 0.92, 0.81);
    vec3 pearlWhite = vec3(1.0, 0.99, 0.97);

    vec3 goldSand = mix(coolSilver, paleGold, smoothstep(0.0, 0.42, vPalette));
    goldSand = mix(goldSand, champagne, smoothstep(0.35, 0.78, vPalette));
    goldSand = mix(goldSand, pearlWhite, smoothstep(0.72, 1.0, vPalette) * 0.85);

    // Sapphire & Champagne luminous spectrum
    vec3 deepSapphire = vec3(0.32, 0.62, 0.98);
    vec3 iceBlue = vec3(0.72, 0.90, 1.0);
    vec3 blueSand = mix(deepSapphire, iceBlue, smoothstep(0.0, 0.48, vPalette));
    blueSand = mix(blueSand, champagne, smoothstep(0.52, 0.84, vPalette) * 0.85);
    blueSand = mix(blueSand, pearlWhite, smoothstep(0.82, 1.0, vPalette) * 0.9);

    vec3 sandColor = mix(goldSand, blueSand, uThemeMix);

    // Subtle warm rose-amber shimmer during error dispersion
    vec3 errorTint = vec3(0.98, 0.62, 0.56);
    sandColor = mix(sandColor, errorTint, vError * 0.55);

    float alpha = intensity * vAlpha * (vTrail > 0.5 ? 0.34 : 0.78);
    float brightness = mix(0.78, 1.15, vDepth) * (0.88 + 0.24 * vCoreProximity);
    gl_FragColor = vec4(sandColor * brightness, alpha);
  }
`;

/* -------------------------------------------------------------------------- */
/*  2. Luminous Filament Ring Shader                                          */
/* -------------------------------------------------------------------------- */
const RING_VERTEX_SHADER = `
  uniform float uTime;
  uniform float uAudioOut;
  uniform float uAudioIn;
  uniform float uListen;
  uniform float uThink;

  varying float vAngle;
  varying float vShimmer;

  void main() {
    vec3 pos = position;
    float angle = atan(pos.y, pos.x);
    vAngle = angle;

    float wave = sin(angle * 4.0 - uTime * (1.8 + uThink * 1.4)) * (0.011 + uAudioOut * 0.055)
               + cos(angle * 6.0 + uTime * 1.2) * (0.006 + uAudioIn * 0.028);
    float r = length(pos.xy) * (1.0 - uListen * 0.025) + wave;
    pos.xy = vec2(cos(angle) * r, sin(angle) * r);
    pos.z += sin(angle * 3.0 + uTime * 0.9) * (0.04 + uAudioOut * 0.08);

    vShimmer = 0.65 + 0.35 * sin(angle * 5.0 - uTime * 1.4);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

const RING_FRAGMENT_SHADER = `
  uniform float uAudioOut;
  uniform float uError;
  uniform float uThemeMix;
  varying float vAngle;
  varying float vShimmer;

  void main() {
    vec3 champagne = vec3(0.97, 0.86, 0.66);
    vec3 pearlSilver = vec3(0.96, 0.97, 1.0);
    vec3 iceBlue = vec3(0.56, 0.82, 1.0);
    vec3 baseA = mix(champagne, iceBlue, uThemeMix * 0.82);
    vec3 color = mix(baseA, pearlSilver, vShimmer * 0.5 + uAudioOut * 0.35);
    color = mix(color, vec3(0.98, 0.62, 0.56), uError * 0.5);
    float alpha = (0.24 + uAudioOut * 0.26) * vShimmer;
    gl_FragColor = vec4(color, alpha);
  }
`;

/* -------------------------------------------------------------------------- */
/*  3. Fresnel + Iridescent Glass Boundary & Translucent Wave Shaders         */
/* -------------------------------------------------------------------------- */
const FRESNEL_GLASS_VERTEX_SHADER = `
  uniform float uTime;
  uniform float uAudioOut;
  uniform float uListen;
  uniform vec3 uMouse;
  uniform float uMouseActive;

  varying vec3 vViewNormal;
  varying vec3 vViewPos;
  varying vec3 vLocalPos;

  void main() {
    vec3 pos = position;
    vec3 n = normalize(normal);

    // Subtle speaking & mouse surface ripple on the glass boundary
    float wave = sin(pos.y * 3.2 - uTime * 1.6 + pos.x * 2.1) * (0.006 + uAudioOut * 0.028);
    if (uMouseActive > 0.001) {
      float mDist = length(pos.xy - uMouse.xy);
      float mWave = sin(mDist * 6.0 - uTime * 4.5) * smoothstep(1.6, 0.0, mDist) * uMouseActive * 0.025;
      wave += mWave;
    }
    pos += n * (wave + uListen * 0.015);

    vLocalPos = pos;
    vViewNormal = normalize(normalMatrix * n);
    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    vViewPos = mvPos.xyz;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const FRESNEL_GLASS_FRAGMENT_SHADER = `
  uniform float uTime;
  uniform float uAudioOut;
  uniform float uListen;
  uniform float uThink;
  uniform float uError;
  uniform float uThemeMix;

  varying vec3 vViewNormal;
  varying vec3 vViewPos;
  varying vec3 vLocalPos;

  void main() {
    vec3 N = normalize(vViewNormal);
    vec3 V = normalize(-vViewPos);
    float ndotv = clamp(abs(dot(N, V)), 0.0, 1.0);

    // Steep Fresnel exponent keeps center nearly invisible and traces crisp glass edge
    float fresnel = pow(1.0 - ndotv, 4.4);
    float innerRefraction = pow(1.0 - ndotv, 2.2) * 0.08;

    // Delicate specular highlights from curved studio softboxes
    vec3 keyDir = normalize(vec3(0.55, 0.72, 0.65));
    vec3 rimDir = normalize(vec3(-0.65, -0.3, 0.45));
    vec3 H1 = normalize(keyDir + V);
    vec3 H2 = normalize(rimDir + V);
    float spec1 = pow(max(dot(N, H1), 0.0), 90.0) * 0.52;
    float spec2 = pow(max(dot(N, H2), 0.0), 48.0) * 0.22;

    // Subtle thin-film iridescence (champagne / sapphire crystal — no harsh neon)
    float phase = (1.0 - ndotv) * 4.2 + vLocalPos.y * 0.45 - uTime * 0.25;
    vec3 iridescence = 0.5 + 0.5 * cos(phase + vec3(0.0, 1.1, 2.3));
    vec3 pearl = vec3(0.95, 0.96, 0.99);
    vec3 champagne = vec3(0.98, 0.90, 0.76);
    vec3 sapphireRim = vec3(0.58, 0.82, 1.0);
    vec3 accentRim = mix(champagne, sapphireRim, uThemeMix * 0.85);
    vec3 glassTint = mix(pearl, accentRim, 0.48 + 0.2 * sin(uTime * 0.35 + vLocalPos.x));
    glassTint = mix(glassTint, iridescence * vec3(0.96, 0.94, 1.0), 0.22);

    // Thin translucent holographic wave bands traveling smoothly around the sphere
    float waveBand1 = exp(-pow((sin(vLocalPos.y * 2.4 - uTime * (1.1 + uThink * 0.9) + vLocalPos.x * 1.2)), 2.0) * 14.0);
    float waveBand2 = exp(-pow((cos(vLocalPos.x * 2.8 + uTime * 0.85 - vLocalPos.z * 1.4)), 2.0) * 18.0);
    float holoWaves = (waveBand1 * 0.65 + waveBand2 * 0.45) * (0.14 + uAudioOut * 0.38 + uThink * 0.16) * (0.28 + 0.72 * fresnel);

    glassTint = mix(glassTint, vec3(0.98, 0.64, 0.58), uError * 0.45);

    float alpha = fresnel * (0.28 + uListen * 0.12 + uAudioOut * 0.18)
                + innerRefraction
                + spec1
                + spec2
                + holoWaves;

    gl_FragColor = vec4(glassTint * (0.85 + spec1 * 1.4 + uAudioOut * 0.35), clamp(alpha, 0.0, 0.62));
  }
`;

/* -------------------------------------------------------------------------- */
/*  4. Translucent Volumetric Light Rays & Atmospheric Glow Shader            */
/* -------------------------------------------------------------------------- */
const RAYS_VERTEX_SHADER = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const RAYS_FRAGMENT_SHADER = `
  uniform float uTime;
  uniform float uAudioOut;
  uniform float uListen;
  uniform float uThink;
  uniform float uThemeMix;
  varying vec2 vUv;

  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    if (r > 1.0) discard;

    float angle = atan(p.y, p.x);

    // Soft radial ring glow centered along sphere circumference
    float ringBand = exp(-pow((r - 0.56) * 4.4, 2.0));
    float softCoreGlow = exp(-r * r * 3.4) * 0.22;

    // Subtle volumetric light shafts radiating through the sand grains
    float ray1 = pow(0.5 + 0.5 * sin(angle * 7.0 - uTime * (0.38 + uThink * 0.4)), 5.0);
    float ray2 = pow(0.5 + 0.5 * cos(angle * 11.0 + uTime * 0.26), 6.0);
    float rays = (ray1 * 0.6 + ray2 * 0.4) * smoothstep(0.28, 0.58, r) * (1.0 - smoothstep(0.62, 1.0, r));

    vec3 warmChampagne = vec3(0.97, 0.89, 0.74);
    vec3 sapphireGlow = vec3(0.36, 0.68, 0.98);
    vec3 silverMist = vec3(0.86, 0.90, 0.96);
    vec3 toneA = mix(silverMist, sapphireGlow, uThemeMix * 0.7);
    vec3 toneB = mix(warmChampagne, vec3(0.75, 0.90, 1.0), uThemeMix * 0.55);
    vec3 color = mix(toneA, toneB, 0.55 + 0.25 * sin(angle * 2.0 + uTime * 0.3));

    float alpha = ringBand * (0.065 + uAudioOut * 0.075 + uListen * 0.03)
                + softCoreGlow * (0.04 + uAudioOut * 0.04)
                + rays * (0.045 + uAudioOut * 0.09);

    gl_FragColor = vec4(color, clamp(alpha, 0.0, 0.24));
  }
`;

export function GoldenSandCircle3D({
  isCallActive,
  isConnecting,
  isMuted,
  speakerState,
  orbState,
  quality = "medium",
  paletteMode = "sapphire",
  inputLevelRef,
  outputLevelRef,
  scatterTrigger,
  className = "",
}: GoldenSandCircle3DProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  // Derive unified orb state across live call and single-turn voice status
  const resolvedState: OrbVisualState =
    orbState ??
    (isConnecting
      ? "thinking"
      : isCallActive
        ? speakerState === "speaking"
          ? "speaking"
          : "listening"
        : "idle");

  const liveStateRef = useRef({
    isCallActive,
    isConnecting,
    isMuted,
    speakerState,
    resolvedState,
    paletteMode,
  });
  liveStateRef.current = {
    isCallActive,
    isConnecting,
    isMuted,
    speakerState,
    resolvedState,
    paletteMode,
  };

  const latestInputRef = useRef(inputLevelRef);
  const latestOutputRef = useRef(outputLevelRef);
  latestInputRef.current = inputLevelRef;
  latestOutputRef.current = outputLevelRef;

  const scatterImpulseRef = useRef(0);
  useEffect(() => {
    if (scatterTrigger > 0) {
      scatterImpulseRef.current = 0.85;
    }
  }, [scatterTrigger]);

  // Brief dispersion pulse whenever transitioning into error state
  const prevStateRef = useRef<OrbVisualState>("idle");
  useEffect(() => {
    if (resolvedState === "error" && prevStateRef.current !== "error") {
      scatterImpulseRef.current = 0.95;
    }
    prevStateRef.current = resolvedState;
  }, [resolvedState]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      try {
        const probe = document.createElement("canvas");
        const gl = probe.getContext("webgl2") || probe.getContext("webgl");
        if (!gl) return true;
        const ext = gl.getExtension("WEBGL_debug_renderer_info");
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension("WEBGL_lose_context")?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: "high-performance",
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    const pixelRatio = isSoftwareGl
      ? 1
      : Math.min(window.devicePixelRatio || 1, 1.75);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(pixelRatio);
    renderer.setClearColor(0x000000, 0);

    const canvas = renderer.domElement;
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    canvas.style.display = "block";
    container.appendChild(canvas);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 30);
    camera.position.set(0, 0, 7.1);

    // Studio environment reflection map for transparent glass highlights & iridescence
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    // Soft studio 3-point lighting for glass rim & specular curves
    const keyLight = new THREE.DirectionalLight(0xfff1d6, 1.85);
    keyLight.position.set(4.0, 5.0, 5.2);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xe0ebff, 0.95);
    rimLight.position.set(-4.8, -2.5, -3.2);
    scene.add(rimLight);

    const hemiLight = new THREE.HemisphereLight(0xfef9ed, 0x1e293b, 0.48);
    scene.add(hemiLight);

    const group = new THREE.Group();
    scene.add(group);

    /* ---------------------------------------------------------------------- */
    /*  Layer 0: Faint Atmospheric Halo & Subtle Volumetric Light Rays        */
    /* ---------------------------------------------------------------------- */
    const raysGeo = new THREE.PlaneGeometry(7.2, 7.2);
    const raysMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uAudioOut: { value: 0 },
        uListen: { value: 0 },
        uThink: { value: 0 },
        uThemeMix: { value: paletteMode === "champagne" ? 0 : 1 },
      },
      vertexShader: RAYS_VERTEX_SHADER,
      fragmentShader: RAYS_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    });
    const raysMesh = new THREE.Mesh(raysGeo, raysMat);
    raysMesh.position.z = -0.35;
    raysMesh.renderOrder = 0;
    scene.add(raysMesh);

    /* ---------------------------------------------------------------------- */
    /*  Layer 1: Back-Hemisphere Translucent Holographic Wave Shell           */
    /* ---------------------------------------------------------------------- */
    const innerWaveGeo = new THREE.SphereGeometry(2.08, 40, 28);
    const innerWaveMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uAudioOut: { value: 0 },
        uListen: { value: 0 },
        uThink: { value: 0 },
        uError: { value: 0 },
        uMouse: { value: new THREE.Vector3(0, 0, 0) },
        uMouseActive: { value: 0 },
        uThemeMix: { value: paletteMode === "champagne" ? 0 : 1 },
      },
      vertexShader: FRESNEL_GLASS_VERTEX_SHADER,
      fragmentShader: FRESNEL_GLASS_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
    });
    const innerWaveShell = new THREE.Mesh(innerWaveGeo, innerWaveMat);
    innerWaveShell.renderOrder = 1;
    group.add(innerWaveShell);

    /* ---------------------------------------------------------------------- */
    /*  Layer 2: 3D Sand Particles + Embedded Micro-Trails (1,000–3,000)      */
    /* ---------------------------------------------------------------------- */
    const { primary: primaryCount, trail: trailCount } = QUALITY_COUNTS[quality];
    const totalCount = primaryCount + trailCount;

    const positions = new Float32Array(totalCount * 3);
    const angles = new Float32Array(totalCount);
    const radii = new Float32Array(totalCount);
    const speeds = new Float32Array(totalCount);
    const sizes = new Float32Array(totalCount);
    const trailLags = new Float32Array(totalCount);
    const depthLayers = new Float32Array(totalCount);
    const palettes = new Float32Array(totalCount);
    const tilts = new Float32Array(totalCount * 2);
    const seeds = new Float32Array(totalCount * 3);

    const coreRadius = 2.02;

    for (let i = 0; i < primaryCount; i++) {
      const angle = Math.random() * Math.PI * 2;
      const u = Math.random();
      const radialSpread =
        u < 0.2
          ? -Math.pow(Math.random(), 1.8) * 0.14
          : Math.pow(Math.random(), 2.1) * 0.64;
      const radius = coreRadius + radialSpread;

      const direction = Math.random() < 0.84 ? 1 : -0.65;
      const speed = (0.08 + Math.random() * 0.22) * direction * (2.1 / radius);
      const size =
        radialSpread < 0.12
          ? 1.45 + Math.random() * 2.0
          : 1.05 + Math.random() * 1.6;
      const tiltX = (Math.random() - 0.5) * 0.44;
      const tiltY = (Math.random() - 0.5) * 0.26;

      // ~32% of grains float across front/back interior spherical shell depths
      const depthLayer =
        Math.random() < 0.32 ? (Math.random() * 2 - 1) * 0.92 : (Math.random() - 0.5) * 0.25;

      // Palette spread across silver (0), pale gold (0.35), champagne (0.68), pearl white (1.0)
      const palette = Math.random();

      const sx = Math.random();
      const sy = Math.random();
      const sz = Math.random();

      positions[i * 3] = Math.cos(angle) * radius;
      positions[i * 3 + 1] = Math.sin(angle) * radius;
      positions[i * 3 + 2] = 0;

      angles[i] = angle;
      radii[i] = radius;
      speeds[i] = speed;
      sizes[i] = size;
      trailLags[i] = 0;
      depthLayers[i] = depthLayer;
      palettes[i] = palette;
      tilts[i * 2] = tiltX;
      tilts[i * 2 + 1] = tiltY;
      seeds[i * 3] = sx;
      seeds[i * 3 + 1] = sy;
      seeds[i * 3 + 2] = sz;

      if (i < trailCount) {
        const tIdx = primaryCount + i;
        positions[tIdx * 3] = positions[i * 3];
        positions[tIdx * 3 + 1] = positions[i * 3 + 1];
        positions[tIdx * 3 + 2] = 0;
        angles[tIdx] = angle;
        radii[tIdx] = radius;
        speeds[tIdx] = speed;
        sizes[tIdx] = size * 0.85;
        trailLags[tIdx] = 0.045 + Math.random() * 0.085;
        depthLayers[tIdx] = depthLayer;
        palettes[tIdx] = palette;
        tilts[tIdx * 2] = tiltX;
        tilts[tIdx * 2 + 1] = tiltY;
        seeds[tIdx * 3] = sx;
        seeds[tIdx * 3 + 1] = sy;
        seeds[tIdx * 3 + 2] = sz;
      }
    }

    const sandGeo = new THREE.BufferGeometry();
    sandGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    sandGeo.setAttribute("aAngle", new THREE.BufferAttribute(angles, 1));
    sandGeo.setAttribute("aRadius", new THREE.BufferAttribute(radii, 1));
    sandGeo.setAttribute("aSpeed", new THREE.BufferAttribute(speeds, 1));
    sandGeo.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
    sandGeo.setAttribute("aTrailLag", new THREE.BufferAttribute(trailLags, 1));
    sandGeo.setAttribute("aDepthLayer", new THREE.BufferAttribute(depthLayers, 1));
    sandGeo.setAttribute("aPalette", new THREE.BufferAttribute(palettes, 1));
    sandGeo.setAttribute("aTilt", new THREE.BufferAttribute(tilts, 2));
    sandGeo.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 3));

    const sandMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: pixelRatio },
        uAudioOut: { value: 0 },
        uAudioIn: { value: 0 },
        uCallActive: { value: 0 },
        uListen: { value: 0 },
        uThink: { value: 0 },
        uError: { value: 0 },
        uScatter: { value: 0 },
        uMouse: { value: new THREE.Vector3(0, 0, 0) },
        uMouseActive: { value: 0 },
        uThemeMix: { value: paletteMode === "champagne" ? 0 : 1 },
      },
      vertexShader: SAND_VERTEX_SHADER,
      fragmentShader: SAND_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
    });

    const sandPoints = new THREE.Points(sandGeo, sandMat);
    sandPoints.frustumCulled = false;
    sandPoints.renderOrder = 2;
    group.add(sandPoints);

    /* ---------------------------------------------------------------------- */
    /*  Layer 3: Delicate Luminous Core Filament Ring                         */
    /* ---------------------------------------------------------------------- */
    const ringSegs = 180;
    const ringPositions = new Float32Array(ringSegs * 3);
    for (let i = 0; i < ringSegs; i++) {
      const a = (i / ringSegs) * Math.PI * 2;
      ringPositions[i * 3] = Math.cos(a) * coreRadius;
      ringPositions[i * 3 + 1] = Math.sin(a) * coreRadius;
      ringPositions[i * 3 + 2] = 0;
    }
    const ringGeo = new THREE.BufferGeometry();
    ringGeo.setAttribute("position", new THREE.BufferAttribute(ringPositions, 3));

    const ringMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uAudioOut: { value: 0 },
        uAudioIn: { value: 0 },
        uListen: { value: 0 },
        uThink: { value: 0 },
        uError: { value: 0 },
        uThemeMix: { value: paletteMode === "champagne" ? 0 : 1 },
      },
      vertexShader: RING_VERTEX_SHADER,
      fragmentShader: RING_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
    });

    const coreRing = new THREE.LineLoop(ringGeo, ringMat);
    coreRing.renderOrder = 3;
    group.add(coreRing);

    /* ---------------------------------------------------------------------- */
    /*  Layer 4: Fresnel + Iridescent Glass Boundary Shader                   */
    /* ---------------------------------------------------------------------- */
    const fresnelGeo = new THREE.SphereGeometry(2.14, 48, 36);
    const fresnelMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uAudioOut: { value: 0 },
        uListen: { value: 0 },
        uThink: { value: 0 },
        uError: { value: 0 },
        uMouse: { value: new THREE.Vector3(0, 0, 0) },
        uMouseActive: { value: 0 },
        uThemeMix: { value: paletteMode === "champagne" ? 0 : 1 },
      },
      vertexShader: FRESNEL_GLASS_VERTEX_SHADER,
      fragmentShader: FRESNEL_GLASS_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.FrontSide,
      blending: THREE.AdditiveBlending,
    });
    const fresnelShell = new THREE.Mesh(fresnelGeo, fresnelMat);
    fresnelShell.renderOrder = 4;
    group.add(fresnelShell);

    /* ---------------------------------------------------------------------- */
    /*  Layer 5: Ultra-Transparent MeshPhysicalMaterial Glass Shell           */
    /* ---------------------------------------------------------------------- */
    const glassGeo = new THREE.SphereGeometry(2.15, 48, 36);
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      metalness: 0.0,
      roughness: 0.04,
      transparent: true,
      opacity: 0.055,
      depthWrite: false,
      depthTest: true,
      side: THREE.FrontSide,
      ior: 1.5,
      reflectivity: 0.9,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      iridescence: 0.6,
      iridescenceIOR: 1.3,
      iridescenceThicknessRange: [130, 340],
      specularIntensity: 1.0,
      specularColor: new THREE.Color(0xfff5e4),
      envMapIntensity: 1.35,
      transmission: 0, // Avoids multi-pass offscreen refraction target for Iris Xe speed & alpha clarity
    });
    const glassShell = new THREE.Mesh(glassGeo, glassMat);
    glassShell.renderOrder = 5;
    group.add(glassShell);

    const updateSize = () => {
      const w = container.clientWidth || 320;
      const h = container.clientHeight || 320;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    updateSize();

    const resizeObserver = new ResizeObserver(updateSize);
    resizeObserver.observe(container);

    // Mouse / Pointer interaction projected onto z=0 plane
    const pointerTarget = { x: 0, y: 0, active: 0 };
    const smoothedMouse = new THREE.Vector3(0, 0, 0);
    let smoothedMouseActive = 0;

    const handlePointerMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const ndcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ndcY = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      const halfH = 7.1 * Math.tan(THREE.MathUtils.degToRad(21));
      const halfW = halfH * camera.aspect;
      pointerTarget.x = ndcX * halfW;
      pointerTarget.y = ndcY * halfH;
      pointerTarget.active = 1;
    };

    const handlePointerLeave = () => {
      pointerTarget.active = 0;
    };

    const handlePointerDown = () => {
      scatterImpulseRef.current = Math.min(1.0, scatterImpulseRef.current + 0.55);
    };

    canvas.addEventListener("pointermove", handlePointerMove);
    canvas.addEventListener("pointerleave", handlePointerLeave);
    canvas.addEventListener("pointerdown", handlePointerDown);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
    };
    const handleContextRestored = () => {
      updateSize();
    };
    canvas.addEventListener("webglcontextlost", handleContextLost);
    canvas.addEventListener("webglcontextrestored", handleContextRestored);

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reduceMotion = motionQuery.matches;
    const handleMotionChange = (ev: MediaQueryListEvent) => {
      reduceMotion = ev.matches;
    };
    motionQuery.addEventListener("change", handleMotionChange);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let frameId = 0;
    let disposed = false;
    let lastNow = performance.now();
    let elapsed = 0;
    let smoothOut = 0;
    let smoothIn = 0;
    let smoothCall = 0;
    let smoothListen = 0;
    let smoothThink = 0;
    let smoothError = 0;
    let smoothGlassScale = 1.0;
    let smoothThemeMix = paletteMode === "champagne" ? 0 : 1;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || !gl.fenceSync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.max(0, Math.min(0.05, (now - lastNow) / 1000));
      lastNow = now;
      elapsed += dt * (reduceMotion ? 0.18 : 1);

      const {
        isCallActive: callOn,
        isMuted: muted,
        resolvedState: stateNow,
        paletteMode: paletteNow,
      } = liveStateRef.current;

      const isSpeaking = stateNow === "speaking";
      const isListening = stateNow === "listening";
      const isThinking = stateNow === "thinking";
      const isError = stateNow === "error";

      const targetOut = isSpeaking
        ? Math.max(0.08, latestOutputRef.current.current)
        : latestOutputRef.current.current;
      const targetIn = callOn && !muted ? latestInputRef.current.current : 0;

      smoothOut = THREE.MathUtils.damp(smoothOut, targetOut, 11, dt);
      smoothIn = THREE.MathUtils.damp(smoothIn, targetIn, 12, dt);
      smoothCall = THREE.MathUtils.damp(
        smoothCall,
        callOn || isSpeaking || isListening ? 1 : 0,
        5,
        dt
      );
      smoothListen = THREE.MathUtils.damp(smoothListen, isListening ? 1 : 0, 5.5, dt);
      smoothThink = THREE.MathUtils.damp(smoothThink, isThinking ? 1 : 0, 5.5, dt);
      smoothError = THREE.MathUtils.damp(smoothError, isError ? 1 : 0, 4.0, dt);
      smoothThemeMix = THREE.MathUtils.damp(
        smoothThemeMix,
        paletteNow === "champagne" ? 0 : 1,
        4.5,
        dt
      );

      // Decay scatter impulse smoothly back to 0 so grains reform the circle
      scatterImpulseRef.current = THREE.MathUtils.damp(
        scatterImpulseRef.current,
        0,
        2.5,
        dt
      );

      smoothedMouse.x = THREE.MathUtils.damp(
        smoothedMouse.x,
        pointerTarget.x,
        8,
        dt
      );
      smoothedMouse.y = THREE.MathUtils.damp(
        smoothedMouse.y,
        pointerTarget.y,
        8,
        dt
      );
      smoothedMouseActive = THREE.MathUtils.damp(
        smoothedMouseActive,
        pointerTarget.active,
        6,
        dt
      );

      // Outer glass shell responds subtly to listening expansion and speaking pulse
      const targetGlassScale =
        1.0 +
        smoothListen * 0.045 +
        smoothThink * 0.015 +
        smoothOut * 0.065 +
        scatterImpulseRef.current * 0.04;
      smoothGlassScale = THREE.MathUtils.damp(
        smoothGlassScale,
        targetGlassScale,
        7.5,
        dt
      );
      glassShell.scale.setScalar(smoothGlassScale);
      fresnelShell.scale.setScalar(smoothGlassScale);
      innerWaveShell.scale.setScalar(smoothGlassScale * 0.992);

      // Subtle 3D parallax inclination from mouse and calm orbital drift
      const targetRotY =
        smoothedMouse.x * smoothedMouseActive * 0.08 +
        Math.sin(elapsed * 0.35) * 0.05;
      const targetRotX =
        -smoothedMouse.y * smoothedMouseActive * 0.08 +
        Math.cos(elapsed * 0.28) * 0.04;
      group.rotation.y = THREE.MathUtils.damp(
        group.rotation.y,
        targetRotY,
        4.5,
        dt
      );
      group.rotation.x = THREE.MathUtils.damp(
        group.rotation.x,
        targetRotX,
        4.5,
        dt
      );

      // Update uniforms across all layered shaders
      sandMat.uniforms.uTime.value = elapsed;
      sandMat.uniforms.uAudioOut.value = smoothOut;
      sandMat.uniforms.uAudioIn.value = smoothIn;
      sandMat.uniforms.uCallActive.value = smoothCall;
      sandMat.uniforms.uListen.value = smoothListen;
      sandMat.uniforms.uThink.value = smoothThink;
      sandMat.uniforms.uError.value = smoothError;
      sandMat.uniforms.uScatter.value = scatterImpulseRef.current;
      sandMat.uniforms.uMouse.value.copy(smoothedMouse);
      sandMat.uniforms.uMouseActive.value = smoothedMouseActive;
      sandMat.uniforms.uThemeMix.value = smoothThemeMix;

      ringMat.uniforms.uTime.value = elapsed;
      ringMat.uniforms.uAudioOut.value = smoothOut;
      ringMat.uniforms.uAudioIn.value = smoothIn;
      ringMat.uniforms.uListen.value = smoothListen;
      ringMat.uniforms.uThink.value = smoothThink;
      ringMat.uniforms.uError.value = smoothError;
      ringMat.uniforms.uThemeMix.value = smoothThemeMix;

      fresnelMat.uniforms.uTime.value = elapsed;
      fresnelMat.uniforms.uAudioOut.value = smoothOut;
      fresnelMat.uniforms.uListen.value = smoothListen;
      fresnelMat.uniforms.uThink.value = smoothThink;
      fresnelMat.uniforms.uError.value = smoothError;
      fresnelMat.uniforms.uMouse.value.copy(smoothedMouse);
      fresnelMat.uniforms.uMouseActive.value = smoothedMouseActive;
      fresnelMat.uniforms.uThemeMix.value = smoothThemeMix;

      innerWaveMat.uniforms.uTime.value = elapsed;
      innerWaveMat.uniforms.uAudioOut.value = smoothOut;
      innerWaveMat.uniforms.uListen.value = smoothListen;
      innerWaveMat.uniforms.uThink.value = smoothThink;
      innerWaveMat.uniforms.uError.value = smoothError;
      innerWaveMat.uniforms.uMouse.value.copy(smoothedMouse);
      innerWaveMat.uniforms.uMouseActive.value = smoothedMouseActive;
      innerWaveMat.uniforms.uThemeMix.value = smoothThemeMix;

      raysMat.uniforms.uTime.value = elapsed;
      raysMat.uniforms.uAudioOut.value = smoothOut;
      raysMat.uniforms.uListen.value = smoothListen;
      raysMat.uniforms.uThink.value = smoothThink;
      raysMat.uniforms.uThemeMix.value = smoothThemeMix;

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    if (isSoftwareGl) {
      tick();
    } else {
      frameId = requestAnimationFrame(tick);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      canvas.removeEventListener("pointermove", handlePointerMove);
      canvas.removeEventListener("pointerleave", handlePointerLeave);
      canvas.removeEventListener("pointerdown", handlePointerDown);
      canvas.removeEventListener("webglcontextlost", handleContextLost);
      canvas.removeEventListener("webglcontextrestored", handleContextRestored);
      motionQuery.removeEventListener("change", handleMotionChange);
      raysGeo.dispose();
      raysMat.dispose();
      innerWaveGeo.dispose();
      innerWaveMat.dispose();
      sandGeo.dispose();
      sandMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      fresnelGeo.dispose();
      fresnelMat.dispose();
      glassGeo.dispose();
      glassMat.dispose();
      envTarget.dispose();
      renderer.dispose();
      if (canvas.parentElement === container) {
        container.removeChild(canvas);
      }
    };
  }, [quality]);

  if (webglUnavailable) {
    return (
      <div
        className={`flex items-center justify-center ${className}`}
        aria-hidden="true"
      >
        <div className="h-64 w-64 rounded-full border border-amber-200/35 shadow-[0_0_40px_rgba(247,231,206,0.12)]" />
      </div>
    );
  }

  return (
    <div
      ref={mountRef}
      className={`relative w-full h-full select-none ${className}`}
    />
  );
}
