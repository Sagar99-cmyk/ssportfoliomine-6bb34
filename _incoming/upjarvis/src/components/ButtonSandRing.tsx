import { MutableRefObject, useEffect, useRef } from "react";

export type SandRingPalette = "sapphire" | "champagne";

interface ButtonSandRingProps {
  hovered?: boolean;
  active?: boolean;
  palette?: SandRingPalette;
  levelRef?: MutableRefObject<number>;
  particleCount?: number;
  className?: string;
}

interface Grain {
  angle: number;
  radiusFrac: number;
  speed: number;
  tiltX: number;
  tiltY: number;
  size: number;
  phase: number;
  colorIndex: number;
  alpha: number;
}

const SAPPHIRE_COLORS = [
  "rgba(186, 230, 253, ", // ice blue
  "rgba(96, 165, 250, ",  // bright cobalt
  "rgba(248, 223, 182, ", // champagne gold highlight
  "rgba(248, 250, 252, ", // pearl white
];

const CHAMPAGNE_COLORS = [
  "rgba(248, 223, 182, ", // champagne
  "rgba(242, 184, 102, ", // warm gold
  "rgba(226, 232, 240, ", // warm silver
  "rgba(255, 250, 240, ", // pearl
];

export function ButtonSandRing({
  hovered = false,
  active = false,
  palette = "sapphire",
  levelRef,
  particleCount = 135,
  className = "",
}: ButtonSandRingProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef({ hovered, active, palette });
  stateRef.current = { hovered, active, palette };

  const levelHolderRef = useRef(levelRef);
  levelHolderRef.current = levelRef;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const grains: Grain[] = Array.from({ length: particleCount }, () => {
      const dir = Math.random() < 0.82 ? 1 : -0.7;
      return {
        angle: Math.random() * Math.PI * 2,
        radiusFrac: 0.64 + Math.pow(Math.random(), 1.6) * 0.28,
        speed: (0.28 + Math.random() * 0.52) * dir,
        tiltX: 0.86 + (Math.random() - 0.5) * 0.24,
        tiltY: 0.82 + (Math.random() - 0.5) * 0.28,
        size: 0.85 + Math.random() * 1.45,
        phase: Math.random() * Math.PI * 2,
        colorIndex: Math.floor(Math.random() * 4),
        alpha: 0.42 + Math.random() * 0.5,
      };
    });

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reduceMotion = motionQuery.matches;
    const onMotionChange = (e: MediaQueryListEvent) => {
      reduceMotion = e.matches;
    };
    motionQuery.addEventListener("change", onMotionChange);

    let width = 160;
    let height = 160;
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(40, rect.width || 160);
      height = Math.max(40, rect.height || 160);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    let rafId = 0;
    let lastTs: number | null = null;
    let elapsed = 0;
    let hoverMix = 0;
    let audioMix = 0;

    const draw = (now: number) => {
      if (lastTs === null) lastTs = now;
      const rawDt = Math.max(0, Math.min(0.05, (now - lastTs) / 1000));
      lastTs = now;
      const dt = reduceMotion ? rawDt * 0.16 : rawDt;
      elapsed += dt;

      const { hovered: isHovered, active: isActive, palette: pal } =
        stateRef.current;
      const rawAudio = Math.max(0, Math.min(1, levelHolderRef.current?.current ?? 0));

      hoverMix = Math.max(
        0,
        Math.min(1, hoverMix + ((isHovered ? 1 : 0) - hoverMix) * Math.min(1, rawDt * 8))
      );
      audioMix = Math.max(
        0,
        Math.min(
          1,
          audioMix +
            (Math.max(rawAudio, isActive ? 0.14 : 0) - audioMix) *
              Math.min(1, rawDt * 10)
        )
      );

      ctx.clearRect(0, 0, width, height);

      const cx = width * 0.5;
      const cy = height * 0.5;
      const maxR = Math.max(12, Math.min(width, height) * 0.49);
      const colors = pal === "champagne" ? CHAMPAGNE_COLORS : SAPPHIRE_COLORS;

      ctx.globalCompositeOperation = "lighter";

      for (let i = 0; i < grains.length; i++) {
        const g = grains[i];
        const speedMult = 1 + hoverMix * 0.9 + audioMix * 1.4;
        const theta = g.angle + elapsed * g.speed * speedMult;

        // Organic clustering wave + subtle outward hover/voice ripple
        const cluster =
          Math.sin(theta * 3 - elapsed * 1.2 + g.phase) * 0.045 +
          Math.cos(theta * 5 + elapsed * 0.9) * 0.025;
        const ripple =
          (hoverMix * 0.055 + audioMix * 0.08) *
          (0.6 + 0.4 * Math.sin(theta * 4 + elapsed * 3.8));
        const r = maxR * (g.radiusFrac + cluster + ripple);

        const x = cx + Math.cos(theta) * r * g.tiltX;
        const y = cy + Math.sin(theta) * r * g.tiltY;

        const twinkle =
          0.65 + 0.35 * Math.sin(elapsed * 2.4 + g.phase * 2.0);
        const alpha = Math.min(
          0.95,
          g.alpha * twinkle * (0.78 + hoverMix * 0.25 + audioMix * 0.35)
        );
        const radius = Math.max(0.15, g.size * (1 + audioMix * 0.35));

        const colPrefix = colors[g.colorIndex];
        ctx.fillStyle = `${colPrefix}${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.globalCompositeOperation = "source-over";
      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      motionQuery.removeEventListener("change", onMotionChange);
    };
  }, [particleCount]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 h-full w-full rounded-full ${className}`}
    />
  );
}
