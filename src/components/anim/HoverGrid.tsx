import { useEffect, useRef } from "react";
import { useTheme } from "@/components/theme-provider";

/**
 * HOVER EFFECT GRID - animation #7 from the reference video, recoloured
 * to Invenity gold: a quiet field of tiles that IGNITES under the pointer,
 * each tile flaring bright and decaying as the cursor sweeps across it.
 *
 * RAM discipline:
 *  - one small canvas, DPR capped at 1.25;
 *  - the rAF loop sleeps whenever the section is off-screen AND whenever
 *    the pointer has been still (decay queue empties to zero work);
 *  - no gradients allocated per frame - colours are precomputed strings;
 *  - touch devices get a static faint grid, no loop at all.
 */
export default function HoverGrid({ className = "" }: { className?: string }) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const CELL = 44;
    const GAP = 5;
    const reduced =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let W = 0;
    let H = 0;
    let cols = 0;
    let rows = 0;
    let dpr = 1;
    let heat: Float32Array = new Float32Array(0);

    const resize = () => {
      const rect = wrap.getBoundingClientRect();
      dpr = Math.min(1.25, window.devicePixelRatio || 1);
      W = Math.max(1, rect.width);
      H = Math.max(1, rect.height);
      canvas.width = Math.max(1, Math.round(W * dpr));
      canvas.height = Math.max(1, Math.round(H * dpr));
      cols = Math.ceil(W / (CELL + GAP));
      rows = Math.ceil(H / (CELL + GAP));
      heat = new Float32Array(cols * rows);
    };
    resize();

    const gold = () => (isDark ? "245,197,66" : "176,122,10");

    const draw = (decayOnly: boolean) => {
      const g = gold();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      const size = CELL + GAP;
      let live = 0;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const idx = r * cols + c;
          let v = heat[idx];
          if (v > 0.004) {
            heat[idx] = v * 0.955;
            v = heat[idx];
            live++;
          } else {
            heat[idx] = 0;
            v = 0;
          }
          if (v <= 0.004) continue;
          const x = c * size;
          const y = r * size;
          const a = isDark ? v * 0.62 : v * 0.42;
          ctx.fillStyle = `rgba(${g},${a.toFixed(3)})`;
          const inset = GAP / 2 + (1 - v) * 3;
          const s = CELL - inset * 2;
          const rad = 7;
          ctx.beginPath();
          // rounded rect without Path2D roundRect (older Safari safe)
          ctx.moveTo(x + inset + rad, y + inset);
          ctx.arcTo(x + inset + s, y + inset, x + inset + s, y + inset + s, rad);
          ctx.arcTo(x + inset + s, y + inset + s, x + inset, y + inset + s, rad);
          ctx.arcTo(x + inset, y + inset + s, x + inset, y + inset, rad);
          ctx.arcTo(x + inset, y + inset, x + inset + s, y + inset, rad);
          ctx.closePath();
          ctx.fill();
          // bright core on the hottest tiles
          if (v > 0.55) {
            ctx.fillStyle = `rgba(255,236,170,${(v * 0.5).toFixed(3)})`;
            ctx.fill();
          }
        }
      }
      return live;
    };

    if (reduced) {
      // stillness honoured: one faint static grid, no loop
      const paintStatic = () => {
        const g = gold();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, W, H);
        ctx.fillStyle = `rgba(${g},${isDark ? 0.05 : 0.06})`;
        const size = CELL + GAP;
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            ctx.fillRect(c * size, r * size, CELL, CELL);
          }
        }
      };
      paintStatic();
      const ro = new ResizeObserver(() => {
        resize();
        paintStatic();
      });
      ro.observe(wrap);
      return () => ro.disconnect();
    }

    // pointer tracking - heat splashes in a small radius around the cursor.
    // Listened on window because this layer sits BEHIND the section content
    // with pointer-events disabled - events must not be stolen from links.
    let raf = 0;
    let running = false;
    let lastMove = 0;
    let visible = true;

    const ensureLoop = () => {
      if (running || !visible) return;
      running = true;
      const tick = () => {
        raf = requestAnimationFrame(tick);
        const live = draw(true);
        if (live === 0 && performance.now() - lastMove > 1600) {
          running = false;
          cancelAnimationFrame(raf);
          raf = 0;
        }
      };
      raf = requestAnimationFrame(tick);
    };

    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (!visible && running) {
        running = false;
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
      }
    });
    io.observe(wrap);

    const onMove = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const rect = wrap.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      // only react while the pointer is actually over this section
      if (py < -40 || py > rect.height + 40 || px < -40 || px > rect.width + 40) return;
      lastMove = performance.now();
      const size = CELL + GAP;
      const cc = Math.floor(px / size);
      const cr = Math.floor(py / size);
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const r = cr + dr;
          const c = cc + dc;
          if (r < 0 || c < 0 || r >= rows || c >= cols) continue;
          const dist = Math.hypot(dc, dr);
          const splash = dist === 0 ? 1 : 0.55 - dist * 0.18;
          const idx = r * cols + c;
          heat[idx] = Math.max(heat[idx], splash);
        }
      }
      ensureLoop();
    };
    window.addEventListener("pointermove", onMove, { passive: true });

    const ro = new ResizeObserver(() => {
      resize();
      draw(true);
    });
    ro.observe(wrap);

    return () => {
      window.removeEventListener("pointermove", onMove);
      io.disconnect();
      ro.disconnect();
      if (raf) cancelAnimationFrame(raf);
    };
  }, [isDark]);

  return (
    <div
      ref={wrapRef}
      aria-hidden="true"
      className={`pointer-events-none ${className}`}
    >
      <canvas
        ref={canvasRef}
        className="absolute inset-0 h-full w-full"
      />
    </div>
  );
}
