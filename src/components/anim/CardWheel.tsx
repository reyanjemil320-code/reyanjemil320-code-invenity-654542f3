import { useRef } from "react";
import { motion, useReducedMotion, useScroll, useTransform } from "framer-motion";
import type { LucideIcon } from "lucide-react";
import { Card } from "@/components/ui/card";
import TiltCard from "@/components/anim/TiltCard";

export interface WheelCard {
  icon: LucideIcon;
  title: string;
  desc: string;
  cursor: string;
}

interface CardWheelProps {
  cards: WheelCard[];
  heading: React.ReactNode;
  sub: string;
}

/**
 * THE CARD WHEEL - the scroll animation the owner asked for: the feature
 * cards ride a golden wheel that TURNS AS YOU SCROLL, one card at each
 * quarter turn; when a full revolution completes, the pin releases and
 * the page simply continues downward. Every card stays upright while the
 * wheel spins, so each one is readable wherever it sits on the arc.
 *
 * Upright math: the slot wrapper carries the card's static angle on the
 * circle, an inner div cancels that static angle, and a motion.div
 * cancels the wheel's live spin - net on-screen rotation of every card
 * is zero at every scroll position.
 *
 * - One shared scroll progress drives both the wheel rotation and the
 *   counter-rotation - no rAF of our own, framer-motion maps scroll
 *   position straight to transforms (cheap, smooth, no drift).
 * - Small screens get the calm two-column grid instead of the wheel.
 * - prefers-reduced-motion: static grid, no pinning, no spinning.
 */
export default function CardWheel({ cards, heading, sub }: CardWheelProps) {
  const outer = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();

  const { scrollYProgress } = useScroll({
    target: outer,
    offset: ["start start", "end end"],
  });
  // the wheel turns one full revolution across the pinned scroll...
  const rotate = useTransform(scrollYProgress, [0, 1], [0, 360]);
  // ...while every card spins the other way to stay upright
  const counter = useTransform(scrollYProgress, [0, 1], [0, -360]);

  const step = 360 / cards.length;

  const grid = (
    <div className="mx-auto grid max-w-4xl gap-6 md:grid-cols-2">
      {cards.map((f, i) => (
        <motion.div
          key={f.title}
          initial={{ opacity: 0, y: 34, rotateX: 12 }}
          whileInView={{ opacity: 1, y: 0, rotateX: 0 }}
          viewport={{ once: true, margin: "-60px" }}
          transition={{ duration: 0.7, delay: i * 0.14, ease: [0.22, 1, 0.36, 1] }}
          style={{ transformPerspective: 900 }}
          className="h-full"
        >
          <TiltCard className="h-full">
            <Card data-cursor={f.cursor} className="card-lift anim-frame group h-full cursor-default bg-card/70 p-6 backdrop-blur-sm">
              <div className="mb-4 inline-flex h-12 w-12 items-center justify-center rounded-xl border border-accent/30 bg-accent/10 text-accent transition-smooth group-hover:scale-110 group-hover:glow-gold">
                <f.icon className="h-6 w-6" />
              </div>
              <h3 className="mb-2 text-lg font-semibold">{f.title}</h3>
              <p className="text-sm leading-relaxed text-muted-foreground">{f.desc}</p>
            </Card>
          </TiltCard>
        </motion.div>
      ))}
    </div>
  );

  const headingBlock = (
    <motion.div
      initial={{ opacity: 0, y: 30, clipPath: "inset(0 0 12% 0)" }}
      whileInView={{ opacity: 1, y: 0, clipPath: "inset(0 0 0% 0)" }}
      viewport={{ once: true, margin: "-80px" }}
      transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
      className="mx-auto max-w-2xl text-center"
    >
      <h2 className="text-3xl font-bold md:text-5xl">
        {heading}
      </h2>
      <p className="mt-4 text-lg text-muted-foreground">{sub}</p>
    </motion.div>
  );

  // stillness honoured - no pin, no spin, just the calm grid
  if (reduced) {
    return (
      <div className="px-4 py-16 md:px-6 md:py-20">
        <div className="mb-14 md:mb-16">{headingBlock}</div>
        {grid}
      </div>
    );
  }

  return (
    <>
      {/* mobile - the wheel needs room, small screens keep the grid */}
      <div className="px-4 py-16 md:hidden">
        <div className="mb-14">{headingBlock}</div>
        {grid}
      </div>

      {/* desktop - the pinned rotating wheel */}
      <div
        ref={outer}
        className="relative hidden md:block"
        style={{ height: "320vh", ["--iv-wheel" as string]: "min(80vw, 26rem, 54vh)" }}
      >
        <div className="sticky top-0 flex h-screen flex-col items-center justify-center overflow-hidden px-6">
          <div className="mb-2 pt-6">{headingBlock}</div>

          <motion.div
            style={{ rotate, width: "var(--iv-wheel)", height: "var(--iv-wheel)" }}
            className="relative my-auto"
          >
            {cards.map((f, i) => (
              <div
                key={f.title}
                className="absolute left-1/2 top-1/2 w-[15.5rem] max-w-[62vw]"
                style={{
                  transform: `translate(-50%, -50%) rotate(${step * i}deg) translateY(calc(var(--iv-wheel) / -2))`,
                }}
              >
                {/* cancel this slot's static angle, then cancel the wheel's
                    spin - together they keep the card upright on the arc */}
                <div style={{ transform: `rotate(${-step * i}deg)` }}>
                  <motion.div style={{ rotate: counter }}>
                    <Card
                      data-cursor={f.cursor}
                      className="card-lift anim-frame group cursor-default bg-card/80 p-5 backdrop-blur-md elegant-shadow"
                    >
                      <div className="mb-3 inline-flex h-11 w-11 items-center justify-center rounded-xl border border-accent/30 bg-accent/10 text-accent transition-smooth group-hover:scale-110 group-hover:glow-gold">
                        <f.icon className="h-5 w-5" />
                      </div>
                      <h3 className="mb-1.5 text-base font-semibold">{f.title}</h3>
                      <p className="text-xs leading-relaxed text-muted-foreground sm:text-[13px]">{f.desc}</p>
                    </Card>
                  </motion.div>
                </div>
              </div>
            ))}
          </motion.div>

          {/* the wheel's faint hub - a quiet gold ring at the centre */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-accent/15"
            style={{ width: "calc(var(--iv-wheel) / 3.2)", height: "calc(var(--iv-wheel) / 3.2)" }}
          />
        </div>
      </div>
    </>
  );
}
