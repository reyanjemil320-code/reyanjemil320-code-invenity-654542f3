import { useEffect, useState } from "react";
import { ArrowRight, Sparkles, Lightbulb, Network, Trophy, Brain, Rocket, Zap } from "lucide-react";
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
import ParallaxHeading from "@/components/anim/ParallaxHeading";
import ScrollPin, { ScrollPinPanel } from "@/components/anim/ScrollPin";
import { fetchJson, type SiteStats } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";

const features = [
  {
    icon: Lightbulb,
    title: "Showcase Your Ideas",
    desc: "Post inventions with images and full technical details. Get discovered by collaborators and investors.",
  },
  {
    icon: Network,
    title: "Connect with Inventors",
    desc: "Join The Network \u2014 a feed, profiles, and direct messages built for the inventor community.",
  },
  {
    icon: Brain,
    title: "AI Brainstorm",
    desc: "Bounce ideas off our AI co-creator. Refine concepts, explore use cases, and uncover blind spots instantly.",
  },
  {
    icon: Trophy,
    title: "Spark Arena",
    desc: "Battle ideas head-to-head. The community votes - best inventions rise to the top of the leaderboard.",
  },
];

// The horizontal story panels - exactly the trio from the reference video.
const steps = [
  {
    num: "01",
    icon: Network,
    title: "The Network",
    desc: "A feed built for inventors. Follow sparks, comment on prototypes, and message collaborators directly.",
  },
  {
    num: "02",
    icon: Zap,
    title: "Spark Arena",
    desc: "Two ideas enter, one spark flies. Vote in live idea battles and climb the inventor leaderboard.",
  },
  {
    num: "03",
    icon: Brain,
    title: "AI Brainstorm",
    desc: "A co-creator that gets inventors. Stress test concepts, find blind spots, and sharpen your pitch.",
  },
];

export default function Index() {
  const { user } = useAuth();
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
        {/* interactive antigravity particles - gold dust that dodges the cursor */}
        <Particles
          className="absolute inset-0"
          particleColors={["#F5C242", "#FFE29A", "#ffffff"]}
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

            {/* The living emblem - bulb only, neurons firing */}
            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.9, delay: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="relative flex items-center justify-center"
            >
              <div className="absolute inset-0 scale-150 bg-glow-radial blur-3xl" aria-hidden="true" />
              <NeuronBulb />
            </motion.div>
          </div>
        </div>

        <div className="divider-gold" />
      </section>

      {/* ================= MARQUEE ================= */}
      <Marquee />

      {/* ================= THE HORIZONTAL JOURNEY - pinned, slides sideways ================= */}
      <section className="relative">
        <div className="absolute inset-0 bg-gradient-mesh opacity-40 pointer-events-none" />
        <div className="relative mx-auto max-w-7xl px-4 pb-4 pt-16 md:px-6 md:pt-24">
          <ParallaxHeading text="From idea to impact" className="text-center" />
          <p className="mx-auto -mt-4 max-w-md text-center text-sm uppercase tracking-[0.2em] text-muted-foreground">
            Keep scrolling &mdash; the journey slides sideways
          </p>
        </div>
        <ScrollPin label="Step by step">
          {steps.map((s, i) => (
            <ScrollPinPanel key={s.num}>
              <div className="mb-8 flex items-start justify-between">
                <span className="inline-flex h-12 w-12 items-center justify-center rounded-xl border border-accent/40 bg-accent/10 text-accent glow-gold">
                  <s.icon className="h-6 w-6" />
                </span>
                <span className="text-7xl font-bold leading-none text-muted-foreground/15 md:text-8xl">{s.num}</span>
              </div>
              <h3 className="mb-3 text-2xl font-bold">{s.title}</h3>
              <p className="text-lg leading-relaxed text-muted-foreground">{s.desc}</p>
              {i === steps.length - 1 && (
                <Button
                  asChild
                  className="mt-8 w-fit gap-2 rounded-full bg-gradient-gold px-6 font-bold text-[hsl(228_60%_6%)] glow-gold hover:opacity-90"
                >
                  <Link to="/ai-brainstorm" data-cursor="Ask the AI">
                    Try it now <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
              )}
            </ScrollPinPanel>
          ))}
        </ScrollPin>
      </section>

      {/* ================= FEATURES ================= */}
      <section className="relative px-4 py-20 md:px-6 md:py-28">
        <div className="absolute inset-0 starfield opacity-30 pointer-events-none" />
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
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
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
                <Card className="card-lift anim-frame group h-full cursor-default bg-card/70 p-6 backdrop-blur-sm">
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

      {/* ================= GIANT PARALLAX STRIP ================= */}
      <div className="relative overflow-hidden border-y border-border/40">
        <ParallaxHeading text="Makers of tomorrow" />
      </div>

      {/* ================= CTA ================= */}
      <section className="px-4 py-20 md:px-6 md:py-28">
        <div className="mx-auto max-w-4xl">
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            whileInView={{ opacity: 1, scale: 1 }}
            viewport={{ once: true, margin: "-80px" }}
            transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
          >
            <Card className="relative overflow-hidden border-accent/30 p-10 text-center elegant-shadow md:p-16">
              <div className="absolute inset-0 bg-gradient-primary opacity-[0.06] pointer-events-none" />
              <div className="absolute inset-0 starfield opacity-50 pointer-events-none" />
              <div className="pointer-events-none absolute -top-24 right-1/4 h-56 w-56 rounded-full bg-accent/15 blur-3xl animate-blob" />
              <div className="relative">
                <motion.div animate={{ y: [0, -8, 0] }} transition={{ duration: 4, repeat: Infinity, ease: "easeInOut" }}>
                  <Rocket className="mx-auto mb-6 h-12 w-12 text-accent" />
                </motion.div>
                <h2 className="mb-4 text-3xl font-bold md:text-4xl">
                  Ready to share your <span className="gold-text">breakthrough?</span>
                </h2>
                <p className="mx-auto mb-8 max-w-xl text-lg text-muted-foreground">
                  Join thousands of inventors building the future. Free to start.
                </p>
                <div className="flex flex-wrap justify-center gap-4">
                  <Button asChild size="lg" className="btn-shine gap-2 rounded-full bg-gradient-gold px-8 text-base font-bold text-[hsl(228_60%_6%)] glow-gold hover:opacity-90">
                    <Link to="/auth" data-cursor="Join free">
                      Create your account <Zap className="h-4 w-4" />
                    </Link>
                  </Button>
                  <Button asChild size="lg" variant="outline" className="rounded-full border-accent/50 px-8 text-base font-semibold text-accent hover:border-accent hover:bg-accent/10 hover:text-accent">
                    <Link to="/ai-brainstorm" data-cursor="Ask the AI">Try AI Brainstorm</Link>
                  </Button>
                </div>
              </div>
            </Card>
          </motion.div>
        </div>
      </section>

      <Footer />
    </div>
  );
}
