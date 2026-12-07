import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { BULB_NODES, BULB_EDGES } from "@/assets/bulb-graph";
import { useTheme } from "@/components/theme-provider";

/**
 * The preloader - animation #6 from the reference video, in Invenity's own
 * language: the golden bulb constellation draws itself filament by
 * filament while INVENITY rises letter by letter, then the whole curtain
 * sweeps up and hands the stage to the hero.
 *
 * RAM discipline: unmounts completely the moment it is done, sessionStorage
 * keeps it to one appearance per visit, and prefers-reduced-motion skips
 * straight to a short fade.
 */

const SESSION_KEY = "invenity-booted";
const W = 380;
const H = 512;

export default function Preloader({ onDone }: { onDone: () => void }) {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";
  const [gone, setGone] = useState(false);
  // keep the latest callback WITHOUT re-arming the boot sequence when the
  // parent re-renders with a fresh inline handler (the old deps array re-ran
  // this effect on every parent render, which re-added the iv-booting scroll
  // lock long after the curtain was gone - the "page randomly stuck" bug)
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  // already booted this session -> render nothing, hero starts at once
  const [skip] = useState(() => {
    try {
      return sessionStorage.getItem(SESSION_KEY) === "1";
    } catch {
      return false;
    }
  });

  // one-shot boot sequence: keyed to nothing, so no parent re-render can
  // cancel the timer, re-add the class or restart the curtain
  useEffect(() => {
    if (skip) {
      doneRef.current();
      return;
    }
    document.documentElement.classList.add("iv-booting");
    const reduced =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const hold = reduced ? 350 : 2150;
    const t = window.setTimeout(() => {
      try {
        sessionStorage.setItem(SESSION_KEY, "1");
      } catch {
        /* private mode - just run it every load */
      }
      setGone(true);
      document.documentElement.classList.remove("iv-booting");
      doneRef.current();
    }, hold);
    return () => {
      window.clearTimeout(t);
      document.documentElement.classList.remove("iv-booting");
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (skip) return null;

  const gold = isDark ? "#F5C242" : "#B27C0A";
  const core = isDark ? "#FFF3D0" : "#7A5508";

  return (
    <AnimatePresence>
      {!gone && (
        <motion.div
          key="preloader"
          className="fixed inset-0 z-[100] flex items-center justify-center bg-[hsl(231_43%_5%)]"
          exit={{ y: "-100%" }}
          transition={{ duration: 0.7, ease: [0.76, 0, 0.24, 1] }}
          aria-hidden="true"
        >
          {/* faint ambient glow */}
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_42%,hsl(42_96%_58%/0.10),transparent_65%)]" />

          <div className="relative flex flex-col items-center">
            {/* the bulb constellation drawing itself */}
            <svg
              viewBox={`0 0 ${W} ${H}`}
              className="h-44 w-auto sm:h-52"
              fill="none"
              style={{ overflow: "visible" }}
            >
              {BULB_EDGES.map(([a, b], i) => {
                const [ax, ay] = BULB_NODES[a];
                const [bx, by] = BULB_NODES[b];
                const delay = 0.15 + (i / BULB_EDGES.length) * 1.15;
                return (
                  <motion.line
                    key={`e${i}`}
                    x1={ax * W}
                    y1={ay * H}
                    x2={bx * W}
                    y2={by * H}
                    stroke={gold}
                    strokeWidth={2.6}
                    strokeLinecap="round"
                    pathLength={1}
                    strokeDasharray={1}
                    initial={{ strokeDashoffset: 1, opacity: 0 }}
                    animate={{ strokeDashoffset: 0, opacity: 0.9 }}
                    transition={{ duration: 0.55, delay, ease: "easeOut" }}
                  />
                );
              })}
              {BULB_NODES.map(([x, y], i) => {
                const delay = 0.3 + (i / BULB_NODES.length) * 1.3;
                return (
                  <motion.circle
                    key={`n${i}`}
                    cx={x * W}
                    cy={y * H}
                    fill={core}
                    initial={{ r: 0, opacity: 0 }}
                    animate={{ r: 4, opacity: 1 }}
                    transition={{ duration: 0.35, delay, ease: "backOut" }}
                  />
                );
              })}
            </svg>

            {/* the wordmark rising */}
            <div className="mt-8 flex overflow-hidden text-2xl font-bold tracking-[0.35em] sm:text-3xl">
              {"INVENITY".split("").map((ch, i) => (
                <motion.span
                  key={i}
                  className={i < 4 ? "text-[hsl(213_38%_96%)]" : "gold-text"}
                  initial={{ y: 26, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  transition={{ duration: 0.5, delay: 1.25 + i * 0.05, ease: [0.22, 1, 0.36, 1] }}
                >
                  {ch}
                </motion.span>
              ))}
            </div>

            {/* the gold progress hairline */}
            <div className="mt-6 h-px w-48 overflow-hidden rounded-full bg-white/10">
              <motion.div
                className="h-full w-full origin-left bg-gradient-to-r from-[#B27C0A] via-[#F5C242] to-[#FFE29A]"
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: 1.9, ease: "easeInOut" }}
              />
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
