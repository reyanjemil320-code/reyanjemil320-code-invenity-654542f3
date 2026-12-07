import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { Trophy, Zap, ArrowUpRight, Swords } from "lucide-react";
import { fetchInventions, fetchVotesTally, type Invention } from "@/lib/api";
import { useTheme } from "@/components/theme-provider";

/**
 * SPARK ARENA LEADERBOARD - live from the arena's vote tally.
 * Every head-to-head battle in Spark Arena casts a vote; the ideas with
 * the most wins rise here. Rows draw in as the section scrolls into view,
 * the score bars fill like the reference video's stat lines, and the
 * whole board links straight into the arena.
 *
 * RAM discipline: one fetch pair on mount, CSS/transform animations only,
 * no intervals, no canvases.
 */

const RANK_STYLE = [
  { ring: "border-accent/70", chip: "bg-accent text-[hsl(228_60%_6%)]", glow: "shadow-[0_0_28px_-6px_hsl(42_96%_58%/0.8)]" },
  { ring: "border-foreground/25", chip: "bg-foreground/80 text-background", glow: "" },
  { ring: "border-primary/50", chip: "bg-primary text-white", glow: "" },
];

export default function Leaderboard() {
  const [inventions, setInventions] = useState<Invention[]>([]);
  const [tally, setTally] = useState<Record<string, number>>({});
  const [loaded, setLoaded] = useState(false);
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";

  useEffect(() => {
    let alive = true;
    Promise.all([fetchInventions({ limit: 40 }), fetchVotesTally()])
      .then(([items, votes]) => {
        if (!alive) return;
        setInventions(items);
        setTally(votes);
      })
      .catch(() => {})
      .finally(() => alive && setLoaded(true));
    return () => {
      alive = false;
    };
  }, []);

  const rows = useMemo(() => {
    const scored = inventions
      .map((item) => ({ item, score: tally[item.id] ?? 0 }))
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 5);
    // no votes yet - fall back to the most viewed ideas so the board is alive
    if (scored.length >= 3) return scored;
    const viewed = inventions
      .filter((i) => !scored.some((s) => s.item.id === i.id))
      .sort((a, b) => b.views - a.views)
      .slice(0, 5 - scored.length)
      .map((item) => ({ item, score: tally[item.id] ?? 0 }));
    return [...scored, ...viewed].slice(0, 5);
  }, [inventions, tally]);

  const top = rows[0]?.score ?? 0;

  return (
    <section className="relative px-4 py-20 md:px-6 md:py-28" aria-label="Spark Arena leaderboard">
      <div className="mx-auto max-w-5xl">
        <motion.div
          initial={{ opacity: 0, y: 28 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-80px" }}
          transition={{ duration: 0.75, ease: [0.22, 1, 0.36, 1] }}
          className="mb-12 flex flex-col items-start justify-between gap-6 md:flex-row md:items-end"
        >
          <div>
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-accent/40 bg-accent/10 px-4 py-1.5 text-xs font-semibold tracking-wide gold-text">
              <Swords className="h-3.5 w-3.5" /> SPARK ARENA &mdash; LIVE STANDINGS
            </div>
            <h2 className="text-3xl font-bold md:text-5xl">
              The strongest ideas, <span className="gold-text">voted by inventors</span>
            </h2>
            <p className="mt-3 max-w-xl text-lg text-muted-foreground">
              Two ideas enter, one spark flies. Every arena battle moves this board in real time.
            </p>
          </div>
          <Link
            to="/spark-arena"
            data-cursor="Enter the arena"
            className="group inline-flex items-center gap-1.5 rounded-full border border-accent/50 px-5 py-2.5 text-sm font-semibold text-accent transition-smooth hover:bg-accent/10 hover:glow-gold"
          >
            Vote in the arena <ArrowUpRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
          </Link>
        </motion.div>

        <div className="overflow-hidden rounded-3xl border border-border/60 bg-card/70 backdrop-blur-xl elegant-shadow">
          {!loaded ? (
            <div className="flex items-center gap-3 px-8 py-14 text-muted-foreground">
              <Zap className="h-4 w-4 animate-pulse text-accent" /> Reading the arena&hellip;
            </div>
          ) : rows.length === 0 ? (
            <div className="px-8 py-14 text-center text-muted-foreground">
              No battles yet &mdash; be the first spark.{" "}
              <Link to="/spark-arena" className="gold-text font-semibold">Open the arena</Link>
            </div>
          ) : (
            <ol className="divide-y divide-border/50">
              {rows.map(({ item, score }, i) => {
                const pct = top > 0 ? Math.max(8, Math.round((score / top) * 100)) : 8;
                const rank = RANK_STYLE[i] ?? RANK_STYLE[2];
                return (
                  <motion.li
                    key={item.id}
                    initial={{ opacity: 0, x: -28 }}
                    whileInView={{ opacity: 1, x: 0 }}
                    viewport={{ once: true, margin: "-40px" }}
                    transition={{ duration: 0.55, delay: i * 0.09, ease: [0.22, 1, 0.36, 1] }}
                  >
                    <Link
                      to={`/inventions/${item.id}`}
                      data-cursor={i === 0 ? "The reigning spark" : "See the idea"}
                      className="group flex items-center gap-4 px-5 py-5 transition-smooth hover:bg-accent/5 md:gap-6 md:px-8"
                    >
                      <span
                        className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border text-base font-extrabold ${rank.ring} ${rank.chip} ${i === 0 ? rank.glow : ""}`}
                      >
                        {i === 0 ? <Trophy className="h-5 w-5" /> : String(i + 1).padStart(2, "0")}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-4">
                          <h3 className="truncate text-base font-semibold md:text-lg">{item.title}</h3>
                          <span className="shrink-0 text-sm font-bold gold-text md:text-base">
                            {score} {score === 1 ? "win" : "wins"}
                          </span>
                        </div>
                        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                          <motion.div
                            className={`h-full rounded-full ${i === 0 ? "bg-gradient-gold" : isDark ? "bg-accent/50" : "bg-accent/60"}`}
                            initial={{ width: 0 }}
                            whileInView={{ width: `${pct}%` }}
                            viewport={{ once: true }}
                            transition={{ duration: 1.1, delay: 0.25 + i * 0.1, ease: [0.22, 1, 0.36, 1] }}
                          />
                        </div>
                        <p className="mt-1.5 truncate text-xs text-muted-foreground md:text-sm">
                          {item.author?.display_name || item.author?.username || "Anonymous inventor"} &middot; {item.category}
                        </p>
                      </div>
                      <ArrowUpRight className="h-4 w-4 shrink-0 text-muted-foreground transition-smooth group-hover:text-accent" />
                    </Link>
                  </motion.li>
                );
              })}
            </ol>
          )}
        </div>
      </div>
    </section>
  );
}
