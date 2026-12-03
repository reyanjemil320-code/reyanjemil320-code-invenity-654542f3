import { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import { BULB_ART as bulbUrl } from "@/assets/bulb-art";
import { BULB_NODES, BULB_EDGES } from "@/assets/bulb-graph";
import { useTheme } from "@/components/theme-provider";

/**
 * The INVENITY emblem as a living neuron:
 * light pulses travel from node to node along the exact filaments of the
 * artwork (graph pre-extracted into bulb-graph.ts), synapses flash when a
 * signal arrives, and clicking the bulb toggles the light/dark theme.
 */
export function NeuronBulb() {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const { resolvedTheme, setTheme } = useTheme();
  const isDark = resolvedTheme === "dark";
  // artwork underlay: only shown while it loads cleanly; on a 404 the
  // canvas-rendered bulb carries the emblem on its own
  const [artOk, setArtOk] = useState(!!bulbUrl);

  const adj = useMemo(() => {
    const a: number[][] = BULB_NODES.map(() => []);
    BULB_EDGES.forEach(([i, j], ei) => {
      a[i].push(ei);
      a[j].push(ei);
    });
    return a;
  }, []);

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let raf = 0;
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
    const MAX_PULSES = 11;

    const resize = () => {
      const rect = wrap.getBoundingClientRect();
      dpr = Math.min(2, window.devicePixelRatio || 1);
      W = rect.width;
      H = rect.height;
      canvas.width = Math.max(1, Math.round(W * dpr));
      canvas.height = Math.max(1, Math.round(H * dpr));
      pts = BULB_NODES.map(([nx, ny]) => ({ x: nx * W, y: ny * H }));
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);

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

    if (!reduced) for (let k = 0; k < MIN_PULSES; k++) spawnPulse();

    let last = performance.now();
    let spawnAcc = 0;
    let time = 0;

    const frame = (now: number) => {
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

      const trailGold = isDark ? "245,197,66" : "193,128,0";
      const coreGold = isDark ? "255,236,170" : "255,243,205";
      const breathe = 0.85 + 0.15 * Math.sin(time * 0.9);

      // faint warm glass glow behind the filaments (the bulb's breath)
      const glass = ctx.createRadialGradient(W / 2, H * 0.42, 0, W / 2, H * 0.42, Math.max(W, H) * 0.46);
      glass.addColorStop(0, `rgba(${trailGold},${((isDark ? 0.07 : 0.12) * breathe).toFixed(3)})`);
      glass.addColorStop(1, `rgba(${trailGold},0)`);
      ctx.fillStyle = glass;
      ctx.fillRect(0, 0, W, H);

      // static golden filaments - the artwork's structure, always visible
      if (isDark) {
        ctx.strokeStyle = `rgba(${trailGold},${(0.1 * breathe).toFixed(3)})`;
        ctx.lineWidth = 7;
        for (const [i, j] of BULB_EDGES) {
          ctx.beginPath();
          ctx.moveTo(pts[i].x, pts[i].y);
          ctx.lineTo(pts[j].x, pts[j].y);
          ctx.stroke();
        }
      }
      ctx.strokeStyle = `rgba(${trailGold},${((isDark ? 0.4 : 0.6) * breathe).toFixed(3)})`;
      ctx.lineWidth = isDark ? 1.9 : 1.7;
      for (const [i, j] of BULB_EDGES) {
        ctx.beginPath();
        ctx.moveTo(pts[i].x, pts[i].y);
        ctx.lineTo(pts[j].x, pts[j].y);
        ctx.stroke();
      }

      // node cores with a soft bloom
      for (let i = 0; i < pts.length; i++) {
        const bloom = ctx.createRadialGradient(pts[i].x, pts[i].y, 0, pts[i].x, pts[i].y, 7);
        bloom.addColorStop(0, `rgba(${coreGold},${(0.7 * breathe).toFixed(3)})`);
        bloom.addColorStop(1, `rgba(${trailGold},0)`);
        ctx.fillStyle = bloom;
        ctx.beginPath();
        ctx.arc(pts[i].x, pts[i].y, 7, 0, Math.PI * 2);
        ctx.fill();
      }

      // idle twinkle on every synapse
      for (let i = 0; i < pts.length; i++) {
        const a = (isDark ? 0.16 : 0.30) + 0.12 * Math.sin(time * 1.4 * twinkle[i] + phase[i]);
        const r = 1.5 + 0.7 * flashes[i];
        ctx.fillStyle = `rgba(${trailGold},${a.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(pts[i].x, pts[i].y, r, 0, Math.PI * 2);
        ctx.fill();
      }

      // travelling light pulses with comet trails
      for (const pu of pulses) {
        const [a, b] = edgeNodes(pu.e, 0);
        const P0 = pts[a];
        const P1 = pts[b];
        const hx = P0.x + (P1.x - P0.x) * pu.t;
        const hy = P0.y + (P1.y - P0.y) * pu.t;
        const t0 = Math.max(0, pu.t - 0.38);
        const tx = P0.x + (P1.x - P0.x) * t0;
        const ty = P0.y + (P1.y - P0.y) * t0;

        const grad = ctx.createLinearGradient(tx, ty, hx, hy);
        grad.addColorStop(0, `rgba(${trailGold},0)`);
        grad.addColorStop(0.75, `rgba(${trailGold},${isDark ? 0.55 : 0.7})`);
        grad.addColorStop(1, `rgba(${trailGold},${isDark ? 0.9 : 0.95})`);

        if (isDark) {
          // soft outer glow pass
          ctx.strokeStyle = `rgba(${trailGold},0.22)`;
          ctx.lineWidth = 6;
          ctx.beginPath();
          ctx.moveTo(tx, ty);
          ctx.lineTo(hx, hy);
          ctx.stroke();
        }
        ctx.strokeStyle = grad;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(hx, hy);
        ctx.stroke();

        // bright head
        const hr = 4.6;
        const head = ctx.createRadialGradient(hx, hy, 0, hx, hy, hr);
        head.addColorStop(0, `rgba(${coreGold},0.95)`);
        head.addColorStop(0.4, `rgba(${trailGold},${isDark ? 0.75 : 0.85})`);
        head.addColorStop(1, `rgba(${trailGold},0)`);
        ctx.fillStyle = head;
        ctx.beginPath();
        ctx.arc(hx, hy, hr, 0, Math.PI * 2);
        ctx.fill();
      }

      // synapse flashes when a signal arrives
      for (let i = 0; i < pts.length; i++) {
        const f = flashes[i];
        if (f <= 0.015) continue;
        const r = 9 + 7 * f;
        const flash = ctx.createRadialGradient(pts[i].x, pts[i].y, 0, pts[i].x, pts[i].y, r);
        flash.addColorStop(0, `rgba(${coreGold},${(0.55 * f).toFixed(3)})`);
        flash.addColorStop(0.5, `rgba(${trailGold},${(0.3 * f).toFixed(3)})`);
        flash.addColorStop(1, `rgba(${trailGold},0)`);
        ctx.fillStyle = flash;
        ctx.beginPath();
        ctx.arc(pts[i].x, pts[i].y, r, 0, Math.PI * 2);
        ctx.fill();
      }

      raf = requestAnimationFrame(frame);
    };

    if (!reduced) raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [isDark, adj]);

  const toggleTheme = () => setTheme(isDark ? "light" : "dark");

  return (
    <div className="relative w-full max-w-[340px] sm:max-w-[380px]">
      <div ref={wrapRef} className="relative mx-auto aspect-[380/512] w-full">
        {/* ambient glow behind the emblem */}
        <div className="animate-invenity-pulse absolute -inset-6 rounded-full bg-glow-radial blur-2xl" aria-hidden="true" />

        {/* the emblem artwork - as data URI or public/ file; hides itself
            cleanly when missing so the canvas bulb takes over */}
        {!!bulbUrl && artOk && (
          <motion.img
            src={bulbUrl}
            alt="Invenity golden neural-network lightbulb"
            draggable={false}
            onError={() => setArtOk(false)}
            className="absolute inset-0 h-full w-full select-none object-contain"
            animate={{ y: [0, -10, 0] }}
            transition={{ duration: 7, repeat: Infinity, ease: "easeInOut" }}
          />
        )}

        {/* neuron signal layer */}
        <canvas
          ref={canvasRef}
          className="pointer-events-none absolute inset-0 h-full w-full"
          aria-hidden="true"
        />
      </div>

      {/* the bulb is the switch - click toggles light/dark */}
      <motion.button
        type="button"
        onClick={toggleTheme}
        aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
        title="Tap the bulb - switch theme"
        data-cursor={isDark ? "Lights on" : "Lights off"}
        className="absolute inset-0 z-10 cursor-pointer rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent/70"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.9, delay: 0.35 }}
      />
    </div>
  );
}
