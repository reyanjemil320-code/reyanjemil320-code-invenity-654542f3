import { useEffect, useRef, useState } from "react";

/**
 * Global cursor companion - a small gold dot with a lerp-smoothed pill label
 * that appears when hovering any element carrying a `data-cursor` attribute
 * (e.g. data-cursor="Open video"). Mirrors the "VISIT WEBSITE" floating
 * cursor label from the reference animation.
 *
 * - Native cursor is kept; the pill is an additive hint.
 * - Automatically disabled on touch devices and for reduced-motion users.
 */
export default function CursorFollower() {
  const dotRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLDivElement>(null);
  const [label, setLabel] = useState<string | null>(null);
  const labelRef = useRef<string | null>(null);

  useEffect(() => {
    const coarse = window.matchMedia("(pointer: coarse)").matches;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (coarse || reduced) return;

    const target = { x: -100, y: -100 };
    const dot = { x: -100, y: -100 };
    const pill = { x: -100, y: -100 };
    let raf = 0;

    const onMove = (e: MouseEvent) => {
      target.x = e.clientX;
      target.y = e.clientY;
    };

    const onOver = (e: MouseEvent) => {
      const el = (e.target as Element | null)?.closest?.("[data-cursor]") as HTMLElement | null;
      const next = el?.getAttribute("data-cursor") ?? null;
      if (next !== labelRef.current) {
        labelRef.current = next;
        setLabel(next);
      }
    };

    const tick = () => {
      raf = requestAnimationFrame(tick);
      dot.x += (target.x - dot.x) * 0.35;
      dot.y += (target.y - dot.y) * 0.35;
      pill.x += (target.x - pill.x) * 0.14;
      pill.y += (target.y - pill.y) * 0.14;

      if (dotRef.current) {
        dotRef.current.style.transform = `translate3d(${dot.x}px, ${dot.y}px, 0) translate(-50%, -50%) scale(${labelRef.current ? 0 : 1})`;
      }
      if (pillRef.current) {
        pillRef.current.style.transform = `translate3d(${pill.x + 18}px, ${pill.y + 18}px, 0)`;
        pillRef.current.style.opacity = labelRef.current ? "1" : "0";
      }
    };

    window.addEventListener("mousemove", onMove, { passive: true });
    document.addEventListener("mouseover", onOver, true);
    raf = requestAnimationFrame(tick);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseover", onOver, true);
      cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <>
      <div
        ref={dotRef}
        aria-hidden="true"
        className="pointer-events-none fixed left-0 top-0 z-[70] hidden h-2.5 w-2.5 rounded-full bg-accent shadow-[0_0_12px_hsl(42_96%_58%/0.8)] transition-[scale] duration-200 md:block"
      />
      <div
        ref={pillRef}
        aria-hidden="true"
        className="pointer-events-none fixed left-0 top-0 z-[70] hidden opacity-0 transition-opacity duration-200 md:block"
      >
        <div className="rounded-full border border-accent/60 bg-card/90 px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-accent shadow-[0_0_24px_-6px_hsl(42_96%_58%/0.5)] backdrop-blur-md">
          {label ?? ""}
        </div>
      </div>
    </>
  );
}
