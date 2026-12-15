import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Compass, Film, Lightbulb, Loader2, UserPlus } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Card } from "@/components/ui/card";
import { fetchNetworkPosts, type NetworkPost } from "@/lib/api";

/**
 * Explore — the visual wall of The Network: every photo, clip and shared
 * invention from across the community, freshest first. Every account on the
 * wall is a card of its own: tap a face anywhere to open that account.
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

  const withMedia = posts.filter(
    (p) => p.image_url || p.video_url || p.invention?.cover_image_url,
  );

  // unique accounts on the wall, ordered by how much they posted
  const accounts = Object.values(
    posts.reduce<Record<string, { userId: string; name: string; username: string | null; avatarUrl: string | null; count: number }>>(
      (acc, post) => {
        const key = post.user_id;
        const name = post.author.display_name || post.author.username || "Inventor";
        if (acc[key]) {
          acc[key].count += 1;
        } else {
          acc[key] = {
            userId: post.user_id,
            name,
            username: post.author.username,
            avatarUrl: post.author.avatar_url,
            count: 1,
          };
        }
        return acc;
      },
      {},
    ),
  ).sort((a, b) => b.count - a.count);

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6">
      <div className="mb-6 flex items-center gap-3">
        <Compass className="text-accent h-5 w-5" />
        <h1 className="text-2xl font-bold">Explore</h1>
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-3 py-16 text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin text-accent" />
          <span className="text-sm">Loading the wall…</span>
        </div>
      ) : withMedia.length === 0 && accounts.length === 0 ? (
        <Card className="p-10 text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-accent/40 bg-accent/10">
            <Compass className="text-accent h-8 w-8" />
          </div>
          <h2 className="mb-2 text-xl font-bold">
            The wall fills as the <span className="gold-text">network posts</span>
          </h2>
          <p className="mx-auto max-w-sm text-sm text-muted-foreground">
            Photos, clips and shared inventions from across the community appear here.
            Post something on the feed to open the wall.
          </p>
        </Card>
      ) : (
        <>
          {/* accounts on the wall — tap any face */}
          {accounts.length > 0 && (
            <section className="mb-8">
              <h2 className="mb-3 flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-muted-foreground">
                <UserPlus className="h-4 w-4 text-accent" />
                Accounts on the wall
              </h2>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {accounts.map((a) => (
                  <Link
                    key={a.userId}
                    to={`/inventor/${a.userId}`}
                    data-cursor="Open the account"
                    className="group flex items-center gap-3 rounded-2xl border border-border/60 bg-card p-3 transition-smooth hover:border-accent/50"
                  >
                    <Avatar className="h-11 w-11 border border-accent/40">
                      {a.avatarUrl ? <AvatarImage src={a.avatarUrl} alt={a.name} /> : null}
                      <AvatarFallback className="bg-primary/10 text-sm font-bold text-primary">
                        {a.name.slice(0, 1).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold group-hover:text-accent">{a.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {a.username ? `@${a.username}` : "Inventor"}{" · "}
                        {a.count === 1 ? "1 post" : `${a.count} posts`}
                      </span>
                    </span>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* the wall */}
          {withMedia.length > 0 && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {withMedia.map((post) => {
                const img = post.image_url ?? post.invention?.cover_image_url ?? null;
                const name = post.author.display_name || post.author.username || "Inventor";
                return (
                  <Card
                    key={post.id}
                    className="overflow-hidden p-0 transition-smooth hover:border-accent/50"
                  >
                    <Link
                      to={post.invention ? `/inventions/${post.invention.id}` : "/network/feed"}
                      data-cursor={post.invention ? "See the invention" : "See the post"}
                      className="block"
                    >
                      <div className="relative aspect-[4/3] overflow-hidden bg-secondary/40">
                        {post.video_url ? (
                          <video
                            src={post.video_url}
                            muted
                            playsInline
                            preload="metadata"
                            className="h-full w-full object-cover"
                          />
                        ) : img ? (
                          <img
                            src={img}
                            alt={post.invention?.title ?? "Network post"}
                            className="h-full w-full object-cover"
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
                        {post.video_url && (
                          <span className="absolute bottom-2 right-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-sm">
                            <Film className="h-3.5 w-3.5" />
                          </span>
                        )}
                      </div>
                    </Link>
                    <div className="flex items-center gap-2.5 p-3">
                      {/* the account behind this post — tappable on its own */}
                      <Link
                        to={`/inventor/${post.user_id}`}
                        data-cursor="Open the account"
                        className="flex min-w-0 flex-1 items-center gap-2.5"
                      >
                        <Avatar className="h-7 w-7 border border-accent/30">
                          {post.author.avatar_url && <AvatarImage src={post.author.avatar_url} alt={name} />}
                          <AvatarFallback className="bg-primary/10 text-[10px] font-bold text-primary">
                            {name.slice(0, 1).toUpperCase()}
                          </AvatarFallback>
                        </Avatar>
                        <p className="line-clamp-1 flex-1 text-xs text-muted-foreground">
                          <span className="font-semibold text-foreground hover:text-accent">{name}</span>
                          {" · "}
                          {post.body.length > 60 ? `${post.body.slice(0, 60)}…` : post.body}
                        </p>
                      </Link>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
