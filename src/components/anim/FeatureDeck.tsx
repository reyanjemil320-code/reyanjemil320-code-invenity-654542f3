import { useRef, useState } from "react";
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
import {
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  FileUp,
  GitBranch,
  Heart,
  Lightbulb,
  MessageCircle,
  Paperclip,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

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
/* the live-preview mocks - each one is a miniature of the space the   */
/* row leads to, drawn in pure markup (no image assets to load)        */
/* ------------------------------------------------------------------ */

function MockShowcase() {
  return (
    <div className="flex h-full flex-col gap-3 p-4 pt-10">
      <div className="flex items-center gap-2.5">
        <div className="h-7 w-7 rounded-full bg-gradient-to-br from-accent to-[#8C6B1F]" />
        <div className="space-y-1.5">
          <div className="h-1.5 w-24 rounded-full bg-foreground/60" />
          <div className="h-1.5 w-16 rounded-full bg-foreground/25" />
        </div>
        <span className="ml-auto rounded-full border border-accent/40 bg-accent/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-accent">
          live
        </span>
      </div>
      <div className="relative flex-1 overflow-hidden rounded-lg border border-accent/20 bg-gradient-to-br from-accent/25 via-accent/10 to-transparent">
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-accent/40 bg-accent/15 text-accent glow-gold">
            <Lightbulb className="h-5 w-5" />
          </div>
        </div>
        <div className="absolute bottom-2 right-2 rounded-full bg-background/70 px-2 py-0.5 text-[9px] font-semibold text-accent backdrop-blur-sm">
          prototype v0.3
        </div>
      </div>
      <div className="flex items-center gap-3 text-[10px] text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          <Heart className="h-3 w-3 text-accent" />248
        </span>
        <span className="inline-flex items-center gap-1">
          <MessageCircle className="h-3 w-3 text-accent" />36
        </span>
        <span className="inline-flex items-center gap-1">
          <FileUp className="h-3 w-3 text-accent" />12
        </span>
      </div>
    </div>
  );
}

function MockConnect() {
  const rows = [
    { hot: false, w1: "w-16", w2: "w-24" },
    { hot: true, w1: "w-20", w2: "w-28" },
    { hot: false, w1: "w-14", w2: "w-20" },
  ];
  return (
    <div className="flex h-full flex-col gap-2 p-4 pt-10">
      {rows.map((r, idx) => (
        <div
          key={idx}
          className={`flex items-center gap-2.5 rounded-lg border px-2.5 py-1.5 ${
            r.hot ? "border-accent/40 bg-accent/10" : "border-border/50"
          }`}
        >
          <div className="h-6 w-6 shrink-0 rounded-full bg-gradient-to-br from-accent/80 to-accent/30" />
          <div className="min-w-0 flex-1 space-y-1">
            <div className={`h-1.5 ${r.w1} rounded-full bg-foreground/55`} />
            <div className={`h-1.5 ${r.w2} rounded-full bg-foreground/25`} />
          </div>
          {r.hot && (
            <span className="text-[9px] font-bold uppercase tracking-wider text-accent">new</span>
          )}
        </div>
      ))}
      <div className="mt-auto flex h-7 items-center rounded-full border border-accent/30 bg-accent/5 px-3">
        <span className="h-1.5 w-20 rounded-full bg-foreground/30" />
        <span className="ml-auto inline-flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider text-accent">
          dm <ArrowUpRight className="h-2.5 w-2.5" />
        </span>
      </div>
    </div>
  );
}

function MockFeedback() {
  return (
    <div className="flex h-full flex-col gap-2.5 p-4 pt-10">
      <div className="flex items-center gap-2">
        <span className="inline-flex items-center gap-1 rounded-full border border-accent/40 bg-accent/10 px-2 py-0.5 text-[10px] font-bold text-accent">
          <ChevronUp className="h-3 w-3" />
          214
        </span>
        <span className="inline-flex items-center gap-1 rounded-full border border-border/60 px-2 py-0.5 text-[10px] text-muted-foreground">
          <ChevronDown className="h-3 w-3" />
          9
        </span>
        <span className="ml-auto rounded-full bg-accent/15 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-accent">
          AI 92
        </span>
      </div>
      <div className="space-y-1.5 rounded-lg border border-border/50 p-2.5">
        <div className="h-1.5 w-4/5 rounded-full bg-foreground/50" />
        <div className="h-1.5 w-3/5 rounded-full bg-foreground/30" />
        <div className="h-1.5 w-2/3 rounded-full bg-foreground/20" />
      </div>
      <div className="mt-auto flex items-center gap-2">
        <div className="h-5 w-5 rounded-full bg-gradient-to-br from-accent/80 to-accent/30" />
        <div className="h-1.5 flex-1 rounded-full bg-foreground/20" />
        <MessageCircle className="h-3.5 w-3.5 text-accent" />
      </div>
    </div>
  );
}

function MockPrototype() {
  const versions = [
    { v: "v0.1", label: "napkin sketch", lit: false },
    { v: "v0.2", label: "wiring + files", lit: false },
    { v: "v0.3", label: "working demo", lit: true },
  ];
  return (
    <div className="flex h-full gap-3 p-4 pt-10">
      <div className="flex flex-col items-center">
        {versions.map((ver, idx) => (
          <div key={ver.v} className="flex flex-1 flex-col items-center">
            {idx > 0 && (
              <span className={`w-px flex-1 ${ver.lit ? "bg-accent/60" : "bg-accent/25"}`} />
            )}
            <span
              className={`h-2.5 w-2.5 rounded-full ${ver.lit ? "bg-accent glow-gold" : "bg-accent/40"}`}
            />
          </div>
        ))}
      </div>
      <div className="flex flex-1 flex-col justify-between">
        {versions.map((ver) => (
          <div key={ver.v} className="flex items-baseline gap-2">
            <span
              className={`text-[10px] font-bold ${ver.lit ? "text-accent" : "text-muted-foreground"}`}
            >
              {ver.v}
            </span>
            <span className="text-[10px] text-muted-foreground">{ver.label}</span>
          </div>
        ))}
      </div>
      <div className="flex flex-col justify-end gap-1.5">
        <span className="inline-flex items-center gap-1 rounded-md border border-border/60 px-1.5 py-0.5 text-[9px] text-muted-foreground">
          <Paperclip className="h-2.5 w-2.5" />
          sketch.png
        </span>
        <span className="inline-flex items-center gap-1 rounded-md border border-accent/40 bg-accent/10 px-1.5 py-0.5 text-[9px] text-accent">
          <GitBranch className="h-2.5 w-2.5" />
          demo.mp4
        </span>
      </div>
    </div>
  );
}

const mocks: Record<DeckPreviewKind, () => ReactNode> = {
  showcase: MockShowcase,
  connect: MockConnect,
  feedback: MockFeedback,
  prototype: MockPrototype,
};

/* ------------------------------------------------------------------ */
/* THE DECK - the interaction from the owner's reference video:        */
/* four full-width rows; the row under the pointer stays bright while  */
/* every other row dims to a whisper; a preview panel pinned on the    */
/* right swaps to the row's own miniature. Rows stagger-slide in, and  */
/* the whole deck rides a scroll spring, so content glides instead of  */
/* stepping with the scrollbar. Touch and reduced-motion get the same  */
/* list with none of the pointer theatre.                              */
/* ------------------------------------------------------------------ */

export default function FeatureDeck({ items, heading, sub }: FeatureDeckProps) {
  const reduced = useReducedMotion();
  const sectionRef = useRef<HTMLDivElement>(null);
  // null = nobody is hovering: the pda default, every row at full strength
  const [active, setActive] = useState<number | null>(null);
  const current = (active !== null ? items[active] : items[0]) ?? items[0];
  // the miniature for the pinned preview panel (null only if items is empty)
  const PreviewMock = current ? mocks[current.preview] : null;

  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ["start end", "end start"],
  });
  // the glide - scroll position mapped onto a soft spring so the deck
  // slides, it never snaps
  const glideRaw = useTransform(scrollYProgress, [0, 1], [48, -48]);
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

      <div className="mt-12 grid gap-12 md:mt-16 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-16">
        {/* the rows - the reference video's list, one per feature */}
        <motion.div
          style={reduced ? undefined : { y: glide }}
          className="flex flex-col"
          onMouseLeave={() => setActive(null)}
        >
          {items.map((item, i) => {
            const lit = active === i;
            const dimmed = active !== null && active !== i;
            return (
              <motion.div
                key={item.title}
                initial={reduced ? undefined : { opacity: 0, y: 56 }}
                whileInView={reduced ? undefined : { opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "-60px" }}
                transition={{ duration: 0.65, delay: i * 0.1, ease: [0.22, 1, 0.36, 1] }}
                className={`transition-opacity duration-300 ${dimmed ? "lg:opacity-40" : "lg:opacity-100"}`}
              >
                <Link
                  to={item.to}
                  data-cursor={item.cursor}
                  onMouseEnter={() => setActive(i)}
                  onFocus={() => setActive(i)}
                  className="group relative flex items-center gap-4 border-b border-border/40 py-7 md:gap-6 md:py-9"
                >
                  <span
                    className={`w-8 shrink-0 text-xs font-bold tracking-widest transition-colors duration-300 md:text-sm ${
                      lit ? "text-accent" : "text-muted-foreground/50"
                    }`}
                  >
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <span className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-accent/30 bg-accent/10 text-accent transition-transform duration-300 group-hover:scale-110 group-hover:glow-gold md:inline-flex">
                    <item.icon className="h-5 w-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-2xl font-bold leading-tight transition-transform duration-300 ease-out group-hover:translate-x-1.5 md:text-4xl lg:text-[2.6rem]">
                      {item.title}
                    </span>
                    <span className="mt-1.5 block max-w-xl text-sm leading-relaxed text-muted-foreground md:text-[15px]">
                      {item.desc}
                    </span>
                  </span>
                  <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border/50 text-muted-foreground transition-all duration-300 group-hover:border-accent/60 group-hover:text-accent group-hover:glow-gold">
                    <ArrowUpRight className="h-4 w-4" />
                  </span>
                  {/* the gold line that draws itself under the lit row */}
                  <span className="pointer-events-none absolute inset-x-0 bottom-0 h-px origin-left scale-x-0 bg-gradient-to-r from-accent via-accent/70 to-transparent transition-transform duration-500 ease-out group-hover:scale-x-100" />
                </Link>
              </motion.div>
            );
          })}
        </motion.div>

        {/* the pinned preview - swaps with the hovered row and stays put
            while the rows slide past, exactly like the reference video */}
        <div className="hidden lg:block">
          <div className="sticky top-28">
            <div className="relative h-60 overflow-hidden rounded-2xl border border-accent/25 bg-card/80 backdrop-blur-md elegant-shadow">
              <div className="starfield pointer-events-none absolute inset-0 opacity-40" />
              {current && (
                <>
                  <div className="absolute left-4 top-3.5 z-10 text-[10px] font-bold uppercase tracking-[0.2em] text-accent">
                    {current.tag}
                  </div>
                  <AnimatePresence initial={false}>
                    <motion.div
                      key={current.preview}
                      initial={reduced ? undefined : { opacity: 0, y: 26, scale: 0.97 }}
                      animate={reduced ? undefined : { opacity: 1, y: 0, scale: 1 }}
                      exit={reduced ? undefined : { opacity: 0, y: -18 }}
                      transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
                      className="absolute inset-0"
                    >
                      {PreviewMock ? <PreviewMock /> : null}
                    </motion.div>
                  </AnimatePresence>
                </>
              )}
            </div>
            <p className="mt-3 text-center text-[10px] uppercase tracking-[0.2em] text-muted-foreground/60">
              hover a row &mdash; live preview
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
