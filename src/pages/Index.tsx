import { useEffect, useState } from "react";
import { ArrowRight, Lightbulb, Network, Brain, Zap, Users, Compass, ArrowUpRight, MessagesSquare, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Link } from "react-router-dom";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { NeuronBulb } from "@/components/NeuronBulb";
import Marquee from "@/components/Marquee";
import FeatureDeck, { type DeckItem } from "@/components/anim/FeatureDeck";
import Leaderboard from "@/components/home/Leaderboard";
import TrendingNow from "@/components/home/TrendingNow";
import { fetchJson, type SiteStats } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";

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

// The gallery - every numbered space from the reference video:
// Network, Arena, AI, the club, and the full archive.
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

// The journey - vertical steps, as in the vid.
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
  const { user, isAdmin } = useAuth();

  // The AI Brainstorm is admin-only. The deck keeps its four sentences for
  // everyone — the feedback one simply points guests at The Network, where
  // the community votes and comments live — and the gallery hides the AI
  // card entirely for non-admins.
  const deckItems = isAdmin
    ? features
    : features.map((f) => (f.to === "/ai-brainstorm" ? { ...f, to: "/network" } : f));
  const galleryItems = isAdmin ? gallery : gallery.filter((g) => g.to !== "/ai-brainstorm");

  const [stats, setStats] = useState({ inventors: 0, ideas: 0, collabs: 0 });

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
      <Navbar />

      {/* ================= HERO =================
          ONE background for the whole page: no section tints, no divider
          lines, no animated layers - content over a single colour, top to
          bottom. Static render: the page is usable the instant it paints. */}
      <section className="relative overflow-hidden">
        <div className="relative mx-auto max-w-7xl px-4 py-14 md:px-6 md:py-20 lg:py-24">
          <div className="grid items-center gap-12 lg:grid-cols-2">
            <div>
              <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-accent/40 bg-accent/10 px-4 py-1.5 text-xs font-semibold tracking-wide gold-text">
                WHERE INVENTORS CONNECT
              </div>
              <h1 className="text-3xl font-bold leading-[1.08] md:text-5xl lg:text-6xl">
                Invent.{" "}
                <span className="gradient-text inline-block">Connect.</span>
                <br />
                <span className="gold-text inline-block">Inspire.</span>
              </h1>
              <p className="mt-5 max-w-xl text-base leading-relaxed text-muted-foreground md:text-lg">
                Invenity is the home for breakthrough thinkers. Share your inventions, find collaborators, get AI-powered feedback, and bring world-changing ideas to life &mdash; together.
              </p>
              <div className="mt-8 flex flex-wrap gap-4">
                <Button asChild size="lg" className="gap-2 rounded-full bg-gradient-primary px-7 text-base font-bold">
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
                  className="rounded-full border-accent/50 px-7 text-base font-semibold text-accent transition-smooth hover:border-accent hover:bg-accent/10 hover:text-accent"
                >
                  <Link to="/browse" data-cursor="Browse inventions">
                    <Lightbulb className="h-4 w-4" /> Explore Inventions
                  </Link>
                </Button>
              </div>
              <div className="mt-8 grid grid-cols-3 gap-4 text-sm sm:flex sm:flex-wrap sm:gap-10">
                {[
                  { n: stats.inventors.toLocaleString(), l: "Inventors" },
                  { n: stats.ideas.toLocaleString(), l: "Ideas posted" },
                  { n: stats.collabs.toLocaleString(), l: "Connections" },
                ].map((s) => (
                  <div key={s.l} className="cursor-default">
                    <div className="text-xl font-bold sm:text-2xl">{s.n}</div>
                    <div className="text-xs uppercase tracking-wider text-muted-foreground sm:text-sm">{s.l}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* the emblem - the golden bulb. Static-first: the canvas only
                runs while the emblem is on screen. */}
            <div className="relative flex items-center justify-center">
              <div className="absolute inset-0 scale-150 bg-glow-radial blur-3xl" aria-hidden="true" />
              <NeuronBulb />
            </div>
          </div>
        </div>
      </section>

      {/* ================= MARQUEE ================= */}
      <Marquee />

      {/* ================= FEATURES - the reference-video deck ================= */}
      <section className="relative overflow-hidden py-8 md:py-12">
        <FeatureDeck
          items={deckItems}
          heading={
            <>
              Everything inventors need, <span className="gold-text">in one place</span>
            </>
          }
          sub="From spark to prototype, Invenity gives you the tools and community to make it real."
        />
      </section>

      {/* ================= THE GALLERY ================= */}
      <section className="relative px-4 py-10 md:px-6">
        <div className="mx-auto grid max-w-7xl gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {galleryItems.map((g) => (
            <div
              key={g.num}
              className="relative overflow-hidden rounded-2xl border border-border/60 bg-card/80 p-6 elegant-shadow"
            >
              <div className="mb-6 flex items-start justify-between">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-accent/40 bg-accent/10 text-accent">
                  <g.icon className="h-5 w-5" />
                </span>
                <span className="text-5xl font-bold leading-none text-muted-foreground/15 md:text-6xl">{g.num}</span>
              </div>
              <h3 className="mb-2 text-xl font-bold">{g.title}</h3>
              <p className="text-sm leading-relaxed text-muted-foreground md:text-base">{g.desc}</p>
              <Link
                to={g.to}
                data-cursor={g.cursor}
                className="mt-6 inline-flex w-fit items-center gap-1.5 text-sm font-semibold tracking-[0.12em] text-accent transition-smooth hover:text-[#FFE29A]"
              >
                Enter space <ArrowUpRight className="h-4 w-4" />
              </Link>
            </div>
          ))}
        </div>
      </section>

      {/* ================= FROM IDEA TO IMPACT IN 3 STEPS ================= */}
      <section className="relative px-4 pb-20 pt-6 md:px-6">
        <div className="mx-auto mb-12 h-0.5 w-full max-w-7xl rounded-full bg-gradient-to-r from-transparent via-accent/80 to-transparent" />

        <div className="mx-auto grid max-w-7xl gap-12 lg:grid-cols-2 lg:gap-20">
          <div className="lg:sticky lg:top-28 lg:self-start">
            <h2 className="text-3xl font-bold leading-tight md:text-4xl">
              From idea to impact in <span className="text-primary">3</span> <span className="gold-text">steps</span>
            </h2>
            <p className="mt-5 max-w-md text-base leading-relaxed text-muted-foreground md:text-lg">
              The headline stays while the steps scroll past &mdash; the community does the heavy lifting after that.
            </p>
          </div>

          <div className="flex flex-col gap-8">
            {journeySteps.map((s, i) => (
              <div
                key={s.num}
                className="relative overflow-hidden rounded-2xl border border-border/60 bg-card/80 p-7 md:p-8"
              >
                <div className="flex items-start gap-6">
                  <span className="text-5xl font-bold leading-none gold-text md:text-6xl">{s.num}</span>
                  <div>
                    <h3 className="mb-2 text-lg font-bold md:text-xl">{s.title}</h3>
                    <p className="text-sm leading-relaxed text-muted-foreground md:text-base">{s.desc}</p>
                  </div>
                </div>
                {i === journeySteps.length - 1 && (
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-primary/25 to-transparent" />
                )}
              </div>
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
