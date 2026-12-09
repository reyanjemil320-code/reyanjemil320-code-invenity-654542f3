import { useEffect, useRef, useState, type ReactNode } from "react";
import { motion, useScroll, useTransform } from "framer-motion";

interface ScrollPinProps {
  children: ReactNode;
  className?: string;
  /** Caption shown above the progress bar (optional). */
  label?: string;
}

/**
 * Pinned horizontal storytelling - the signature scroll-jack from the
 * reference video. The section pins to the viewport while a track of
 * panels slides horizontally, driven by vertical scroll. A thin gold
 * progress bar tracks completion.
 *
 * Wrap any number of panels: <ScrollPin label="How it works">...panels...</ScrollPin>
 */
export default function ScrollPin({ children, className = "", label }: ScrollPinProps) {
  const outer = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const [shift, setShift] = useState(0);

  // Measure how far the track overflows the viewport; that distance becomes
  // the pinned scroll length (outer height = 100vh + overflow).
  useEffect(() => {
    const measure = () => {
      const t = track.current;
      if (!t) return;
      const overflow = t.scrollWidth - window.innerWidth + 48;
      setShift(Math.max(0, overflow));
    };
    measure();
    const t1 = window.setTimeout(measure, 600); // after fonts settle
    window.addEventListener("resize", measure);
    return () => {
      window.clearTimeout(t1);
      window.removeEventListener("resize", measure);
    };
  }, [children]);

  const { scrollYProgress } = useScroll({
    target: outer,
    offset: ["start start", "end end"],
  });
  const x = useTransform(scrollYProgress, [0, 1], [0, -shift]);

  return (
    <div ref={outer} style={{ height: `calc(100vh + ${shift}px)` }} className={`relative ${className}`}>
      <div className="sticky top-0 flex h-screen flex-col justify-center overflow-hidden">
        <motion.div
          ref={track}
          style={{ x }}
          className="flex w-max items-stretch gap-6 px-6 will-change-transform md:gap-10 md:px-12"
        >
          {children}
        </motion.div>

        {/* The vid's caption: right-aligned amber line sitting on its own
            amber underline, with the underline doubling as the progress bar. */}
        <div className="pointer-events-none absolute bottom-10 right-6 flex flex-col items-end gap-2 md:right-12">
          {label && (
            <span className="text-right text-[11px] font-semibold uppercase tracking-[0.2em] gold-text">
              {label}
            </span>
          )}
          <div className="h-0.5 w-56 overflow-hidden rounded-full bg-border/60">
            <motion.div style={{ scaleX: scrollYProgress }} className="h-full w-full origin-left bg-gradient-to-r from-accent to-[#FFE29A]" />
          </div>
        </div>
      </div>
    </div>
  );
}

/** One full-height panel inside a ScrollPin track. */
export function ScrollPinPanel({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={`flex h-[68vh] w-[82vw] flex-col justify-center rounded-3xl border border-border/60 bg-card/80 p-8 backdrop-blur-xl elegant-shadow sm:w-[58vw] md:h-[62vh] md:w-[42vw] md:p-10 lg:w-[34vw] ${className}`}
    >
      {children}
    </div>
  );
}
