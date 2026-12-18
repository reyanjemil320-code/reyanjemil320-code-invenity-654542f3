import { useEffect, useRef } from "react";

export type DrawFn = (ctx: CanvasRenderingContext2D, t: number, w: number, h: number) => void;

/** Setup may return just a DrawFn, or a DrawFn plus a cleanup that runs before
 * re-setup (resize) and on unmount — use it to detach window listeners etc. */
export type SetupResult = DrawFn | { draw: DrawFn; cleanup?: () => void };

/**
 * Shared canvas boilerplate: DPR-aware sizing, RAF loop, resize observer,
 * automatic pause when the tab is hidden AND when the canvas scrolls out
 * of the viewport (off-screen canvases used to keep rendering full-screen
 * effects forever, which was the site's biggest memory hog). Motion stays
 * on everywhere per site owner - no reduced-motion freeze.
 */
export function useCanvas(
  setup: (w: number, h: number) => SetupResult,
  deps: unknown[] = [],
  pixelRatio = 1,
) {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, pixelRatio || 1);

    let draw: DrawFn | null = null;
    let cleanup: (() => void) | null = null;
    let w = 0;
    let h = 0;

    const resize = () => {
      const parent = canvas.parentElement;
      w = parent?.clientWidth || window.innerWidth;
      h = parent?.clientHeight || window.innerHeight;
      canvas.width = Math.max(1, Math.floor(w * dpr));
      canvas.height = Math.max(1, Math.floor(h * dpr));
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // tear down the previous setup first so re-init never accumulates listeners
      if (cleanup) {
        cleanup();
        cleanup = null;
      }
      const result = setup(w, h);
      if (typeof result === "function") {
        draw = result;
      } else {
        draw = result.draw;
        cleanup = result.cleanup ?? null;
      }
    };

    resize();
    const ro = new ResizeObserver(resize);
    if (canvas.parentElement) ro.observe(canvas.parentElement);

    // only paint while the canvas is actually on screen
    let visible = true;
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
    });
    io.observe(canvas);

    let raf = 0;
    const start = performance.now();
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      // skip the work entirely when hidden or scrolled away
      if (document.hidden || !visible) return;
      draw?.(ctx, (now - start) / 1000, w, h);
    };

    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      if (cleanup) cleanup();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return ref;
}

export const hexToRgb = (hex: string): [number, number, number] => {
  const v = hex.replace("#", "");
  const n = parseInt(v.length === 3 ? v.split("").map((c) => c + c).join("") : v, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

export const rgba = (hex: string, a: number) => {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
};
