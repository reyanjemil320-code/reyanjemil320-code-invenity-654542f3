import { useEffect, useState } from "react";
import { ArrowRight, Sparkles, Lightbulb, Network, Brain, Zap, Users, Compass, ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { motion } from "framer-motion";
import { Link } from "react-router-dom";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { NeuronBulb } from "@/components/NeuronBulb";
import Marquee from "@/components/Marquee";
import Particles from "@/components/vfx/Particles";
import GoldContours from "@/components/anim/GoldContours";
import OrbitRing from "@/components/anim/OrbitRing";
import FeatureConstellation from "@/components/anim/FeatureConstellation";
import ScrollPin, { ScrollPinPanel } from "@/components/anim/ScrollPin";
import Leaderboard from "@/components/home/Leaderboard";
import TrendingNow from "@/components/home/TrendingNow";
import { fetchJson, type SiteStats } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import { useTheme } from "@/components/theme-provider";

// The two static feature cards - Showcase and Connect only. AI Brainstorm
// and Spark Arena live in the sideways gallery below (they were duplicated
// here before, which made the page feel like the same data twice).
const features = [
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

  useEffect(() => {
    const loadStats = async () => {
      try {
        const s = await fetchJson<SiteStats>("/api/stats");
        setStats({ inventors: s.inventors, ideas: s.ideas, collabs: s.collabs });
      } catch {
        setStats({ inventors: 0, ideas: 0, collabs: 0 });
      }
    };
    void loadStats();
  }, []);

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Navbar />

      {/* ================= HERO ================= */}
      <section className="relative overflow-hidden bg-gradient-hero">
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
        <div className="absolute inset-0 bg-gradient-mesh pointer-events-none" />

        {/* drifting nebulae */}
        <div className="pointer-events-none absolute -top-24 -left-24 h-80 w-80 rounded-full bg-primary/25 blur-3xl animate-blob" />
        <div className="pointer-events-none absolute top-1/3 -right-24 h-96 w-96 rounded-full bg-accent/15 blur-3xl animate-blob" style={{ animationDelay: "4s" }} />
        <div className="pointer-events-none absolute bottom-0 left-1/3 h-72 w-72 rounded-full bg-primary-glow/10 blur-3xl animate-blob" style={{ animationDelay: "8s" }} />

        <div className="relative mx-auto max-w-7xl px-4 py-20 md:px-6 md:py-32 lg:py-40">
          <div className="grid items-center gap-12 lg:grid-cols-2">
            <motion.div initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}>
              <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-accent/40 bg-accent/10 px-4 py-1.5 text-xs font-semibold tracking-wide gold-text">
                <Sparkles className="h-3.5 w-3.5" />
                WHERE INVENTORS CONNECT
              </div>
              <h1 className="text-4xl font-bold leading-[1.05] md:text-6xl lg:text-7xl">
                Invent. <span className="gradient-text animate-gradient">Connect.</span>
                <br />
                <span className="gold-text">Inspire.</span>
              </h1>
              <p className="mt-6 max-w-xl text-lg leading-relaxed text-muted-foreground md:text-xl">
                Invenity is the home for breakthrough thinkers. Share your inventions, find collaborators, get AI-powered feedback, and bring world-changing ideas to life &mdash; together.
              </p>
              <div className="mt-10 flex flex-wrap gap-4">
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
              </div>
              <div className="mt-10 grid grid-cols-3 gap-4 text-sm sm:flex sm:flex-wrap sm:gap-10">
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
              </div>
            </motion.div>

            {/* The living emblem - bulb with its orbiting satellite system, neurons firing */}
            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.9, delay: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="relative flex items-center justify-center"
            >
              <div className="absolute inset-0 scale-150 bg-glow-radial blur-3xl" aria-hidden="true" />
              <OrbitRing />
              <NeuronBulb />
            </motion.div>
          </div>
        </div>

        <div className="divider-gold" />
      </section>

      {/* ================= MARQUEE ================= */}
      <Marquee />

      {/* ================= FEATURES ================= */}
      <section className="relative overflow-hidden px-4 py-20 md:px-6 md:py-28">
        {/* the hero's golden web, alive behind the features - nodes, filaments
            and travelling light, straight from the reference artwork */}
        <FeatureConstellation className="absolute inset-0" />
        <div className="absolute inset-0 starfield opacity-30 pointer-events-none" />
        {/* the emblem's orbit system rides behind the heading - dashed ring
            and the five icon satellites, dimmed so the cards stay readable */}
        <div className="pointer-events-none absolute inset-0 opacity-25" aria-hidden="true">
          <OrbitRing />
        </div>
        <div className="relative mx-auto max-w-7xl">
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-80px" }}
            transition={{ duration: 0.7 }}
            className="mx-auto mb-16 max-w-2xl text-center"
          >
            <h2 className="text-3xl font-bold md:text-5xl">
              Everything inventors need, <span className="gold-text">in one place</span>
            </h2>
            <p className="mt-4 text-lg text-muted-foreground">
              From spark to prototype, Invenity gives you the tools and community to make it real.
            </p>
          </motion.div>
          <div className="mx-auto grid max-w-4xl gap-6 md:grid-cols-2">
            {features.map((f, i) => (
              <motion.div
                key={f.title}
                initial={{ opacity: 0, y: 24 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "-60px" }}
                transition={{ duration: 0.55, delay: i * 0.1 }}
                className="animate-antigravity h-full"
                style={{ animationDelay: `${i * 1.2}s` }}
              >
                <Card data-cursor={f.cursor} className="card-lift anim-frame group h-full cursor-default bg-card/70 p-6 backdrop-blur-sm">
                  <div className="mb-4 inline-flex h-12 w-12 items-center justify-center rounded-xl border border-accent/30 bg-accent/10 text-accent transition-smooth group-hover:scale-110 group-hover:glow-gold">
                    <f.icon className="h-6 w-6" />
                  </div>
                  <h3 className="mb-2 text-lg font-semibold">{f.title}</h3>
                  <p className="text-sm leading-relaxed text-muted-foreground">{f.desc}</p>
                </Card>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* ================= THE SIDEWAYS GALLERY ================= */}
      <section className="relative">
        <div className="absolute inset-0 bg-gradient-mesh opacity-40 pointer-events-none" />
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
