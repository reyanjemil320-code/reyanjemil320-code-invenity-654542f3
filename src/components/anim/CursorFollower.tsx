import { useEffect, useRef, useState } from "react";

/**
 * Global cursor companion - a small gold ring with a lerp-smoothed word
 * bubble. Every interactive element on the site lights the bubble up with
 * a word: an explicit `data-cursor` label wins ("Explore Invenity"), and
 * otherwise the element's own text (or aria-label) becomes the label, so
 * every link, button and field across the whole site gets its own word.
 *
 * - Native cursor is kept; the bubble is an additive hint.
 * - Nothing shows until the pointer actually moves, and everything hides
 *   the moment it leaves the window - no orphaned pill parked in a corner.
 * - Disabled on touch devices only - the motion stays on everywhere.
 */
export default function CursorFollower() {
  const dotRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLDivElement>(null);
  const [label, setLabel] = useState<string | null>(null);
  const labelRef = useRef<string | null>(null);
  const startedRef = useRef(false);

  useEffect(() => {
    if (window.matchMedia("(pointer: coarse)").matches) return;

    const target = { x: -100, y: -100 };
    const dot = { x: -100, y: -100 };
    const pill = { x: -100, y: -100 };
    let raf = 0;

    const onMove = (e: MouseEvent) => {
      target.x = e.clientX;
      target.y = e.clientY;
      startedRef.current = true;
    };

    // pointer left the window: park everything offscreen and drop the label
    const onLeaveWindow = () => {
      startedRef.current = false;
      target.x = -100;
      target.y = -100;
      dot.x = -100;
      dot.y = -100;
      pill.x = -100;
      pill.y = -100;
      if (labelRef.current) {
        labelRef.current = null;
        setLabel(null);
      }
    };

    const trim = (text: string) => {
      const clean = text.trim().replace(/\s+/g, " ");
      if (!clean) return null;
      return clean.length > 28 ? `${clean.slice(0, 28).trimEnd()}\u2026` : clean;
    };

    const autoLabel = (el: Element): string | null => {
      const tag = el.tagName.toLowerCase();
      if (tag === "input") {
        const type = (el as HTMLInputElement).type;
        if (type === "checkbox" || type === "radio") return "Turn me on";
        if (type === "file") return "Pick a file";
        const ph = (el as HTMLInputElement).placeholder;
        return trim(ph ?? "") ?? "Type here";
      }
      if (tag === "textarea") {
        const ph = (el as HTMLTextAreaElement).placeholder;
        return trim(ph ?? "") ?? "Write it down";
      }
      if (tag === "select") return "Pick one";
      if (tag === "a" || tag === "button" || el.getAttribute("role") === "button" || el.getAttribute("role") === "link") {
        return trim(el.textContent ?? "") ?? trim(el.getAttribute("aria-label") ?? "") ?? "Explore";
      }
      return null;
    };

    const onOver = (e: MouseEvent) => {
      if (!startedRef.current) return;
      const t = e.target as Element | null;
      if (!t?.closest) return;
      const explicit = t.closest("[data-cursor]") as HTMLElement | null;
      const attr = explicit?.getAttribute("data-cursor");
      const interactive = t.closest("a,button,input,textarea,select,[role='button'],[role='link']");
      const next = (attr && attr.trim()) || (interactive ? autoLabel(interactive) : null);
      if (next !== labelRef.current) {
        labelRef.current = next;
        setLabel(next);
      }
    };

    const tick = () => {
      raf = requestAnimationFrame(tick);
      // no point lerping while the tab is buried
      if (document.hidden) return;
      dot.x += (target.x - dot.x) * 0.35;
      dot.y += (target.y - dot.y) * 0.35;
      pill.x += (target.x - pill.x) * 0.16;
      pill.y += (target.y - pill.y) * 0.16;

      if (dotRef.current) {
        dotRef.current.style.transform = `translate3d(${dot.x}px, ${dot.y}px, 0) translate(-50%, -50%) scale(${labelRef.current ? 0 : 1})`;
        dotRef.current.style.opacity = startedRef.current ? "1" : "0";
      }
      if (pillRef.current) {
        pillRef.current.style.transform = `translate3d(${pill.x + 20}px, ${pill.y + 20}px, 0)`;
        pillRef.current.style.opacity = startedRef.current && labelRef.current ? "1" : "0";
        pillRef.current.style.scale = startedRef.current && labelRef.current ? "1" : "0.6";
      }
    };

    window.addEventListener("mousemove", onMove, { passive: true });
    document.addEventListener("mouseover", onOver, true);
    document.documentElement.addEventListener("mouseleave", onLeaveWindow);
    raf = requestAnimationFrame(tick);
    return () => {
      window.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseover", onOver, true);
      document.documentElement.removeEventListener("mouseleave", onLeaveWindow);
      cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <>
      <div
        ref={dotRef}
        aria-hidden="true"
        className="pointer-events-none fixed left-0 top-0 z-[80] hidden h-3 w-3 rounded-full border-2 border-accent bg-accent/30 shadow-[0_0_14px_hsl(42_96%_58%/0.8)] opacity-0 transition-[scale] duration-200 md:block"
      />
      <div
        ref={pillRef}
        aria-hidden="true"
        className="pointer-events-none fixed left-0 top-0 z-[80] hidden opacity-0 transition-[opacity,scale] duration-200 md:block"
      >
        <div className="whitespace-nowrap rounded-full border border-accent/70 bg-card/95 px-4 py-2 text-[11px] font-bold uppercase tracking-[0.16em] text-accent shadow-[0_0_28px_-4px_hsl(42_96%_58%/0.65)] backdrop-blur-md">
          {label ?? ""}
        </div>
      </div>
    </>
  );
}
