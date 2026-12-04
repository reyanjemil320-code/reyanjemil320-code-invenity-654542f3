import { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import { BULB_ART as bulbUrl } from "@/assets/bulb-art";
import { BULB_NODES, BULB_EDGES } from "@/assets/bulb-graph";
import { useTheme } from "@/components/theme-provider";

/**
 * The INVENITY emblem as a living heart of neurons: light pulses travel
 * from node to node along the exact filaments of the artwork (graph
 * pre-extracted into bulb-graph.ts), synapses flash when a signal
 * arrives, and clicking the bulb flips light/dark mode.
 *
 * Performance notes (this hero canvas used to eat RAM):
 *  - every glow is a pre-rendered sprite blitted with drawImage, so the
 *    frame loop allocates ZERO gradients (the old build created ~120
 *    gradient objects per frame and the GC could never keep up);
 *  - the static web (glass glow + filament passes + node blooms) lives
 *    on an offscreen layer redrawn only on resize / theme change;
 *  - the whole loop pauses when the emblem scrolls out of view.
 */
export function NeuronBulb() {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const { resolvedTheme, setTheme } = useTheme();
  const isDark = resolvedTheme === "dark";
  // artwork underlay: only shown while it loads cleanly; on a 404 the
  // canvas-rendered heart carries the emblem on its own
  const [artOk, setArtOk] = useState(!!bulbUrl);
  // when the artwork is on screen the canvas must NOT re-draw the web -
  // the img already carries the filaments, and painting them twice (with
  // the img breathing on top of a static canvas) read as a doubled image
  const showArt = !!bulbUrl && artOk;

  const adj = useMemo(() => {
    const a: number[][] = BULB_NODES.map(() => []);
    BULB_EDGES.forEach(([i, j], ei) => {
      a[i].push(ei);
      a[j].push(ei);
    });
    return a;
  }, []);

  const toggleTheme = () => setTheme(isDark ? "light" : "dark");

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let raf = 0;
    let visible = true;
    let W = 0;
    let H = 0;
    let dpr = 1;
    let pts: { x: number; y: number }[] = [];

    type Pulse = { e: number; t: number; len: number; speed: number; from: number };
    const pulses: Pulse[] = [];
    const flashes = BULB_NODES.map(() => 0);
    const phase = BULB_NODES.map(() => Math.random() * Math.PI * 2);
    const twinkle = BULB_NODES.map(() => 0.6 + Math.random() * 0.9);

    const MIN_PULSES = 6;
    const MAX_PULSES = 10;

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
        [0, `rgba(${coreGold},0.75)`],
        [1, `rgba(${trailGold},0)`],
      ]);
      headSprite = makeSprite(14, [
        [0, `rgba(${coreGold},0.95)`],
        [0.4, `rgba(${trailGold},${isDark ? 0.75 : 0.85})`],
        [1, `rgba(${trailGold},0)`],
      ]);
      flashSprite = makeSprite(48, [
        [0, `rgba(${coreGold},0.55)`],
        [0.5, `rgba(${trailGold},0.30)`],
        [1, `rgba(${trailGold},0)`],
      ]);
    };

    const buildStaticLayer = () => {
      if (showArt) {
        // the artwork img owns the static web; the canvas only adds motion
        staticLayer = null;
        return;
      }
      const trailGold = isDark ? "245,197,66" : "178,124,10";
      staticLayer = document.createElement("canvas");
      staticLayer.width = Math.max(1, Math.round(W * dpr));
      staticLayer.height = Math.max(1, Math.round(H * dpr));
      const g = staticLayer.getContext("2d");
      if (!g) return;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);

      // faint warm glass glow behind the filaments (the heart's breath)
      const glass = g.createRadialGradient(W / 2, H * 0.42, 0, W / 2, H * 0.42, Math.max(W, H) * 0.46);
      glass.addColorStop(0, `rgba(${trailGold},${isDark ? 0.07 : 0.12})`);
      glass.addColorStop(1, `rgba(${trailGold},0)`);
      g.fillStyle = glass;
      g.fillRect(0, 0, W, H);

      g.lineCap = "round";
      if (isDark) {
        // soft wide underlay pass
        g.strokeStyle = `rgba(${trailGold},0.10)`;
        g.lineWidth = 7;
        for (const [i, j] of BULB_EDGES) {
          g.beginPath();
          g.moveTo(pts[i].x, pts[i].y);
          g.lineTo(pts[j].x, pts[j].y);
          g.stroke();
        }
      }
      // main filaments
      g.strokeStyle = `rgba(${trailGold},${isDark ? 0.42 : 0.62})`;
      g.lineWidth = isDark ? 1.9 : 1.7;
      for (const [i, j] of BULB_EDGES) {
        g.beginPath();
        g.moveTo(pts[i].x, pts[i].y);
        g.lineTo(pts[j].x, pts[j].y);
        g.stroke();
      }
      // node cores with the bloom sprite
      if (bloomSprite) {
        for (const p of pts) g.drawImage(bloomSprite, p.x - 7, p.y - 7, 14, 14);
      }
    };

    const resize = () => {
      const rect = wrap.getBoundingClientRect();
      dpr = Math.min(1.5, window.devicePixelRatio || 1);
      W = rect.width;
      H = rect.height;
      canvas.width = Math.max(1, Math.round(W * dpr));
      canvas.height = Math.max(1, Math.round(H * dpr));
      pts = BULB_NODES.map(([nx, ny]) => ({ x: nx * W, y: ny * H }));
      buildSprites();
      buildStaticLayer();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);

    // pause the whole loop whenever the emblem leaves the viewport
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
    });
    io.observe(wrap);

    const edgeNodes = (e: number, dir: 0 | 1): [number, number] => {
      const [i, j] = BULB_EDGES[e];
      return dir === 0 ? [i, j] : [j, i];
    };

    const spawnPulse = (e?: number, dir: 0 | 1 = Math.random() < 0.5 ? 0 : 1, from = -1) => {
      if (pulses.length >= MAX_PULSES) return;
      const ei = e ?? Math.floor(Math.random() * BULB_EDGES.length);
      const [a, b] = edgeNodes(ei, dir);
      const len = Math.hypot(pts[a].x - pts[b].x, pts[a].y - pts[b].y) || 1;
      pulses.push({ e: ei, t: 0, len, speed: 95 + Math.random() * 85, from: from >= 0 ? from : a });
    };

    for (let k = 0; k < MIN_PULSES; k++) spawnPulse();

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

      // --- update ---
      spawnAcc += dt;
      if (spawnAcc > 0.5) {
        spawnAcc = 0;
        if (pulses.length < MIN_PULSES) spawnPulse();
      }
      for (let p = pulses.length - 1; p >= 0; p--) {
        const pu = pulses[p];
        pu.t += (pu.speed / pu.len) * dt;
        if (pu.t >= 1) {
          const [x, y] = BULB_EDGES[pu.e];
          const arrived = pu.from === x ? y : x;
          flashes[arrived] = 1;
          // hop to a neighbouring filament most of the time - light keeps wandering
          const outs = adj[arrived].filter((e2) => e2 !== pu.e);
          if (outs.length > 0 && Math.random() < 0.8) {
            const next = outs[Math.floor(Math.random() * outs.length)];
            const [ni] = BULB_EDGES[next];
            const dir: 0 | 1 = ni === arrived ? 0 : 1;
            pulses.splice(p, 1);
            spawnPulse(next, dir, arrived);
          } else {
            pulses.splice(p, 1);
          }
        }
      }
      for (let i = 0; i < flashes.length; i++) {
        if (flashes[i] > 0.01) flashes[i] *= Math.exp(-dt * 3.4);
        else flashes[i] = 0;
      }

      // --- draw ---
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.globalCompositeOperation = isDark ? "lighter" : "source-over";
      ctx.lineCap = "round";

      const trailGold = isDark ? "245,197,66" : "178,124,10";

      // static web in one blit
      if (staticLayer) ctx.drawImage(staticLayer, 0, 0, W, H);

      // idle twinkle on every synapse (two alpha batches to limit style churn)
      for (let i = 0; i < pts.length; i++) {
        const a = (isDark ? 0.16 : 0.30) + 0.12 * Math.sin(time * 1.4 * twinkle[i] + phase[i]);
        ctx.fillStyle = `rgba(${trailGold},${a.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(pts[i].x, pts[i].y, 1.5 + 0.7 * flashes[i], 0, Math.PI * 2);
        ctx.fill();
      }

      // travelling light pulses with comet trails (solid strokes + sprite head)
      for (const pu of pulses) {
        const [a, b] = edgeNodes(pu.e, 0);
        const P0 = pts[a];
        const P1 = pts[b];
        const hx = P0.x + (P1.x - P0.x) * pu.t;
        const hy = P0.y + (P1.y - P0.y) * pu.t;
        const t0 = Math.max(0, pu.t - 0.38);
        const tx = P0.x + (P1.x - P0.x) * t0;
        const ty = P0.y + (P1.y - P0.y) * t0;

        if (isDark) {
          ctx.strokeStyle = `rgba(${trailGold},0.22)`;
          ctx.lineWidth = 6;
          ctx.beginPath();
          ctx.moveTo(tx, ty);
          ctx.lineTo(hx, hy);
          ctx.stroke();
        }
        ctx.strokeStyle = `rgba(${trailGold},${isDark ? 0.75 : 0.85})`;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(hx, hy);
        ctx.stroke();

        if (headSprite) ctx.drawImage(headSprite, hx - 7, hy - 7, 14, 14);
      }

      // synapse flashes when a signal arrives
      if (flashSprite) {
        for (let i = 0; i < pts.length; i++) {
          const f = flashes[i];
          if (f <= 0.015) continue;
          const s = 16 + 14 * f;
          ctx.globalAlpha = Math.min(1, f * 1.4);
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
  }, [isDark, adj, showArt]);

  return (
    <div className="relative w-full max-w-[340px] sm:max-w-[380px]">
      {/* the breathing motion lives on the shared wrapper so the artwork and
          the signal canvas bob as ONE unit - the pulses stay glued to the
          filaments instead of drifting off them (that drift read as double) */}
      <motion.div
        ref={wrapRef}
        className="relative mx-auto aspect-[380/512] w-full"
        animate={{ y: [0, -10, 0] }}
        transition={{ duration: 7, repeat: Infinity, ease: "easeInOut" }}
      >
        {/* ambient glow behind the emblem */}
        <div className="animate-invenity-pulse absolute -inset-6 rounded-full bg-glow-radial blur-2xl" aria-hidden="true" />

        {/* the emblem artwork - generated SVG; hides itself cleanly when
            missing so the canvas heart takes over */}
        {showArt && (
          <img
            src={bulbUrl}
            alt="Invenity golden neural-network heart"
            draggable={false}
            onError={() => setArtOk(false)}
            className="absolute inset-0 h-full w-full select-none object-contain"
          />
        )}

        {/* neuron signal layer */}
        <canvas
          ref={canvasRef}
          className="pointer-events-none absolute inset-0 h-full w-full"
          aria-hidden="true"
        />
      </motion.div>

      {/* click the heart to flip light/dark - same switch as the navbar */}
      <motion.button
        type="button"
        aria-label="Toggle light and dark mode"
        aria-pressed={!isDark}
        title="Click to flip the lights"
        data-cursor="Flip the lights"
        onClick={toggleTheme}
        className="absolute inset-0 z-10 cursor-pointer rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent/70"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.9, delay: 0.35 }}
      />
    </div>
  );
}
