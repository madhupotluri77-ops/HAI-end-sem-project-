import React, { useEffect, useRef } from 'react';

interface ConfettiBurstProps {
  active: boolean;
  onComplete?: () => void;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  rotation: number;
  rotationSpeed: number;
  shape: 'rect' | 'circle';
}

const CONFETTI_COLORS = [
  '#FF6B5B', // coral
  '#12372A', // deep green
  '#FFD23F', // yellow
  '#1F9D6B', // good
  '#14141A', // ink
];

const BURST_DURATION_MS = 2200;

export const ConfettiBurst: React.FC<ConfettiBurstProps> = ({ active, onComplete }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    if (!active) return;

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) {
      onCompleteRef.current?.();
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = window.innerWidth;
    const height = window.innerHeight;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const originX = width * 0.5;
    const originY = Math.min(height * 0.24, 220);

    const particles: Particle[] = Array.from({ length: 75 }, () => {
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * (Math.PI * 0.95);
      const speed = 5 + Math.random() * 9.5;
      return {
        x: originX + (Math.random() - 0.5) * 60,
        y: originY + (Math.random() - 0.5) * 20,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 1.5,
        size: 5 + Math.random() * 5,
        color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
        rotation: Math.random() * Math.PI * 2,
        rotationSpeed: (Math.random() - 0.5) * 0.24,
        shape: Math.random() > 0.35 ? 'rect' : 'circle',
      };
    });

    let animationFrameId = 0;
    let startTime: number | null = null;
    let lastTime: number | null = null;

    const render = (timestamp: number) => {
      if (startTime === null) {
        startTime = timestamp;
        lastTime = timestamp;
      }

      const elapsed = timestamp - startTime;
      const dt = Math.min(32, timestamp - (lastTime ?? timestamp)) / 16.667;
      lastTime = timestamp;

      ctx.clearRect(0, 0, width, height);

      const fadeStart = BURST_DURATION_MS * 0.65;
      const globalAlpha =
        elapsed < fadeStart
          ? 1
          : Math.max(0, 1 - (elapsed - fadeStart) / (BURST_DURATION_MS - fadeStart));

      ctx.save();
      ctx.globalAlpha = globalAlpha;

      for (const p of particles) {
        p.vx *= Math.pow(0.985, dt);
        p.vy = p.vy * Math.pow(0.99, dt) + 0.28 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rotation += p.rotationSpeed * dt;

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.fillStyle = p.color;

        if (p.shape === 'rect') {
          ctx.fillRect(-p.size / 2, -p.size * 0.3, p.size, p.size * 0.6);
        } else {
          ctx.beginPath();
          ctx.arc(0, 0, p.size * 0.38, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      ctx.restore();

      if (elapsed < BURST_DURATION_MS) {
        animationFrameId = window.requestAnimationFrame(render);
      } else {
        ctx.clearRect(0, 0, width, height);
        onCompleteRef.current?.();
      }
    };

    animationFrameId = window.requestAnimationFrame(render);

    return () => {
      if (animationFrameId) {
        window.cancelAnimationFrame(animationFrameId);
      }
      ctx.clearRect(0, 0, width, height);
    };
  }, [active]);

  if (!active) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-50 w-full h-full"
    />
  );
};
