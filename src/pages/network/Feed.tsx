import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowUpRight, Heart, Image as ImageIcon, Lightbulb, Loader2, Rocket, Send, Sparkles } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/useAuth";
import { fetchInvention, type InventionDetail } from "@/lib/api";
import { AutoVideo } from "@/components/home/TrendingNow";

/**
 * The Network feed goes live with the Turso-backed social tables
 * (posts, comments, likes). Until then: a graceful pre-launch state
 * with zero dead Supabase calls.
 *
 * Arriving from the home page with ?open=<post id> the feed greets you
 * with that spark in a spotlight - watch it here, then one tap takes
 * you on to the inventor's account.
 */

/** The spark you tapped on the home page, staged here in The Network. */
function HomeSpotlight() {
  const [params] = useSearchParams();
  const openId = params.get("open");
  const [detail, setDetail] = useState<InventionDetail | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setDetail(null);
    setFailed(false);
    if (!openId) return;
    let cancelled = false;
    fetchInvention(openId)
      .then((d) => {
        if (!cancelled) setDetail(d);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [openId]);

  if (!openId || failed) return null;

  if (!detail) {
    return (
      <Card className="glass-strong animate-rise mb-6 flex items-center justify-center gap-3 p-8 text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin text-accent" />
        <span className="text-sm">Fetching the spark you tapped&hellip;</span>
      </Card>
    );
  }

  const { invention, author } = detail;
  const inventorName = author?.display_name || invention.author?.display_name || "Inventor";
  const initial = inventorName.slice(0, 1).toUpperCase();
  const accountTo = `/inventor/${invention.user_id}`;

  return (
    <Card className="glass-strong animate-rise mb-6 overflow-hidden p-0">
      <div className="flex items-center gap-2 border-b border-border/60 px-5 py-3">
        <Sparkles className="h-4 w-4 text-accent" />
        <span className="text-xs font-bold uppercase tracking-[0.16em] gold-text">
          Brought over from the home page
        </span>
      </div>

      <div className="grid gap-0 sm:grid-cols-[minmax(0,1fr)_auto]">
        {/* the spark itself - video autoplays here just like it did at home */}
        <div className="relative aspect-video w-full overflow-hidden bg-secondary/40 sm:aspect-auto sm:min-h-[220px]">
          {invention.video_url ? (
            <AutoVideo src={invention.video_url} poster={invention.cover_image_url} />
          ) : invention.cover_image_url ? (
            <img
              src={invention.cover_image_url}
              alt={invention.title}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center p-6 text-muted-foreground">
              <Lightbulb className="h-10 w-10 text-accent/60" />
            </div>
          )}
        </div>

        <div className="flex flex-col justify-between gap-4 p-5 sm:w-72">
          <div>
            <h2 className="mb-1 text-lg font-bold leading-snug">{invention.title}</h2>
            <p className="line-clamp-2 text-sm text-muted-foreground">{invention.description}</p>
          </div>

          <div>
            {/* the inventor behind it - the second hop of the journey */}
            <Link
              to={accountTo}
              data-cursor="Open the account"
              className="mb-4 flex items-center gap-3 rounded-2xl border border-accent/30 bg-accent/5 p-3 transition-smooth hover:border-accent/60 hover:bg-accent/10"
            >
              <Avatar className="h-10 w-10 border-2 border-accent/50">
                <AvatarFallback className="bg-primary/20 text-sm font-bold text-primary">
                  {initial}
                </AvatarFallback>
              </Avatar>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{inventorName}</span>
                <span className="gold-text block text-xs">
                  {author?.username ? `@${author.username}` : invention.author?.username ? `@${invention.author.username}` : "@inventor"}
                </span>
              </span>
              <ArrowUpRight className="h-4 w-4 shrink-0 text-accent" />
            </Link>

            <Button asChild className="btn-shine w-full rounded-full bg-gradient-primary">
              <Link to={accountTo} data-cursor="Meet the inventor">
                Open {inventorName.split(" ")[0]}'s account <ArrowUpRight className="ml-2 h-4 w-4" />
              </Link>
            </Button>
          </div>
        </div>
      </div>
    </Card>
  );
}

export default function Feed() {
  const { user } = useAuth();

  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-6">
      <HomeSpotlight />

      <Card className="glass-strong animate-rise mb-6 p-5">
        <div className="flex items-start gap-3">
          <Avatar className="h-10 w-10 border border-accent/30">
            <AvatarFallback className="bg-primary/10 font-bold text-primary">
              {(user?.email || "U").slice(0, 1).toUpperCase()}
            </AvatarFallback>
          </Avatar>
          <div className="flex-1">
            <Textarea
              disabled
              placeholder="The feed opens for posting with the Network update…"
              className="min-h-20 cursor-not-allowed resize-none rounded-2xl border-border/60 opacity-70"
            />
            <div className="mt-3 flex items-center justify-between gap-3">
              <label className="inline-flex cursor-not-allowed items-center gap-2 rounded-full border border-border px-3 py-1.5 text-xs text-muted-foreground opacity-60">
                <ImageIcon className="h-3.5 w-3.5" />
                Photo
              </label>
              <Button disabled size="sm" className="rounded-full">
                <Send className="mr-2 h-3.5 w-3.5" />
                Post
              </Button>
            </div>
          </div>
        </div>
      </Card>

      <Card className="glass-strong card-lift animate-rise p-10 text-center">
        <div className="animate-antigravity mx-auto mb-4 w-fit">
          <div className="glow-gold mx-auto flex h-16 w-16 items-center justify-center rounded-3xl border border-accent/40 bg-accent/10">
            <Rocket className="text-accent h-8 w-8" />
          </div>
        </div>
        <h2 className="mb-2 text-xl font-bold">
          The feed lights up <span className="gold-text">very soon</span>
        </h2>
        <p className="mx-auto max-w-sm text-sm text-muted-foreground">
          Posts, comments, and likes are being re-built on our new database after the migration.
          Meanwhile — showcase a real invention or explore what others are building.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Button asChild className="btn-shine rounded-full bg-gradient-primary">
            <Link to="/post">
              <Lightbulb className="mr-2 h-4 w-4" /> Post an invention
            </Link>
          </Button>
          <Button asChild variant="outline" className="rounded-full border-accent/40 hover:border-accent hover:text-accent">
            <Link to="/browse">Browse inventions</Link>
          </Button>
        </div>
        <div className="mt-8 flex items-center justify-center gap-6 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1"><Heart className="h-3 w-3" /> 0 posts</span>
          <span>·</span>
          <span>Be among the first when it opens</span>
        </div>
      </Card>
    </div>
  );
}
