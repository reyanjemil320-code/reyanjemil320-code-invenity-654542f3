import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import {
  AnimatePresence,
  motion,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
} from "framer-motion";
import { Link } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { fetchSlides, type DeckSlide } from "@/lib/api";
import { shotShowcase } from "@/assets/deck/shotShowcase";
import { shotConnect } from "@/assets/deck/shotConnect";
import { shotFeedback } from "@/assets/deck/shotFeedback";
import { shotPrototype } from "@/assets/deck/shotPrototype";

export type DeckPreviewKind = "showcase" | "connect" | "feedback" | "prototype";

export interface DeckItem {
  icon: LucideIcon;
  title: string;
  desc: string;
  cursor: string;
  to: string;
  tag: string;
  preview: DeckPreviewKind;
}

interface FeatureDeckProps {
  items: DeckItem[];
  heading: ReactNode;
  sub: string;
}

/* ------------------------------------------------------------------ */
/* The live preview - the REAL images of the REAL Invenity website.    */
/* Each screenshot is paired with its sentence, and the sentence lives  */
/* INSIDE the animation: it is printed over the image as part of the    */
/* slide, not as a separate list above. The deck runs itself - an       */
/* automatic cycle fades through the slides with a slow Ken Burns       */
/* drift - no scrolling and no hovering needed to see it. Pointing at  */
/* the card pauses the show; the dots pick a slide by hand.            */
/* ------------------------------------------------------------------ */

const CYCLE_MS = 4500;

const SCREENSHOTS: Record<DeckPreviewKind, string> = {
  showcase: shotShowcase,
  connect: shotConnect,
  feedback: shotFeedback,
  prototype: shotPrototype,
};

export default function FeatureDeck({ items, heading, sub }: FeatureDeckProps) {
  const reduced = useReducedMotion();
  const sectionRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  // true while the visitor is pointing at the card - the auto-show pauses
  const [paused, setPaused] = useState(false);
  // admin-managed slides loaded from the API (null = the built-in defaults)
  const [customSlides, setCustomSlides] = useState<DeckSlide[] | null>(null);

  // The admin can replace the live preview from the dashboard; until those
  // arrive (or when none are set) the deck runs on the built-in slides.
  useEffect(() => {
    let cancelled = false;
    fetchSlides()
      .then((slides) => {
        if (!cancelled && slides && slides.length > 0) setCustomSlides(slides);
      })
      .catch(() => {
        /* the built-in preview is a fine fallback */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const slides: DeckSlide[] = useMemo(() => {
    if (customSlides && customSlides.length > 0) return customSlides;
    return items.map((item) => ({
      image: SCREENSHOTS[item.preview] ?? shotShowcase,
      title: item.title,
      desc: item.desc,
      tag: item.tag,
      to: item.to,
    }));
  }, [customSlides, items]);

  const total = slides.length;
  const current = slides[active] ?? slides[0];

  // The auto-show - the deck walks itself, one slide at a time, whether or
  // not anything is being hovered or scrolled. Pointing pauses it.
  useEffect(() => {
    if (paused || total <= 1) return;
    const timer = window.setInterval(() => {
      setActive((a) => (a + 1) % total);
    }, CYCLE_MS);
    return () => window.clearInterval(timer);
  }, [paused, total]);

  // The glide - scroll position mapped onto a soft spring so the card
  // slides instead of stepping.
  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ["start end", "end start"],
  });
  const glideRaw = useTransform(scrollYProgress, [0, 1], [36, -36]);
  const glide = useSpring(glideRaw, { stiffness: 55, damping: 18, mass: 0.6 });

  return (
    <div ref={sectionRef} className="mx-auto max-w-7xl px-4 py-14 md:px-6 md:py-20">
      <motion.div
        initial={reduced ? undefined : { opacity: 0, y: 30, clipPath: "inset(0 0 12% 0)" }}
        whileInView={reduced ? undefined : { opacity: 1, y: 0, clipPath: "inset(0 0 0% 0)" }}
        viewport={{ once: true, margin: "-80px" }}
        transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
        className="mx-auto max-w-2xl text-center"
      >
        <h2 className="text-3xl font-bold md:text-5xl">{heading}</h2>
        <p className="mt-4 text-lg text-muted-foreground">{sub}</p>
      </motion.div>

      {/* the glide wrapper carries the scroll spring; the entrance lives on
          the card itself - two layers so the motions never fight */}
      <motion.div style={reduced ? undefined : { y: glide }} className="mt-12 md:mt-16">
        <motion.div
          initial={reduced ? undefined : { opacity: 0, y: 34 }}
          whileInView={reduced ? undefined : { opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-80px" }}
          transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
        >
          {current && (
            <div
              className="group relative aspect-[4/3] overflow-hidden rounded-3xl border border-accent/25 elegant-shadow sm:aspect-video md:aspect-[16/9]"
              onMouseEnter={() => setPaused(true)}
              onMouseLeave={() => setPaused(false)}
              data-cursor={items[active]?.cursor ?? "See it live"}
            >
              {/* THE LIVE PREVIEW - the real website, filling every pixel.
                  The whole slide is the link; the image crossfades and drifts
                  (Ken Burns) while the cycle runs. Hovering holds the frame. */}
              <Link to={current.to} className="absolute inset-0 block">
                <AnimatePresence initial={false}>
                  <motion.div
                    key={active}
                    initial={reduced ? undefined : { opacity: 0, scale: 1.03 }}
                    animate={reduced ? undefined : { opacity: 1, scale: paused ? 1.015 : 1 }}
                    exit={reduced ? undefined : { opacity: 0 }}
                    transition={{ opacity: { duration: 0.55 }, scale: { duration: CYCLE_MS / 1000 + 0.55, ease: "linear" } }}
                    className="absolute inset-0"
                  >
                    <img
                      src={current.image}
                      alt={current.title}
                      className="h-full w-full object-cover"
                      draggable={false}
                    />
                  </motion.div>
                </AnimatePresence>

                {/* the scrim that keeps the sentence readable inside the image */}
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-black/5" />

                {/* THE SENTENCE - printed INSIDE the animation, part of the
                    slide itself. It rises with the slide, stays readable on
                    the scrim, and is what the slide is about. */}
                <AnimatePresence initial={false} mode="wait">
                  <motion.div
                    key={`caption-${active}`}
                    initial={reduced ? undefined : { opacity: 0, y: 24 }}
                    animate={reduced ? undefined : { opacity: 1, y: 0 }}
                    exit={reduced ? undefined : { opacity: 0, y: -14 }}
                    transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                    className="absolute inset-x-0 bottom-0 p-5 md:p-8"
                  >
                    <span className="gold-text inline-flex items-center gap-2 rounded-full border border-accent/50 bg-black/40 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.18em] backdrop-blur-sm md:text-xs">
                      {current.tag}
                    </span>
                    <h3 className="mt-3 text-xl font-bold leading-tight text-white drop-shadow-lg md:text-3xl lg:text-4xl">
                      {current.title}
                    </h3>
                    <p className="mt-2 max-w-2xl text-xs leading-relaxed text-white/80 md:text-sm">
                      {current.desc}
                    </p>
                    <span className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold tracking-[0.12em] text-accent transition-smooth group-hover:text-[#FFE29A] md:text-sm">
                      Open the space <ArrowUpRight className="h-4 w-4" />
                    </span>
                  </motion.div>
                </AnimatePresence>
              </Link>

              {/* slide counter + dots - the manual options; pointing at a
                  dot jumps the show there and holds it while you look */}
              <div className="absolute right-4 top-4 z-10 flex items-center gap-2 rounded-full border border-white/15 bg-black/40 px-3 py-1.5 text-[10px] font-bold tracking-widest text-white/80 backdrop-blur-sm md:right-6 md:top-6">
                <AnimatePresence initial={false} mode="wait">
                  <motion.span
                    key={`counter-${active}`}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.25 }}
                  >
                    {String(active + 1).padStart(2, "0")}/{String(total).padStart(2, "0")}
                  </motion.span>
                </AnimatePresence>
              </div>
              <div className="absolute bottom-5 right-5 z-10 flex items-center gap-2 md:bottom-7 md:right-7">
                {slides.map((s, i) => (
                  <button
                    key={`dot-${i}-${s.title}`}
                    type="button"
                    aria-label={`Show slide ${i + 1}: ${s.title}`}
                    onMouseEnter={() => {
                      setActive(i);
                      setPaused(true);
                    }}
                    onFocus={() => {
                      setActive(i);
                      setPaused(true);
                    }}
                    onBlur={() => setPaused(false)}
                    onClick={() => setActive(i)}
                    className={`h-2 rounded-full transition-all duration-300 ${
                      active === i ? "w-7 bg-accent glow-gold" : "w-2 bg-white/40 hover:bg-white/70"
                    }`}
                  />
                ))}
              </div>

              {/* the cycle line - fills across the bottom on the auto-show clock */}
              {!paused && !reduced && total > 1 && (
                <motion.span
                  key={active}
                  className="absolute bottom-0 left-0 z-20 h-[2px] w-full origin-left bg-gradient-to-r from-accent via-accent/70 to-transparent"
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: CYCLE_MS / 1000, ease: "linear" }}
                />
              )}
            </div>
          )}

          <p className="mt-4 text-center text-[10px] uppercase tracking-[0.2em] text-muted-foreground/60">
            auto-cycling &mdash; live preview of the real site
          </p>
        </motion.div>
      </motion.div>
    </div>
  );
}
