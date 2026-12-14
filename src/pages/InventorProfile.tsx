import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowRight, Loader2, Lightbulb, Zap } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { fetchInventions, type Invention } from "@/lib/api";
import { BULB_ART } from "@/assets/bulb-art";

/**
 * A public inventor profile - the account behind a spark. The structure
 * rhymes with the short-video profiles everyone knows (big identity
 * header, then the maker's grid of posts) but everything on it speaks
 * Invenity: sparks, the Network, the Arena. Tap a spark to read it.
 */
export default function InventorProfile() {
  const { userId } = useParams<{ userId: string }>();
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [inventions, setInventions] = useState<Invention[]>([]);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (!userId) return;
      setLoading(true);
      setFailed(false);
      try {
        const rows = await fetchInventions({ author: userId, limit: 60 });
        if (!cancelled) setInventions(rows);
      } catch {
        if (!cancelled) setFailed(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const author = inventions.find((inv) => inv.author)?.author ?? null;
  const name = author?.display_name || "Inventor";
  const handle = author?.username ? `@${author.username}` : null;

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Navbar />

      <main className="relative flex-1">
        <div className="bg-gradient-mesh pointer-events-none absolute inset-0 opacity-40" />

        <div className="relative mx-auto max-w-6xl px-4 py-10 md:px-6 md:py-14">
          {/* identity header */}
          <section className="animate-rise relative overflow-hidden rounded-[2rem] border border-accent/20 bg-gradient-hero p-6 md:p-10">
            <div className="starfield pointer-events-none absolute inset-0 opacity-40" />
            <div className="pointer-events-none absolute -top-20 -left-20 h-64 w-64 rounded-full bg-accent/15 blur-3xl animate-blob" />
            <div className="relative flex flex-col items-center gap-6 text-center md:flex-row md:items-center md:text-left">
              <Avatar className="h-24 w-24 border-2 border-accent/50 ring-4 ring-accent/10 md:h-28 md:w-28">
                <AvatarFallback className="bg-primary/15 text-3xl font-bold text-primary">
                  {name.slice(0, 1).toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0 flex-1">
                <h1 className="gradient-text text-3xl font-bold md:text-4xl">{name}</h1>
                {handle && <p className="gold-text mt-1 text-sm font-medium">{handle}</p>}
                <p className="mt-2 text-muted-foreground">
                  An inventor sharing sparks on The Network &mdash; prototypes,
                  experiments and ideas taking shape.
                </p>
              </div>
              <div className="flex shrink-0 gap-3 text-center">
                <Card className="card-lift px-6 py-4">
                  <p className="text-shine text-2xl font-bold">{inventions.length}</p>
                  <p className="text-xs uppercase tracking-wider text-muted-foreground">Sparks</p>
                </Card>
                <Card className="card-lift px-6 py-4">
                  <p className="text-shine text-2xl font-bold">
                    {inventions.reduce((sum, inv) => sum + (inv.views || 0), 0).toLocaleString()}
                  </p>
                  <p className="text-xs uppercase tracking-wider text-muted-foreground">Views</p>
                </Card>
              </div>
            </div>
          </section>

          {/* the maker's grid */}
          <section className="mt-10">
            <h2 className="mb-6 flex items-center gap-2 text-xl font-bold md:text-2xl">
              <Zap className="h-5 w-5 text-accent" />
              Their sparks
            </h2>

            {loading ? (
              <div className="flex items-center justify-center gap-3 p-16 text-muted-foreground">
                <Loader2 className="h-5 w-5 animate-spin text-accent" />
                <span className="text-sm">Opening their workshop&hellip;</span>
              </div>
            ) : failed ? (
              <Card className="glass-strong mx-auto max-w-lg p-8 text-center">
                <Lightbulb className="mx-auto h-6 w-6 text-accent" />
                <p className="mt-3 font-semibold">The Network is out of reach here.</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  This workspace isn't connected to the Invenity servers - open the
                  live site to browse every spark.
                </p>
                <Button asChild variant="outline" className="mt-5 rounded-full border-accent/40">
                  <Link to="/browse">Back to the archive</Link>
                </Button>
              </Card>
            ) : inventions.length === 0 ? (
              <Card className="glass-strong mx-auto max-w-lg p-8 text-center">
                <Lightbulb className="mx-auto h-6 w-6 text-accent" />
                <p className="mt-3 font-semibold">No sparks shared yet.</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  This inventor is still in the workshop - check back soon.
                </p>
                <Button asChild variant="outline" className="mt-5 rounded-full border-accent/40">
                  <Link to="/browse">Explore other sparks</Link>
                </Button>
              </Card>
            ) : (
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {inventions.map((inv, i) => (
                  <Link
                    key={inv.id}
                    to={`/inventions/${inv.id}`}
                    data-cursor="Open this spark"
                    className="animate-rise group overflow-hidden rounded-[1.4rem] border border-border/60 bg-card/80 backdrop-blur-xl transition-smooth hover:border-accent/40 hover:shadow-[var(--shadow-gold)]"
                    style={{ animationDelay: `${Math.min(i, 8) * 0.08}s` }}
                  >
                    <div className="relative aspect-[4/3] overflow-hidden bg-secondary/40">
                      {inv.cover_image_url ? (
                        <img
                          src={inv.cover_image_url}
                          alt={inv.title}
                          loading="lazy"
                          className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.05]"
                        />
                      ) : inv.video_url ? (
                        <video
                          src={inv.video_url}
                          muted
                          loop
                          playsInline
                          preload="metadata"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center">
                          <img src={BULB_ART} alt="" className="max-h-[65%] object-contain opacity-80" />
                        </div>
                      )}
                    </div>
                    <div className="p-4">
                      <p className="gold-text text-[11px] font-semibold uppercase tracking-[0.14em]">
                        {(inv.category ?? "").replace(/_/g, " ")}
                      </p>
                      <h3 className="mt-1 truncate font-semibold">{inv.title}</h3>
                      <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                        <Zap className="h-3 w-3 text-accent/70" />
                        {inv.views.toLocaleString()} views
                        <span className="ml-auto inline-flex items-center gap-0.5 text-accent opacity-0 transition-smooth group-hover:opacity-100">
                          Read <ArrowRight className="h-3 w-3" />
                        </span>
                      </p>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </section>
        </div>
      </main>

      <Footer />
    </div>
  );
}
