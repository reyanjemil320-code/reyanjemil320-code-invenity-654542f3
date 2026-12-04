import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Eye, Heart, Loader2, Play, Sparkles } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { fetchInventions, fetchVotesTally, type Invention } from "@/lib/api";
import { BULB_ART } from "@/assets/bulb-art";

/**
 * "Most loved from The Network" - the three most-upvoted posts that carry
 * video or photo media. Videos play on their own while the post is in
 * view (muted, looping) and pause the moment it scrolls away, like the
 * feeds everyone knows - wrapped fully in Invenity's own words.
 * Tapping a post carries you into The Network first, and from there
 * straight on to the inventor's account.
 */

interface MediaPost {
  id: string;
  inventorId: string;
  name: string;
  handle: string;
  title: string;
  votes: number;
  views: number;
  videoUrl?: string | null;
  coverUrl?: string | null;
  sample?: boolean;
}

const SAMPLE_POSTS: MediaPost[] = [
  {
    id: "sample-1",
    inventorId: "",
    name: "Ada Lumen",
    handle: "@adalumen",
    title: "A solar sponge that drinks fog",
    votes: 128,
    views: 2400,
    sample: true,
  },
  {
    id: "sample-2",
    inventorId: "",
    name: "Niko Sparks",
    handle: "@nikosparks",
    title: "Pocket wind turbine for balconies",
    votes: 96,
    views: 1850,
    sample: true,
  },
  {
    id: "sample-3",
    inventorId: "",
    name: "Hedy Wavelength",
    handle: "@heddywl",
    title: "Mesh radios that hop frequencies",
    votes: 74,
    views: 1210,
    sample: true,
  },
];

/** Video that plays only while it is on screen - pauses on scroll away.
 *  Exported so the Network feed can reuse the exact same behaviour for
 *  posts that arrive from the home page. */
export function AutoVideo({ src, poster }: { src: string; poster?: string | null }) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) void v.play().catch(() => {});
        else v.pause();
      },
      { threshold: 0.35 },
    );
    io.observe(v);
    return () => io.disconnect();
  }, []);

  return (
    <video
      ref={ref}
      src={src}
      poster={poster ?? undefined}
      muted
      loop
      playsInline
      preload="metadata"
      data-cursor="Turn me on"
      className="h-full w-full object-cover"
    />
  );
}

function MediaCard({ post }: { post: MediaPost }) {
  const body = (
    <>
      <div className="relative aspect-[4/5] overflow-hidden rounded-t-[1.4rem] bg-secondary/40">
        {post.videoUrl ? (
          <AutoVideo src={post.videoUrl} poster={post.coverUrl} />
        ) : post.coverUrl ? (
          <img
            src={post.coverUrl}
            alt={post.title}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.04]"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center p-6">
            <img src={BULB_ART} alt="Invenity emblem" className="max-h-[72%] object-contain opacity-90" />
          </div>
        )}
        {post.videoUrl && (
          <span className="pointer-events-none absolute left-3 top-3 rounded-full bg-background/70 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-accent backdrop-blur-sm">
            <Play className="mr-1 inline h-3 w-3" />
            Auto plays
          </span>
        )}
        {post.sample && (
          <span className="pointer-events-none absolute right-3 top-3 rounded-full border border-accent/40 bg-background/70 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-accent backdrop-blur-sm">
            Sample
          </span>
        )}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center gap-3 bg-gradient-to-t from-background/90 via-background/50 to-transparent p-4 pt-10">
          <Avatar className="h-9 w-9 border-2 border-accent/50">
            <AvatarFallback className="bg-primary/20 text-xs font-bold text-primary">
              {post.name.slice(0, 1).toUpperCase()}
            </AvatarFallback>
          </Avatar>
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold text-foreground">{post.name}</span>
            <span className="gold-text block text-xs">{post.handle}</span>
          </span>
        </div>
      </div>
      <div className="flex items-center justify-between gap-3 p-4 sm:p-5">
        <p className="min-w-0 flex-1 truncate text-sm font-medium">{post.title}</p>
        <span className="flex shrink-0 items-center gap-1 text-sm font-bold text-accent">
          <Heart className="h-4 w-4 fill-accent/30" />
          {post.votes.toLocaleString()}
        </span>
      </div>
    </>
  );

  const cardClass =
    "group overflow-hidden rounded-[1.4rem] border border-border/60 bg-card/80 backdrop-blur-xl elegant-shadow transition-smooth hover:border-accent/40 hover:shadow-[var(--shadow-gold)]";

  if (post.inventorId) {
    return (
      <Link
        to={`/network?open=${encodeURIComponent(post.id)}`}
        data-cursor="See it in The Network"
        className={`${cardClass} block`}
        aria-label={`Open ${post.name}'s spark in The Network`}
      >
        {body}
      </Link>
    );
  }
  return (
    <Link
      to="/network"
      data-cursor="Enter The Network"
      className={`${cardClass} block`}
      aria-label="Open The Network"
    >
      {body}
    </Link>
  );
}

export default function TrendingNow() {
  const [posts, setPosts] = useState<MediaPost[]>([]);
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
        const withMedia = inventions
          .filter((inv: Invention) => inv.video_url || inv.cover_image_url)
          .map((inv: Invention) => ({
            inv,
            votes: tally[inv.id] ?? 0,
          }))
          .sort((a, b) => b.votes - a.votes || b.inv.views - a.inv.views)
          .slice(0, 3);
        if (withMedia.length === 0) {
          setSample(true);
          setPosts(SAMPLE_POSTS);
        } else {
          setPosts(
            withMedia.map(({ inv, votes }) => ({
              id: inv.id,
              inventorId: inv.user_id,
              name: inv.author?.display_name || "Inventor",
              handle: inv.author?.username ? `@${inv.author.username}` : "@inventor",
              title: inv.title,
              votes,
              views: inv.views,
              videoUrl: inv.video_url,
              coverUrl: inv.cover_image_url,
            })),
          );
        }
      } catch {
        if (!cancelled) {
          setSample(true);
          setPosts(SAMPLE_POSTS);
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
    <section className="relative px-4 pb-28 pt-4 md:px-6" aria-label="Most loved from The Network">
      <div className="absolute inset-0 starfield opacity-15 pointer-events-none" />
      <div className="relative mx-auto max-w-7xl">
        <div className="mb-10 text-center">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-accent/40 bg-accent/10 px-4 py-1.5 text-xs font-semibold tracking-wide gold-text">
            <Sparkles className="h-3.5 w-3.5" />
            THE NETWORK
          </div>
          <h2 className="text-3xl font-bold md:text-5xl">
            Most loved from <span className="gold-text">The Network</span>
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-lg text-muted-foreground">
            The three sparks everyone is watching. They play as you scroll and
            rest when you scroll away &mdash; tap one and The Network carries
            you straight to the inventor's account.
          </p>
          {sample && (
            <p className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground/80">
              <span className="rounded-full border border-accent/30 px-2 py-0.5 text-accent/80">Sample</span>
              live posts take over automatically
            </p>
          )}
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-3 p-14 text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin text-accent" />
            <span className="text-sm">Tuning into The Network&hellip;</span>
          </div>
        ) : (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {posts.map((post, i) => (
              <div key={post.id} className="animate-rise" style={{ animationDelay: `${i * 0.12}s` }}>
                <MediaCard post={post} />
              </div>
            ))}
          </div>
        )}

        <div className="mt-8 flex items-center justify-center gap-2 text-sm text-muted-foreground">
          <Eye className="h-4 w-4 text-accent/70" />
          <span>Scroll away and they pause. Tap one and The Network opens the road to their account.</span>
        </div>
      </div>
    </section>
  );
}
