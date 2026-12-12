import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Compass, Lightbulb, Loader2 } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Card } from "@/components/ui/card";
import { fetchNetworkPosts, type NetworkPost } from "@/lib/api";

/**
 * Explore — the visual wall of The Network: every photo post and shared
 * invention from across the community, freshest first.
 */
export default function Explore() {
  const [posts, setPosts] = useState<NetworkPost[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    fetchNetworkPosts({ limit: 100 })
      .then((list) => {
        if (!cancelled) setPosts(list);
      })
      .catch(() => {
        /* leave the wall empty on transient errors */
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const withImages = posts.filter((p) => p.image_url || p.invention?.cover_image_url);

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6">
      <div className="animate-rise mb-6 flex items-center gap-3">
        <Compass className="text-accent h-5 w-5" />
        <h1 className="text-2xl font-bold">Explore</h1>
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-3 py-16 text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin text-accent" />
          <span className="text-sm">Loading the wall…</span>
        </div>
      ) : withImages.length === 0 ? (
        <Card className="glass-strong card-lift animate-rise p-10 text-center">
          <div className="animate-antigravity mx-auto mb-4 w-fit">
            <div className="glow-gold mx-auto flex h-16 w-16 items-center justify-center rounded-3xl border border-accent/40 bg-accent/10">
              <Compass className="text-accent h-8 w-8" />
            </div>
          </div>
          <h2 className="mb-2 text-xl font-bold">
            The wall fills as the <span className="gold-text">network posts</span>
          </h2>
          <p className="mx-auto max-w-sm text-sm text-muted-foreground">
            Photo posts and shared inventions from across the community appear here.
            Post something with a photo on the feed to open the wall.
          </p>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {withImages.map((post) => {
            const img = post.image_url ?? post.invention?.cover_image_url ?? null;
            const name = post.author.display_name || post.author.username || "Inventor";
            return (
              <Link
                key={post.id}
                to={post.invention ? `/inventions/${post.invention.id}` : "/network/feed"}
                className="group transition-smooth overflow-hidden rounded-3xl border border-border/60 hover:border-accent/50"
                data-cursor={post.invention ? "See the invention" : "See the post"}
              >
                <div className="relative aspect-[4/3] overflow-hidden bg-secondary/40">
                  {img ? (
                    <img
                      src={img}
                      alt={post.invention?.title ?? "Network post"}
                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                      loading="lazy"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center">
                      <Lightbulb className="h-8 w-8 text-accent/50" />
                    </div>
                  )}
                  {post.invention && (
                    <span className="gold-text absolute bottom-2 left-2 rounded-full bg-background/80 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider backdrop-blur-sm">
                      invention
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2.5 p-3">
                  <Avatar className="h-7 w-7 border border-accent/30">
                    {post.author.avatar_url && <AvatarImage src={post.author.avatar_url} alt={name} />}
                    <AvatarFallback className="bg-primary/10 text-[10px] font-bold text-primary">
                      {name.slice(0, 1).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  <p className="line-clamp-1 flex-1 text-xs text-muted-foreground">
                    <span className="font-semibold text-foreground">{name}</span>
                    {" · "}
                    {post.body.length > 60 ? `${post.body.slice(0, 60)}…` : post.body}
                  </p>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
