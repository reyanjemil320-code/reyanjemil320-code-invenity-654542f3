import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Crown, Loader2, Medal, Zap } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { fetchInventions, fetchVotesTally, type Invention } from "@/lib/api";

/**
 * The Spark Arena leaderboard - the inventors whose ideas collected the
 * most community votes. Live data comes straight from the Arena tally;
 * while the real board is still empty, a clearly-marked sample keeps the
 * section alive and shows the shape of things to come.
 */
interface Row {
  inventionId?: string;
  inventorId?: string;
  name: string;
  handle: string;
  title: string;
  votes: number;
  sample?: boolean;
}

const SAMPLE_ROWS: Row[] = [
  { name: "Ada Lumen", handle: "@adalumen", title: "A solar sponge that drinks fog", votes: 128, sample: true },
  { name: "Niko Sparks", handle: "@nikosparks", title: "Pocket wind turbine for balconies", votes: 96, sample: true },
  { name: "Hedy Wavelength", handle: "@heddywl", title: "Mesh radios that hop frequencies", votes: 74, sample: true },
  { name: "Archie Lever", handle: "@archie", title: "A crane that folds into a backpack", votes: 51, sample: true },
  { name: "Vera Gearloose", handle: "@gearloose", title: "Self-watering planter from scrap", votes: 37, sample: true },
];

const rankStyles = [
  { icon: Crown, text: "gold-text" },
  { icon: Medal, text: "text-slate-300" },
  { icon: Medal, text: "text-amber-700" },
];

export default function Leaderboard() {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [sample, setSample] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const [tally, inventions] = await Promise.all([
          fetchVotesTally(),
          fetchInventions({ limit: 60 }),
        ]);
        if (cancelled) return;
        const ranked = inventions
          .map((inv: Invention) => ({ inv, votes: tally[inv.id] ?? 0 }))
          .filter((r) => r.votes > 0)
          .sort((a, b) => b.votes - a.votes)
          .slice(0, 5);
        if (ranked.length === 0) {
          setSample(true);
          setRows(SAMPLE_ROWS);
        } else {
          setRows(
            ranked.map(({ inv, votes }) => ({
              inventionId: inv.id,
              inventorId: inv.user_id,
              name: inv.author?.display_name || "Inventor",
              handle: inv.author?.username ? `@${inv.author.username}` : "@inventor",
              title: inv.title,
              votes,
            })),
          );
        }
      } catch {
        if (!cancelled) {
          setSample(true);
          setRows(SAMPLE_ROWS);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <section className="relative px-4 py-20 md:px-6 md:py-28" aria-label="Spark Arena leaderboard">
      <div className="absolute inset-0 starfield opacity-20 pointer-events-none" />
      <div className="relative mx-auto max-w-4xl">
        <div className="mb-10 text-center">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-accent/40 bg-accent/10 px-4 py-1.5 text-xs font-semibold tracking-wide gold-text">
            <Zap className="h-3.5 w-3.5" />
            SPARK ARENA
          </div>
          <h2 className="text-3xl font-bold md:text-5xl">
            The inventor <span className="gold-text">leaderboard</span>
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-lg text-muted-foreground">
            The most-sparked ideas of the season, ranked by community votes.
            Vote in the Arena to push your favourite up the board.
          </p>
          {sample && (
            <p className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground/80">
              <span className="rounded-full border border-accent/30 px-2 py-0.5 text-accent/80">Sample</span>
              real Arena votes take over automatically
            </p>
          )}
        </div>

        <div className="overflow-hidden rounded-3xl border border-border/60 bg-card/70 backdrop-blur-xl elegant-shadow">
          {loading ? (
            <div className="flex items-center justify-center gap-3 p-14 text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin text-accent" />
              <span className="text-sm">Reading the Arena tally&hellip;</span>
            </div>
          ) : (
            <ol className="divide-y divide-border/50">
              {rows.map((row, i) => {
                const rank = rankStyles[i] ?? null;
                const RankIcon = rank?.icon ?? Medal;
                const inner = (
                  <>
                    <span className="flex w-10 shrink-0 items-center justify-center">
                      <RankIcon className={`h-6 w-6 ${rank ? rank.text : "text-muted-foreground/50"}`} />
                    </span>
                    <Avatar className="h-11 w-11 border-2 border-accent/40 ring-2 ring-accent/10">
                      <AvatarImage src={undefined} alt={row.name} />
                      <AvatarFallback className="bg-primary/15 text-sm font-bold text-primary">
                        {row.name.slice(0, 1).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline gap-2">
                        <span className="truncate font-semibold">{row.name}</span>
                        <span className="gold-text shrink-0 text-xs font-medium">{row.handle}</span>
                      </span>
                      <span className="mt-0.5 block truncate text-sm text-muted-foreground">{row.title}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1.5 rounded-full border border-accent/30 bg-accent/10 px-3 py-1.5 text-sm font-bold text-accent">
                      <Zap className="h-3.5 w-3.5" />
                      {row.votes.toLocaleString()}
                    </span>
                  </>
                );
                const rowClass =
                  "flex items-center gap-4 px-5 py-4 transition-smooth hover:bg-secondary/40 sm:px-7";
                return (
                  <li key={`${row.handle}-${i}`}>
                    {row.inventionId ? (
                      <Link
                        to={`/inventions/${row.inventionId}`}
                        data-cursor="See the invention"
                        className={rowClass}
                      >
                        {inner}
                      </Link>
                    ) : (
                      <div className={`${rowClass} ${row.sample ? "opacity-90" : ""}`}>{inner}</div>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
        </div>

        <p className="mt-5 text-center text-sm text-muted-foreground">
          Two ideas enter, one spark flies.{" "}
          <Link to="/spark-arena" data-cursor="Enter the arena" className="gold-text font-semibold hover:underline">
            Cast your vote in the Arena
          </Link>
        </p>
      </div>
    </section>
  );
}
