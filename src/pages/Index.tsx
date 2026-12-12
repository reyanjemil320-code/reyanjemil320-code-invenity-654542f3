import { useCallback, useEffect, useState } from "react";
import { ArrowRight, Sparkles, Lightbulb, Network, Brain, Zap, Users, Compass, ArrowUpRight, MessagesSquare, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { motion } from "framer-motion";
import { Link } from "react-router-dom";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { NeuronBulb } from "@/components/NeuronBulb";
import Marquee from "@/components/Marquee";
import Particles from "@/components/vfx/Particles";
import GoldContours from "@/components/anim/GoldContours";
import FeatureConstellation from "@/components/anim/FeatureConstellation";
import Preloader from "@/components/anim/Preloader";
import FeatureDeck, { type DeckItem } from "@/components/anim/FeatureDeck";
import ScrollPin, { ScrollPinPanel } from "@/components/anim/ScrollPin";
import HoverGrid from "@/components/anim/HoverGrid";
import Leaderboard from "@/components/home/Leaderboard";
import TrendingNow from "@/components/home/TrendingNow";
import { fetchJson, type SiteStats } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import { useTheme } from "@/components/theme-provider";

// THE FEATURE DECK - the interaction from the owner's reference video:
// one card that fills the whole space; the sentences live inside it,
// and an automatic cycle lights each one while the preview swaps.
// Each sentence links to the space it describes. AI Brainstorm and
// Spark Arena live in the sideways gallery below (they were duplicated
// here before, which made the page feel like the same data twice).
const features: DeckItem[] = [
  {
    icon: Lightbulb,
    title: "Showcase Your Ideas",
    desc: "Post inventions with images and full technical details. Get discovered by collaborators and investors.",
    cursor: "Show it off",
    to: "/post",
    tag: "Showcase",
    preview: "showcase",
  },
  {
    icon: Network,
    title: "Connect with Inventors",
    desc: "Join The Network \u2014 a feed, profiles, and direct messages built for the inventor community.",
    cursor: "Meet the inventors",
    to: "/network",
    tag: "The Network",
    preview: "connect",
  },
  {
    icon: MessagesSquare,
    title: "Feedback That Sharpens",
    desc: "Votes, comments and AI review loops turn a rough sketch into a pitch that lands.",
    cursor: "Get sharper",
    to: "/ai-brainstorm",
    tag: "Feedback",
    preview: "feedback",
  },
  {
    icon: Wrench,
    title: "From Sketch to Prototype",
    desc: "Track versions, attach files and walk the build from napkin sketch to working demo.",
    cursor: "Build it real",
    to: "/browse",
    tag: "Prototype",
    preview: "prototype",
  },
];

// The sideways gallery - every numbered space from the reference video,
// not just the trio: Network, Arena, AI, the club, and the full archive.
const gallery = [
  {
    num: "01",
    icon: Network,
    title: "The Network",
    desc: "A feed built for inventors. Follow sparks, comment on prototypes, and message collaborators directly.",
    to: "/network",
    cursor: "Enter the network",
  },
  {
    num: "02",
    icon: Zap,
    title: "Spark Arena",
    desc: "Two ideas enter, one spark flies. Vote in live idea battles and climb the inventor leaderboard.",
    to: "/spark-arena",
    cursor: "Enter the arena",
  },
  {
    num: "03",
    icon: Brain,
    title: "AI Brainstorm",
    desc: "A co-creator that gets inventors. Stress test concepts, find blind spots, and sharpen your pitch.",
    to: "/ai-brainstorm",
    cursor: "Meet the co-creator",
  },
  {
    num: "04",
    icon: Users,
    title: "Investor's Club",
    desc: "The investor-only arena. Direct access to deeper discussions and first access to new tools.",
    to: "/inventor-club",
    cursor: "Enter the club",
  },
  {
    num: "05",
    icon: Compass,
    title: "Browse Inventions",
    desc: "The full gallery of what the community is building \u2014 from napkin sketches to working prototypes.",
    to: "/browse",
    cursor: "Browse the archive",
  },
];

// The journey pinned by the sticky headline - vertical steps, as in the vid.
const journeySteps = [
  {
    num: "01",
    title: "Sign up",
    desc: "Create your inventor profile in under a minute. No gatekeepers \u2014 just you, your ideas, and the community.",
  },
  {
    num: "02",
    title: "Share an idea",
    desc: "Post your invention with photos, videos, and technical details. The AI helps you sharpen the pitch.",
  },
  {
    num: "03",
    title: "Connect & grow",
    desc: "Get feedback from real inventors, find collaborators, and let the community vote your best work forward.",
  },
];

export default function Index() {
  const { user } = useAuth();
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";
  const [stats, setStats] = useState({ inventors: 0, ideas: 0, collabs: 0 });
  // the hero entrance waits for the preloader curtain (session-skipped
  // visits boot instantly, so nobody ever waits twice)
  const [booted, setBooted] = useState(false);
  // stable identity so the preloader boot sequence never re-arms
  const handleBooted = useCallback(() => setBooted(true), []);

  useEffect(() => {
    const loadStats = async () => {
      try {
        const s = await fetchJson<SiteStats>("/api/stats");
        setStats({ inventors: s.inventors ?? 0, ideas: s.ideas ?? 0, collabs: s.collabs ?? 0 });
      } catch {
        setStats({ inventors: 0, ideas: 0, collabs: 0 });
      }
    };
    void loadStats();
  }, []);

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Preloader onDone={handleBooted} />
      <Navbar />

      {/* ================= HERO =================
          ONE background for the whole page: no section tints, no gradient
          shifts, no divider lines - the content slides over a single
          uninterrupted colour, top to bottom. */}
      <section className="relative overflow-hidden">
        {/* interactive antigravity particles - gold dust that dodges the cursor.
            colours follow the theme: bright gold on midnight, deep gold on ivory */}
        <Particles
          className="absolute inset-0"
          particleColors={isDark ? ["#F5C242", "#FFE29A", "#ffffff"] : ["#C98A10", "#E0A61E", "#8C6B1F"]}
          particleCount={90}
          speed={0.35}
          particleBaseSize={70}
          moveParticlesOnHover
        />
        {/* sweeping topographic contour arcs - the editorial signature layer */}
        <GoldContours className="absolute inset-0 opacity-80" />
        <div className="absolute inset-0 starfield pointer-events-none opacity-70" />

        <div className="relative mx-auto max-w-7xl px-4 py-20 md:px-6 md:py-32 lg:py-40">
          <div className="grid items-center gap-12 lg:grid-cols-2">
            {/* entrance reveal - the headline rises after the preloader lifts */}
            <motion.div
              initial={{ opacity: 0, y: 34 }}
              animate={booted ? { opacity: 1, y: 0 } : undefined}
              transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
            >
              <motion.div
                initial={{ opacity: 0, y: 14 }}
                animate={booted ? { opacity: 1, y: 0 } : undefined}
                transition={{ duration: 0.6, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
                className="mb-6 inline-flex items-center gap-2 rounded-full border border-accent/40 bg-accent/10 px-4 py-1.5 text-xs font-semibold tracking-wide gold-text"
              >
                <Sparkles className="h-3.5 w-3.5" />
                WHERE INVENTORS CONNECT
              </motion.div>
              <h1 className="text-4xl font-bold leading-[1.05] md:text-6xl lg:text-7xl">
                <motion.span
                  className="inline-block"
                  initial={{ opacity: 0, y: 40, clipPath: "inset(0 0 100% 0)" }}
                  animate={booted ? { opacity: 1, y: 0, clipPath: "inset(0 0 0% 0)" } : undefined}
                  transition={{ duration: 0.75, delay: 0.16, ease: [0.22, 1, 0.36, 1] }}
                >
                  Invent.
                </motion.span>{" "}
                <motion.span
                  className="gradient-text animate-gradient inline-block"
                  initial={{ opacity: 0, y: 40, clipPath: "inset(0 0 100% 0)" }}
                  animate={booted ? { opacity: 1, y: 0, clipPath: "inset(0 0 0% 0)" } : undefined}
                  transition={{ duration: 0.75, delay: 0.26, ease: [0.22, 1, 0.36, 1] }}
                >
                  Connect.
                </motion.span>
                <br />
                <motion.span
                  className="gold-text inline-block"
                  initial={{ opacity: 0, y: 40, clipPath: "inset(0 0 100% 0)" }}
                  animate={booted ? { opacity: 1, y: 0, clipPath: "inset(0 0 0% 0)" } : undefined}
                  transition={{ duration: 0.75, delay: 0.36, ease: [0.22, 1, 0.36, 1] }}
                >
                  Inspire.
                </motion.span>
              </h1>
              <motion.p
                initial={{ opacity: 0, y: 18 }}
                animate={booted ? { opacity: 1, y: 0 } : undefined}
                transition={{ duration: 0.7, delay: 0.44, ease: [0.22, 1, 0.36, 1] }}
                className="mt-6 max-w-xl text-lg leading-relaxed text-muted-foreground md:text-xl"
              >
                Invenity is the home for breakthrough thinkers. Share your inventions, find collaborators, get AI-powered feedback, and bring world-changing ideas to life &mdash; together.
              </motion.p>
              <motion.div
                initial={{ opacity: 0, y: 18 }}
                animate={booted ? { opacity: 1, y: 0 } : undefined}
                transition={{ duration: 0.7, delay: 0.54, ease: [0.22, 1, 0.36, 1] }}
                className="mt-10 flex flex-wrap gap-4"
              >
                <Button asChild size="lg" className="btn-shine gap-2 rounded-full bg-gradient-primary px-8 text-base font-bold glow-shadow hover:opacity-90">
                  {user ? (
                    <Link to="/post" data-cursor="Start creating">
                      Post Your Idea <ArrowRight className="h-4 w-4" />
                    </Link>
                  ) : (
                    <Link to="/auth" data-cursor="Let's build">
                      Join Invenity <ArrowRight className="h-4 w-4" />
                    </Link>
                  )}
                </Button>
                <Button
                  asChild
                  size="lg"
                  variant="outline"
                  className="rounded-full border-accent/50 px-8 text-base font-semibold text-accent transition-smooth hover:border-accent hover:bg-accent/10 hover:text-accent hover:glow-gold"
                >
                  <Link to="/browse" data-cursor="Browse inventions">
                    <Lightbulb className="h-4 w-4" /> Explore Inventions
                  </Link>
                </Button>
              </motion.div>
              <motion.div
                initial={{ opacity: 0, y: 16 }}
                animate={booted ? { opacity: 1, y: 0 } : undefined}
                transition={{ duration: 0.7, delay: 0.64, ease: [0.22, 1, 0.36, 1] }}
                className="mt-10 grid grid-cols-3 gap-4 text-sm sm:flex sm:flex-wrap sm:gap-10"
              >
                {[
                  { n: stats.inventors.toLocaleString(), l: "Inventors" },
                  { n: stats.ideas.toLocaleString(), l: "Ideas posted" },
                  { n: stats.collabs.toLocaleString(), l: "Connections" },
                ].map((s) => (
                  <div key={s.l} className="hover-lift cursor-default">
                    <div className="text-xl text-shine font-bold sm:text-3xl">{s.n}</div>
                    <div className="text-xs text-muted-foreground uppercase tracking-wider sm:text-sm">{s.l}</div>
                  </div>
                ))}
              </motion.div>
            </motion.div>

            {/* the living emblem - the golden bulb, neurons firing. The old
                orbit system is gone: the bulb is the whole show now */}
            <motion.div
              initial={{ opacity: 0, scale: 0.88, y: 18 }}
              animate={booted ? { opacity: 1, scale: 1, y: 0 } : undefined}
              transition={{ duration: 1, delay: 0.3, ease: [0.22, 1, 0.36, 1] }}
              className="relative flex items-center justify-center"
            >
              <div className="absolute inset-0 scale-150 bg-glow-radial blur-3xl" aria-hidden="true" />
              <NeuronBulb />
            </motion.div>
          </div>
        </div>
      </section>

      {/* ================= MARQUEE ================= */}
      <Marquee />

      {/* ================= FEATURES - the reference-video deck =================
          One card that fills the entire space: the sentences live inside it
          above the preview, and the deck runs itself - an automatic cycle
          lights each sentence and swaps the preview. Pointing at a sentence
          pauses the show. The card rides a spring, so it glides. */}
      <section className="relative overflow-hidden py-8 md:py-12">
        {/* the golden web inks itself as you scroll the section */}
        <FeatureConstellation className="absolute inset-0" />
        <div className="absolute inset-0 starfield opacity-30 pointer-events-none" />

        <FeatureDeck
          items={features}
          heading={
            <>
              Everything inventors need, <span className="gold-text">in one place</span>
            </>
          }
          sub="From spark to prototype, Invenity gives you the tools and community to make it real."
        />
      </section>

      {/* ================= THE SIDEWAYS GALLERY ================= */}
      <section className="relative">
        <ScrollPin label="Keep scrolling &mdash; the gallery rides sideways">
          {gallery.map((g) => (
            <ScrollPinPanel key={g.num}>
              <div className="mb-8 flex items-start justify-between">
                <span className="inline-flex h-12 w-12 items-center justify-center rounded-xl border border-accent/40 bg-accent/10 text-accent glow-gold">
                  <g.icon className="h-6 w-6" />
                </span>
                <span className="text-7xl font-bold leading-none text-muted-foreground/15 md:text-8xl">{g.num}</span>
              </div>
              <h3 className="mb-3 text-2xl font-bold">{g.title}</h3>
              <p className="text-lg leading-relaxed text-muted-foreground">{g.desc}</p>
              <Link
                to={g.to}
                data-cursor={g.cursor}
                className="mt-8 inline-flex w-fit items-center gap-1.5 text-sm font-semibold tracking-[0.12em] text-accent transition-smooth hover:text-[#FFE29A]"
              >
                Enter space <ArrowUpRight className="h-4 w-4" />
              </Link>
            </ScrollPinPanel>
          ))}
        </ScrollPin>
      </section>

      {/* ================= FROM IDEA TO IMPACT IN 3 STEPS ================= */}
      <section className="relative px-4 pb-28 pt-8 md:px-6 md:pt-12">
        {/* the hover-effect grid from the reference video: a quiet field of
            tiles that ignites under the pointer - animation #7 */}
        <HoverGrid className="absolute inset-0" />
        {/* the gold progress line that opens the section, as in the vid */}
        <div className="mx-auto mb-14 h-0.5 w-full max-w-7xl rounded-full bg-gradient-to-r from-transparent via-accent/80 to-transparent md:mb-20" />

        <div className="mx-auto grid max-w-7xl gap-12 lg:grid-cols-2 lg:gap-20">
          {/* the sticky headline - it stays while the steps scroll past */}
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-80px" }}
            transition={{ duration: 0.7 }}
            className="lg:sticky lg:top-28 lg:self-start"
          >
            <h2 className="text-4xl font-bold leading-tight md:text-5xl">
              From idea to impact in <span className="text-primary">3</span> <span className="gold-text">steps</span>
            </h2>
            <p className="mt-6 max-w-md text-lg leading-relaxed text-muted-foreground">
              The headline stays while the steps scroll past &mdash; the community does the heavy lifting after that.
            </p>
          </motion.div>

          <div className="flex flex-col gap-8">
            {journeySteps.map((s, i) => (
              <motion.div
                key={s.num}
                initial={{ opacity: 0, y: 24 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "-60px" }}
                transition={{ duration: 0.55 }}
                className="relative overflow-hidden rounded-3xl border border-border/60 bg-card/80 p-8 backdrop-blur-xl elegant-shadow md:p-10"
              >
                <div className="flex items-start gap-6">
                  <span className="text-6xl font-bold leading-none gold-text md:text-7xl">{s.num}</span>
                  <div>
                    <h3 className="mb-2 text-xl font-bold md:text-2xl">{s.title}</h3>
                    <p className="text-base leading-relaxed text-muted-foreground md:text-lg">{s.desc}</p>
                  </div>
                </div>
                {/* the last card carries the soft blue glow from the vid */}
                {i === journeySteps.length - 1 && (
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-primary/25 to-transparent" />
                )}
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* ================= SPARK ARENA LEADERBOARD ================= */}
      <Leaderboard />

      {/* ================= MOST LOVED FROM THE NETWORK ================= */}
      <TrendingNow />

      <Footer />
    </div>
  );
}
