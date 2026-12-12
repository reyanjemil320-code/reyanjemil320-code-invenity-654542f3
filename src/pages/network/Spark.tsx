import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Flame, Lightbulb, Loader2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { fetchInventions, type Invention } from "@/lib/api";
import { AutoVideo } from "@/components/home/TrendingNow";

/**
 * Spark — a vertical reel of the demo videos inventors shared on their
 * inventions. Swipe through, tap through to the invention page.
 */
export default function Spark() {
  const [videos, setVideos] = useState<Invention[]>([]);
  const [loading, setLoading] = useState(true);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    fetchInventions({ limit: 100 })
      .then((list) => {
        if (!cancelled) setVideos(list.filter((i) => i.video_url));
      })
      .catch(() => {
        /* leave empty on transient errors */
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="relative h-[calc(100vh-4rem-4rem)] md:h-[calc(100vh-4rem)]">
      <div className="absolute right-4 top-4 z-20">
        <Button asChild size="icon" variant="secondary" className="rounded-full" aria-label="Post an invention with a video">
          <Link to="/post" data-cursor="Post yours">
            <Upload className="h-4 w-4" />
          </Link>
        </Button>
      </div>

      {loading ? (
        <div className="flex h-full items-center justify-center gap-3 text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin text-accent" />
          <span className="text-sm">Loading sparks…</span>
        </div>
      ) : videos.length === 0 ? (
        <div className="flex h-full snap-y snap-mandatory items-center justify-center overflow-y-scroll bg-black/90 px-4">
          <div className="glass-strong card-lift max-w-md rounded-3xl border border-border/60 p-10 text-center">
            <div className="animate-antigravity mx-auto mb-4 w-fit">
              <div className="glow-gold mx-auto flex h-16 w-16 items-center justify-center rounded-3xl border border-accent/40 bg-accent/10">
                <Flame className="text-accent h-8 w-8" />
              </div>
            </div>
            <h2 className="mb-2 text-xl font-bold text-white">
              No sparks yet — <span className="gold-text">light the first one</span>
            </h2>
            <p className="mx-auto max-w-sm text-sm text-muted-foreground">
              Post an invention with a demo video and it will play here for the whole network.
            </p>
            <Button asChild className="btn-shine mt-6 rounded-full bg-gradient-primary">
              <Link to="/post">
                <Lightbulb className="mr-2 h-4 w-4" /> Post an invention
              </Link>
            </Button>
          </div>
        </div>
      ) : (
        <div ref={containerRef} className="h-full snap-y snap-mandatory overflow-y-scroll bg-black/90">
          {videos.map((inv) => (
            <div key={inv.id} className="relative flex h-full snap-start items-center justify-center px-4 py-6">
              <div className="relative aspect-[9/16] max-h-full w-auto max-w-[min(92vw,480px)] overflow-hidden rounded-3xl border border-accent/20 bg-black md:aspect-video">
                <AutoVideo src={inv.video_url as string} poster={inv.cover_image_url} />
                <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/40 to-transparent p-5 pt-12">
                  <Link
                    to={`/inventions/${inv.id}`}
                    data-cursor="Open the invention"
                    className="pointer-events-auto block"
                  >
                    <p className="gold-text text-[10px] font-bold uppercase tracking-[0.18em]">
                      {(inv.category ?? "").replace(/_/g, " ")}
                    </p>
                    <h2 className="mt-1 text-lg font-bold text-white leading-snug hover:text-accent">{inv.title}</h2>
                    <p className="mt-1 line-clamp-2 text-xs text-white/70">{inv.description}</p>
                  </Link>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
