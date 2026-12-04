import { useEffect, useMemo, useRef } from "react";
import { useTheme } from "@/components/theme-provider";

/**
 * The living constellation behind "Everything inventors need" - the hero's
 * golden-web language carried into the features: a scattered network of
 * invention nodes with light pulses hopping filament to filament, exactly
 * like the emblem but spread wide.
 *
 * Same RAM discipline as NeuronBulb (the hero canvas that used to eat RAM):
 *  - every glow is a pre-rendered sprite blitted with drawImage, so the
 *    frame loop allocates ZERO gradients;
 *  - the static web lives on an offscreen layer redrawn only on resize /
 *    theme change;
 *  - the loop sleeps the moment the section scrolls out of view;
 *  - DPR is capped low because this canvas is BIG (full section width).
 */
export default function FeatureConstellation({ className = "" }: { className?: string }) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";

  // seeded graph so the constellation is identical on every visit
  const graph = useMemo(() => {
    let seed = 20261204;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };

    const pts: { x: number; y: number }[] = [];
    let guard = 0;
    while (pts.length < 24 && guard++ < 4000) {
      const x = 0.05 + rnd() * 0.9;
      const y = 0.06 + rnd() * 0.88;
      if (pts.every((p) => Math.hypot(p.x - x, p.y - y) > 0.15)) pts.push({ x, y });
    }

    // each node wired to its two nearest neighbours, deduped
    const edges: [number, number][] = [];
    const seen = new Set<string>();
    pts.forEach((p, i) => {
      pts
        .map((q, j) => ({ j, d: Math.hypot(q.x - p.x, q.y - p.y) }))
        .filter(({ j }) => j !== i)
        .sort((a, b) => a.d - b.d)
        .slice(0, 2)
        .forEach(({ j }) => {
          const key = i < j ? `${i}-${j}` : `${j}-${i}`;
          if (!seen.has(key)) {
            seen.add(key);
            edges.push([i, j]);
          }
        });
    });

    return { pts, edges };
  }, []);

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const { pts: NORM_PTS, edges: EDGES } = graph;

    let raf = 0;
    let visible = true;
    let W = 0;
    let H = 0;
    let dpr = 1;
    let pts: { x: number; y: number }[] = [];

    type Pulse = { e: number; t: number; len: number; speed: number };
    const pulses: Pulse[] = [];
    const flashes = NORM_PTS.map(() => 0);
    const phase = NORM_PTS.map(() => Math.random() * Math.PI * 2);
    const twinkle = NORM_PTS.map(() => 0.6 + Math.random() * 0.9);
    const MAX_PULSES = 7;

    // ---- pre-rendered glow sprites (built once per resize) ----
    let bloomSprite: HTMLCanvasElement | null = null;
    let headSprite: HTMLCanvasElement | null = null;
    let flashSprite: HTMLCanvasElement | null = null;
    let staticLayer: HTMLCanvasElement | null = null;

    const makeSprite = (size: number, stops: [number, string][]) => {
      const c = document.createElement("canvas");
      c.width = c.height = size;
      const g = c.getContext("2d");
      if (!g) return c;
      const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
      for (const [o, col] of stops) grad.addColorStop(o, col);
      g.fillStyle = grad;
      g.fillRect(0, 0, size, size);
      return c;
    };

    const buildSprites = () => {
      const trailGold = isDark ? "245,197,66" : "178,124,10";
      const coreGold = isDark ? "255,236,170" : "255,243,205";
      bloomSprite = makeSprite(16, [
        [0, `rgba(${coreGold},0.6)`],
        [1, `rgba(${trailGold},0)`],
      ]);
      headSprite = makeSprite(14, [
        [0, `rgba(${coreGold},0.9)`],
        [0.4, `rgba(${trailGold},${isDark ? 0.7 : 0.8})`],
        [1, `rgba(${trailGold},0)`],
      ]);
      flashSprite = makeSprite(48, [
        [0, `rgba(${coreGold},0.5)`],
        [0.5, `rgba(${trailGold},0.28)`],
        [1, `rgba(${trailGold},0)`],
      ]);
    };

    const buildStaticLayer = () => {
      const trailGold = isDark ? "245,197,66" : "178,124,10";
      staticLayer = document.createElement("canvas");
      staticLayer.width = Math.max(1, Math.round(W * dpr));
      staticLayer.height = Math.max(1, Math.round(H * dpr));
      const g = staticLayer.getContext("2d");
      if (!g) return;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);

      g.lineCap = "round";
      // soft wide underlay pass (dark only - on ivory it would muddy)
      if (isDark) {
        g.strokeStyle = `rgba(${trailGold},0.08)`;
        g.lineWidth = 6;
        for (const [i, j] of EDGES) {
          g.beginPath();
          g.moveTo(pts[i].x, pts[i].y);
          g.lineTo(pts[j].x, pts[j].y);
          g.stroke();
        }
      }
      // main filaments
      g.strokeStyle = `rgba(${trailGold},${isDark ? 0.3 : 0.42})`;
      g.lineWidth = isDark ? 1.6 : 1.5;
      for (const [i, j] of EDGES) {
        g.beginPath();
        g.moveTo(pts[i].x, pts[i].y);
        g.lineTo(pts[j].x, pts[j].y);
        g.stroke();
      }
      // node blooms
      if (bloomSprite) {
        for (const p of pts) g.drawImage(bloomSprite, p.x - 6, p.y - 6, 12, 12);
      }
    };

    const resize = () => {
      const rect = wrap.getBoundingClientRect();
      dpr = Math.min(1.25, window.devicePixelRatio || 1);
      W = Math.max(1, rect.width);
      H = Math.max(1, rect.height);
      canvas.width = Math.max(1, Math.round(W * dpr));
      canvas.height = Math.max(1, Math.round(H * dpr));
      pts = NORM_PTS.map((n) => ({ x: n.x * W, y: n.y * H }));
      buildSprites();
      buildStaticLayer();
    };

    const reduced =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    resize();

    if (reduced) {
      // stillness honoured: one clean static web, no loop at all
      const ro = new ResizeObserver(() => {
        resize();
        if (staticLayer) {
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(staticLayer, 0, 0, W, H);
        }
      });
      ro.observe(wrap);
      return () => ro.disconnect();
    }

    const ro = new ResizeObserver(resize);
    ro.observe(wrap);

    // sleep the whole loop whenever the section leaves the viewport
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
    });
    io.observe(wrap);

    const spawnPulse = () => {
      if (pulses.length >= MAX_PULSES) return;
      const e = Math.floor(Math.random() * EDGES.length);
      const [i, j] = EDGES[e];
      const len = Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y) || 1;
      pulses.push({ e, t: 0, len, speed: 70 + Math.random() * 70 });
    };

    for (let k = 0; k < 4; k++) spawnPulse();

    let last = performance.now();
    let spawnAcc = 0;
    let time = 0;

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (!visible) {
        last = now;
        return;
      }
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      time += dt;

      spawnAcc += dt;
      if (spawnAcc > 0.7) {
        spawnAcc = 0;
        if (pulses.length < 4) spawnPulse();
      }
      for (let p = pulses.length - 1; p >= 0; p--) {
        const pu = pulses[p];
        pu.t += (pu.speed / pu.len) * dt;
        if (pu.t >= 1) {
          const [x] = EDGES[pu.e];
          flashes[x] = 1;
          pulses.splice(p, 1);
        }
      }
      for (let i = 0; i < flashes.length; i++) {
        if (flashes[i] > 0.01) flashes[i] *= Math.exp(-dt * 3.2);
        else flashes[i] = 0;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.globalCompositeOperation = isDark ? "lighter" : "source-over";
      ctx.lineCap = "round";

      const trailGold = isDark ? "245,197,66" : "178,124,10";

      if (staticLayer) ctx.drawImage(staticLayer, 0, 0, W, H);

      // idle glint on every node (two alpha batches to limit style churn)
      for (let i = 0; i < pts.length; i++) {
        const a = (isDark ? 0.14 : 0.26) + 0.1 * Math.sin(time * 1.3 * twinkle[i] + phase[i]);
        ctx.fillStyle = `rgba(${trailGold},${a.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(pts[i].x, pts[i].y, 1.4, 0, Math.PI * 2);
        ctx.fill();
      }

      // travelling light pulses with comet trails
      for (const pu of pulses) {
        const [i, j] = EDGES[pu.e];
        const P0 = pts[i];
        const P1 = pts[j];
        const hx = P0.x + (P1.x - P0.x) * pu.t;
        const hy = P0.y + (P1.y - P0.y) * pu.t;
        const t0 = Math.max(0, pu.t - 0.38);
        const tx = P0.x + (P1.x - P0.x) * t0;
        const ty = P0.y + (P1.y - P0.y) * t0;

        if (isDark) {
          ctx.strokeStyle = `rgba(${trailGold},0.2)`;
          ctx.lineWidth = 5;
          ctx.beginPath();
          ctx.moveTo(tx, ty);
          ctx.lineTo(hx, hy);
          ctx.stroke();
        }
        ctx.strokeStyle = `rgba(${trailGold},${isDark ? 0.65 : 0.75})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(hx, hy);
        ctx.stroke();

        if (headSprite) ctx.drawImage(headSprite, hx - 7, hy - 7, 14, 14);
      }

      // arrival flashes
      if (flashSprite) {
        for (let i = 0; i < pts.length; i++) {
          const f = flashes[i];
          if (f <= 0.015) continue;
          const s = 14 + 12 * f;
          ctx.globalAlpha = Math.min(1, f * 1.3);
          ctx.drawImage(flashSprite, pts[i].x - s / 2, pts[i].y - s / 2, s, s);
        }
        ctx.globalAlpha = 1;
      }
    };

    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
    };
  }, [isDark, graph]);

  return (
    <div ref={wrapRef} className={`pointer-events-none ${className}`} aria-hidden="true">
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
    </div>
  );
}
