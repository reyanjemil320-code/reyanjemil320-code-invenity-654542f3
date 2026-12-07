import { useRef, useState } from "react";
import {
  motion,
  easeInOut,
  useMotionValueEvent,
  useMotionTemplate,
  useScroll,
  useTransform,
  type MotionValue,
} from "framer-motion";
import { Lightbulb, MessagesSquare, Network, Rocket, type LucideIcon } from "lucide-react";
import { FeatureConstellation } from "@/components/anim/FeatureConstellation";

interface DeckCard {
  icon: LucideIcon;
  title: string;
  desc: string;
  cursor: string;
}

/**
 * The four feature cards. Showcase and Connect keep their copy; two more
 * join so the deck is full - and nothing here duplicates the sideways
 * gallery below (that used to feel like the same data twice).
 */
const CARDS: DeckCard[] = [
  {
    icon: Lightbulb,
    title: "Showcase Your Ideas",
    desc: "Post inventions with images and full technical details. Get discovered by collaborators and investors.",
    cursor: "Show it off",
  },
  {
    icon: Network,
    title: "Connect with Inventors",
    desc: "Join The Network \u2014 a feed, profiles, and direct messages built for the inventor community.",
    cursor: "Meet the inventors",
  },
  {
    icon: MessagesSquare,
    title: "Feedback That Sharpens",
    desc: "Votes, comments and community critique hit the concept before you build the wrong thing. Iterate in public, win the crowd.",
    cursor: "Get the critique",
  },
  {
    icon: Rocket,
    title: "From Sketch to Prototype",
    desc: "Find the collaborators who complete your build and take the idea from napkin sketch to a working thing.",
    cursor: "Build the thing",
  },
];

/**
 * The rotating feature deck - the reference video's card theatre: the
 * section pins, and scroll tosses each card into a tilted fan pose while
 * the next card rises from underneath. When the last card lands, the
 * whole deck rests as a fanned hand and the page releases to scroll on.
 *
 * Mechanics: card i swings away inside SWINGS[i]; the next card settles
 * to the front during the SAME window (they overlap, like the video -
 * incoming rises while outgoing tosses). Each pivot sits below the card,
 * so every toss hinges up like a card flicked off a deck.
 *
 * RAM discipline: scroll-driven transforms only (useScroll + useTransform,
 * no rAF loop of our own); the pinned section is one sticky div; the
 * FeatureConstellation backdrop keeps drawing itself as before.
 */
const SWINGS: [number, number][] = [
  [0.14, 0.3],
  [0.36, 0.52],
  [0.58, 0.74],
  [0.8, 0.96],
];
// the deck stack - the not-yet-seen cards peek underneath the front one
const STACK_Y = [0, 18, 36, 54];
const STACK_S = [1, 0.97, 0.94, 0.91];
// the ending fan - tilted, pivoting from below like a hand of cards
const FAN = [
  { r: -14, x: -42, y: -6 },
  { r: -5, x: -14, y: 8 },
  { r: 5, x: 14, y: -4 },
  { r: 14, x: 42, y: 6 },
];

function DeckCardView({ p, index }: { p: MotionValue<number>; index: number }) {
  const [a, b] = SWINGS[index];
  const card = CARDS[index];
  const fan = FAN[index];

  // the toss (front -> fan pose), eased like a card being flicked away
  const t = useTransform(p, [a, b], [0, 1], { ease: easeInOut });
  // the settle (stack -> front) rides the previous card's swing window;
  // card 0 opens the show already at the front
  const settle = useTransform(
    p,
    index === 0 ? [0, 1] : SWINGS[index - 1],
    index === 0 ? [1, 1] : [0, 1],
    { ease: easeInOut }
  );

  const x = useTransform(t, [0, 1], [0, fan.x]);
  const rotZ = useTransform(t, [0, 1], [0, fan.r]);
  const yStack = useTransform(settle, [0, 1], [STACK_Y[index], 0]);
  const sStack = useTransform(settle, [0, 1], [STACK_S[index], 1]);
  // the mid-swing hinge: the card lifts and tilts back before landing in the fan
  const lift = useTransform(t, [0, 0.5, 1], [0, -34, 0]);
  const tilt = useTransform(t, [0, 0.5, 1], [0, 26, 0]);
  const y = useTransform([yStack, lift], ([stack, toss]) => stack + toss);
  const scale = useTransform([sStack, t], ([stackS, toss]) => stackS - 0.05 * toss);
  const transform = useMotionTemplate`translate3d(${x}px, ${y}px, 0) rotate(${rotZ}deg) rotateX(${tilt}deg) scale(${scale})`;

  // the swinging card stays on top of the one rising beneath it, then
  // drops under the deck the moment it lands in the fan
  const zIndex = useTransform(p, [b - 0.004, b], [40 - index * 10, index], { clamp: true });

  const Icon = card.icon;

  return (
    <motion.div
      style={{ transform, zIndex, transformOrigin: "50% 130%", willChange: "transform" }}
      className="absolute left-1/2 top-1/2 -ml-[160px] -mt-[200px] flex h-[400px] w-[320px] flex-col rounded-3xl border border-border/60 bg-card p-7 elegant-shadow"
      data-cursor={card.cursor}
    >
      <div className="flex items-start justify-between">
        <span className="inline-flex h-12 w-12 items-center justify-center rounded-xl border border-accent/30 bg-accent/10 text-accent">
          <Icon className="h-6 w-6" />
        </span>
        <span className="text-4xl font-bold leading-none text-muted-foreground/15">{`0${index + 1}`}</span>
      </div>
      <h3 className="mt-6 text-xl font-bold">{card.title}</h3>
      <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{card.desc}</p>
      <span className="mt-auto text-xs font-semibold uppercase tracking-[0.14em] gold-text">
        {card.cursor} &rarr;
      </span>
    </motion.div>
  );
}

function DeckHeadline() {
  return (
    <div className="mx-auto max-w-2xl px-4 text-center">
      <h2 className="text-3xl font-bold md:text-5xl">
        Everything inventors need, <span className="gold-text">in one place</span>
      </h2>
      <p className="mt-4 text-lg text-muted-foreground">
        From spark to prototype, Invenity gives you the tools and community to make it real.
      </p>
    </div>
  );
}

/** The static fallback - same cards, no pin, no toss. */
function DeckGrid() {
  return (
    <section className="relative overflow-hidden px-4 py-20 md:px-6 md:py-28">
      <FeatureConstellation className="absolute inset-0" />
      <div className="absolute inset-0 starfield pointer-events-none opacity-30" />
      <div className="relative mx-auto max-w-7xl">
        <div className="mb-16">
          <DeckHeadline />
        </div>
        <div className="mx-auto grid max-w-4xl gap-6 md:grid-cols-2">
          {CARDS.map((f) => (
            <div
              key={f.title}
              data-cursor={f.cursor}
              className="anim-frame h-full rounded-3xl border border-border/60 bg-card/70 p-6 backdrop-blur-sm"
            >
              <div className="mb-4 inline-flex h-12 w-12 items-center justify-center rounded-xl border border-accent/30 bg-accent/10 text-accent">
                <f.icon className="h-6 w-6" />
              </div>
              <h3 className="mb-2 text-lg font-semibold">{f.title}</h3>
              <p className="text-sm leading-relaxed text-muted-foreground">{f.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export default function RotatingDeck() {
  // honours the OS setting: no pin, no toss - the plain grid carries it
  const [reduced] = useState(
    () =>
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );

  const outer = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: outer, offset: ["start start", "end end"] });
  const hintOpacity = useTransform(scrollYProgress, [0.02, 0.09], [1, 0]);
  // which card faces front right now: count the completed swings
  const [front, setFront] = useState(0);
  useMotionValueEvent(scrollYProgress, "change", (v) => {
    const done = SWINGS.filter(([, e]) => e <= v).length;
    setFront(Math.min(CARDS.length - 1, done));
  });

  if (reduced) return <DeckGrid />;

  return (
    <section ref={outer} className="relative h-[340vh]">
      <div className="sticky top-0 flex h-screen flex-col overflow-hidden">
        <FeatureConstellation className="absolute inset-0" />
        <div className="absolute inset-0 starfield pointer-events-none opacity-30" />

        <div className="relative z-10 pt-24 md:pt-28">
          <DeckHeadline />
        </div>

        {/* the deck - pocket size on phones, full theatre on desktop */}
        <div className="relative z-10 grid flex-1 place-items-center">
          <div className="scale-[0.52] sm:scale-[0.72] lg:scale-100">
            <div className="relative h-[450px] w-[720px]" style={{ perspective: 1300 }}>
              {CARDS.map((c, i) => (
                <DeckCardView key={c.title} p={scrollYProgress} index={i} />
              ))}
            </div>
          </div>
        </div>

        {/* progress - one dot per card plus the gold hairline */}
        <div className="relative z-10 flex flex-col items-center gap-3 pb-8">
          <div className="flex gap-2">
            {CARDS.map((c, i) => (
              <span
                key={c.title}
                className={`h-1.5 w-1.5 rounded-full transition-colors duration-300 ${
                  i === front ? "bg-accent" : "bg-border/70"
                }`}
              />
            ))}
          </div>
          <div className="h-0.5 w-56 overflow-hidden rounded-full bg-border/60">
            <motion.div
              style={{ scaleX: scrollYProgress }}
              className="h-full w-full origin-left bg-gradient-to-r from-accent to-[#FFE29A]"
            />
          </div>
          <motion.span
            style={{ opacity: hintOpacity }}
            className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground"
          >
            Keep scrolling &mdash; the deck spins with you
          </motion.span>
        </div>
      </div>
    </section>
  );
}
