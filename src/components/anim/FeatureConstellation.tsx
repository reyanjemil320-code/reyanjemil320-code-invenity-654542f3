import { useEffect, useMemo, useRef } from "react";
import { Rocket, Lightbulb, Brain, Users } from "lucide-react";
import { useTheme } from "@/components/theme-provider";

/**
 * The living constellation behind "Everything inventors need" - matched to
 * the owner's reference frame: a BRIGHT golden mesh, bold glowing nodes on
 * every junction, thicker luminous filaments, and floating icon satellites
 * (rocket / bulb / brain / network) drifting around the web.
 *
 * The SCROLL ANIMATION from the reference video: as you scroll into the
 * section, the golden web literally draws itself filament by filament,
 * each node POPS as its first filament lands, and the whole sky drifts on
 * a slow parallax against the page. Once complete, signal pulses roam the
 * web.
 *
 * Same RAM discipline as NeuronBulb:
 *  - every glow is a pre-rendered sprite blitted with drawImage - the
 *    frame loop allocates ZERO gradients;
 *  - the static web lives on an offscreen layer, rebuilt only when the
 *    scroll-progress bucket changes / on resize / theme change;
 *  - the loop sleeps the moment the section scrolls out of view;
 *  - DPR is capped low because this canvas is BIG (full section width).
 */

// the floating satellites - small icon cards like the reference frame
const SATELLITES = [
  { Icon: Rocket, pos: "left-[6%] top-[16%]", depth: 1.35, delay: "0s", dur: "7.5s" },
  { Icon: Lightbulb, pos: "right-[9%] top-[52%]", depth: 0.8, delay: "1.6s", dur: "8.5s" },
  { Icon: Brain, pos: "left-[11%] bottom-[14%]", depth: 1.0, delay: "3.1s", dur: "7s" },
  { Icon: Users, pos: "right-[16%] top-[9%]", depth: 1.15, delay: "0.8s", dur: "9.5s" },
];

export default function FeatureConstellation({ className = "" }: { className?: string }) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";

  // seeded graph so the constellation is identical on every visit
  const graph = useMemo(() => {
    let seed = 20261207;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };

    const pts: { x: number; y: number }[] = [];
    let guard = 0;
    while (pts.length < 30 && guard++ < 6000) {
      const x = 0.04 + rnd() * 0.92;
      const y = 0.05 + rnd() * 0.9;
      if (pts.every((p) => Math.hypot(p.x - x, p.y - y) > 0.125)) pts.push({ x, y });
    }

    // each node wired to its three nearest neighbours, deduped - a denser
    // web that reads like the reference's luminous mesh
    const edges: [number, number][] = [];
    const seen = new Set<string>();
    pts.forEach((p, i) => {
      pts
        .map((q, j) => ({ j, d: Math.hypot(q.x - p.x, q.y - p.y) }))
        .filter(({ j }) => j !== i)
        .sort((a, b) => a.d - b.d)
        .slice(0, 3)
        .forEach(({ j }) => {
          const key = i < j ? `${i}-${j}` : `${j}-${i}`;
          if (!seen.has(key)) {
            seen.add(key);
            edges.push([i, j]);
          }
        });
    });

    // deterministic drawing order: a sweep from the top-left corner to the
    // bottom-right, so scrolling feels like the sky is being inked in
    const order = edges
      .map((e, idx) => ({
        idx,
        key: Math.min(pts[e[0]].y, pts[e[1]].y) * 10 + (pts[e[0]].x + pts[e[1]].x) / 2,
      }))
      .sort((a, b) => a.key - b.key)
      .map((o) => edges[o.idx]);

    return { pts, edges: order };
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

    // ---- scroll state ----
    let progress = 0;
    let bucket = -1;          // quantised progress -> static layer rebuilds
    const BUCKETS = 44;
    let parallax = 0;         // px the canvas drifts against the page

    type Pulse = { e: number; t: number; len: number; speed: number };
    const pulses: Pulse[] = [];
    const flashes = NORM_PTS.map(() => 0);
    const inkedAt = NORM_PTS.map(() => -1);   // timestamp when the node popped
    const phase = NORM_PTS.map(() => Math.random() * Math.PI * 2);
    const twinkle = NORM_PTS.map(() => 0.6 + Math.random() * 0.9);
    const MAX_PULSES = 7;

    // first edge index that touches each node -> node pop timing
    const nodeAt = NORM_PTS.map(() => Number.POSITIVE_INFINITY);
    EDGES.forEach(([i, j], idx) => {
      nodeAt[i] = Math.min(nodeAt[i], idx);
      nodeAt[j] = Math.min(nodeAt[j], idx);
    });

    // ---- pre-rendered glow sprites (built once per resize) ----
    let bloomSprite: HTMLCanvasElement | null = null;
    let coreSprite: HTMLCanvasElement | null = null;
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
      const trailGold = isDark ? "245,197,66" : "168,116,8";
      const coreGold = isDark ? "255,236,170" : "255,243,205";
      // big soft halo - the reference's bold glow behind every node
      bloomSprite = makeSprite(64, [
        [0, `rgba(${coreGold},${isDark ? 0.55 : 0.4})`],
        [0.35, `rgba(${trailGold},${isDark ? 0.3 : 0.22})`],
        [1, `rgba(${trailGold},0)`],
      ]);
      // crisp bright core that sits on top of the halo
      coreSprite = makeSprite(24, [
        [0, `rgba(${isDark ? "255,248,225" : "255,247,214"},1)`],
        [0.45, `rgba(${coreGold},0.95)`],
        [1, `rgba(${trailGold},0)`],
      ]);
      headSprite = makeSprite(14, [
        [0, `rgba(${coreGold},0.95)`],
        [0.4, `rgba(${trailGold},${isDark ? 0.7 : 0.8})`],
        [1, `rgba(${trailGold},0)`],
      ]);
      flashSprite = makeSprite(64, [
        [0, `rgba(${coreGold},0.6)`],
        [0.5, `rgba(${trailGold},0.32)`],
        [1, `rgba(${trailGold},0)`],
      ]);
    };

    // the inked-in web, up to `p` (0..1) of the drawing order
    const buildStaticLayer = (p: number) => {
      const trailGold = isDark ? "245,197,66" : "168,116,8";
      staticLayer = document.createElement("canvas");
      staticLayer.width = Math.max(1, Math.round(W * dpr));
      staticLayer.height = Math.max(1, Math.round(H * dpr));
      const g = staticLayer.getContext("2d");
      if (!g) return;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);

      const total = EDGES.length;
      const shown = Math.round(total * p);

      g.lineCap = "round";
      // soft wide underlay pass - the glow the filaments sit in
      g.strokeStyle = `rgba(${trailGold},${isDark ? 0.16 : 0.1})`;
      g.lineWidth = isDark ? 9 : 7;
      for (let k = 0; k < shown; k++) {
        const [i, j] = EDGES[k];
        g.beginPath();
        g.moveTo(pts[i].x, pts[i].y);
        g.lineTo(pts[j].x, pts[j].y);
        g.stroke();
      }
      // main filaments - brighter and bolder than before
      g.strokeStyle = `rgba(${trailGold},${isDark ? 0.6 : 0.55})`;
      g.lineWidth = isDark ? 2.3 : 2.1;
      for (let k = 0; k < shown; k++) {
        const [i, j] = EDGES[k];
        g.beginPath();
        g.moveTo(pts[i].x, pts[i].y);
        g.lineTo(pts[j].x, pts[j].y);
        g.stroke();
      }
      // node halos - only where the web has reached
      if (bloomSprite) {
        for (let i = 0; i < pts.length; i++) {
          if (nodeAt[i] >= shown) continue;
          g.drawImage(bloomSprite, pts[i].x - 16, pts[i].y - 16, 32, 32);
        }
      }
    };

    const updateProgress = () => {
      const r = wrap.getBoundingClientRect();
      const vh = window.innerHeight || 1;
      progress = Math.min(1, Math.max(0, (vh - r.top) / (vh * 0.85)));
      parallax = Math.max(-42, Math.min(42, -r.top * 0.10));
      canvas.style.transform = `translate3d(0, ${parallax.toFixed(1)}px, 0)`;

      const b = Math.round(progress * BUCKETS);
      if (b !== bucket) {
        bucket = b;
        buildStaticLayer(progress);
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
      bucket = -1;
      updateProgress();
    };

    const reduced =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    resize();

    if (reduced) {
      // stillness honoured: one clean complete web, no loop, no scroll drive
      buildStaticLayer(1);
      const paint = () => {
        if (staticLayer) {
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(staticLayer, 0, 0, W, H);
          if (coreSprite) {
            for (let i = 0; i < pts.length; i++) {
              ctx.drawImage(coreSprite, pts[i].x - 5, pts[i].y - 5, 10, 10);
            }
          }
        }
      };
      paint();
      const ro = new ResizeObserver(() => {
        resize();
        buildStaticLayer(1);
        paint();
      });
      ro.observe(wrap);
      return () => ro.disconnect();
    }

    const ro = new ResizeObserver(resize);
    ro.observe(wrap);

    // scroll drives the ink; passive + rAF-throttled
    let scrollPending = false;
    const onScroll = () => {
      if (scrollPending || !visible) return;
      scrollPending = true;
      requestAnimationFrame(() => {
        scrollPending = false;
        updateProgress();
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });

    // sleep the whole loop whenever the section leaves the viewport
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) onScroll();
    });
    io.observe(wrap);

    const spawnPulse = () => {
      if (pulses.length >= MAX_PULSES) return;
      const e = Math.floor(Math.random() * EDGES.length);
      const [i, j] = EDGES[e];
      const len = Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y) || 1;
      pulses.push({ e, t: 0, len, speed: 70 + Math.random() * 70 });
    };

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

      const shown = Math.round(EDGES.length * progress);

      // record pop times so new nodes flash bright as their filament lands
      for (let i = 0; i < pts.length; i++) {
        if (nodeAt[i] < shown && inkedAt[i] < 0) inkedAt[i] = time;
        if (nodeAt[i] >= shown) inkedAt[i] = -1;
      }

      // pulses only once the sky is fully inked (they need complete filaments)
      spawnAcc += dt;
      if (progress >= 0.999 && spawnAcc > 0.7) {
        spawnAcc = 0;
        if (pulses.length < 4) spawnPulse();
      }
      if (progress >= 0.999) {
        for (let p = pulses.length - 1; p >= 0; p--) {
          const pu = pulses[p];
          pu.t += (pu.speed / pu.len) * dt;
          if (pu.t >= 1) {
            const [x] = EDGES[pu.e];
            flashes[x] = Math.max(flashes[x], 1);
            pulses.splice(p, 1);
          }
        }
      }
      for (let i = 0; i < flashes.length; i++) {
        if (flashes[i] > 0.01) flashes[i] *= Math.exp(-dt * 2.6);
        else flashes[i] = 0;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.globalCompositeOperation = isDark ? "lighter" : "source-over";
      ctx.lineCap = "round";

      const trailGold = isDark ? "245,197,66" : "168,116,8";

      if (staticLayer) ctx.drawImage(staticLayer, 0, 0, W, H);

      // the freshly-inking tip: the last few drawn filaments glow bright,
      // so scrolling visibly "lights" the web as it grows
      const tipFrom = Math.max(0, shown - 5);
      ctx.strokeStyle = `rgba(${trailGold},0.95)`;
      ctx.lineWidth = 2.8;
      for (let k = tipFrom; k < shown && k < EDGES.length; k++) {
        const [i, j] = EDGES[k];
        const age = (shown - k) / 6;
        ctx.globalAlpha = Math.max(0.3, 1 - age * 0.7);
        ctx.beginPath();
        ctx.moveTo(pts[i].x, pts[i].y);
        ctx.lineTo(pts[j].x, pts[j].y);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // THE NODES - bold glowing beads on every inked junction, exactly
      // like the reference frame: halo + bright core + gentle twinkle
      for (let i = 0; i < pts.length; i++) {
        if (nodeAt[i] >= shown) continue;
        const tw = 0.82 + 0.18 * Math.sin(time * 1.6 * twinkle[i] + phase[i]);
        const pop = inkedAt[i] >= 0 ? Math.min(1, (time - inkedAt[i]) / 0.45) : 1;
        const popKick = pop < 1 ? 1 + 0.9 * (1 - pop) : 1;
        const flash = flashes[i];
        const halo = (isDark ? 22 : 18) * tw * popKick * (1 + flash * 0.7);
        if (bloomSprite) {
          ctx.globalAlpha = Math.min(1, (isDark ? 0.85 : 0.75) * pop + flash * 0.4);
          ctx.drawImage(bloomSprite, pts[i].x - halo / 2, pts[i].y - halo / 2, halo, halo);
        }
        const core = (isDark ? 9 : 8) * tw * popKick;
        if (coreSprite) {
          ctx.globalAlpha = Math.min(1, (0.95 + flash * 0.5) * pop);
          ctx.drawImage(coreSprite, pts[i].x - core / 2, pts[i].y - core / 2, core, core);
        }
      }
      ctx.globalAlpha = 1;

      // travelling light pulses with comet trails (only when fully inked)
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
          ctx.strokeStyle = `rgba(${trailGold},0.22)`;
          ctx.lineWidth = 6;
          ctx.beginPath();
          ctx.moveTo(tx, ty);
          ctx.lineTo(hx, hy);
          ctx.stroke();
        }
        ctx.strokeStyle = `rgba(${trailGold},${isDark ? 0.75 : 0.8})`;
        ctx.lineWidth = 2.4;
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
          const s = 30 + 22 * f;
          ctx.globalAlpha = Math.min(1, f * 1.2);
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
      window.removeEventListener("scroll", onScroll);
    };
  }, [isDark, graph]);

  return (
    <div ref={wrapRef} className={`pointer-events-none ${className}`} aria-hidden="true">
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full will-change-transform" />

      {/* floating icon satellites - the little cards from the reference frame.
          Pure CSS float loops: no JS, no rAF, no RAM cost. */}
      <div className="sat-field absolute inset-0 hidden md:block" data-dark={isDark ? "1" : "0"}>
        {SATELLITES.map(({ Icon, pos, delay, dur }, i) => (
          <div
            key={i}
            className={`sat-chip absolute ${pos}`}
            style={{ animationDelay: delay, animationDuration: dur }}
          >
            <Icon className="h-5 w-5" strokeWidth={1.8} />
          </div>
        ))}
      </div>
    </div>
  );
}
