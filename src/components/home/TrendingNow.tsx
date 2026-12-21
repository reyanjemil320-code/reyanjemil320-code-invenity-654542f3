import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Heart, Play, ArrowUpRight, Volume2, VolumeX, Film } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  fetchNetworkPosts, fetchSparkPosts, fetchLikesSummary,
} from "@/lib/api";

/**
 * MOST LOVED FROM THE NETWORK - the vertical media rail.
 * Exactly what the owner asked for: ONE showcase clip and TWO feed posts — the
 * most-loved of each (likes decide). Videos autoplay muted while on
 * screen and pause the moment they leave (max three clips, metadata
 * preload, zero loops off-screen). Photos tap open bigger via the network.
 */

interface TrendCard {
  kind: "spark" | "feed";
  id: string;
  media: string;
  isVideo: boolean;
  title: string;
  subtitle: string;
  authorId: string;
  author: { name: string; avatar: string | null };
  score: number;
}

function TrendCardView({ card }: { card: TrendCard }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [muted, setMuted] = useState(true);

  // play while on screen, pause the instant it leaves - TikTok rhythm
  useEffect(() => {
    const wrap = wrapRef.current;
    const vid = videoRef.current;
    if (!wrap || !vid) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          vid.play().catch(() => {
            /* autoplay blocked until first interaction - poster holds the frame */
          });
        } else {
          vid.pause();
        }
      },
      { threshold: 0.55 },
    );
    io.observe(wrap);
    return () => {
      io.disconnect();
      vid.pause();
    };
  }, []);

  const to = card.kind === "spark" ? "/network/spark" : "/network/feed";

  return (
    <div ref={wrapRef} className="w-[248px] shrink-0 snap-center sm:w-[272px]">
      <div className="group relative aspect-[9/16] overflow-hidden rounded-3xl border border-border/60 bg-card elegant-shadow transition-smooth hover:border-accent/50 hover:glow-gold">
        {/* TikTok-style vertical media — video plays, photos hold the frame */}
        {card.isVideo ? (
          <video
            ref={videoRef}
            src={card.media}
            muted={muted}
            loop
            playsInline
            preload="metadata"
            className="absolute inset-0 h-full w-full object-cover"
          />
        ) : (
          <img
            src={card.media}
            alt={card.title}
            className="absolute inset-0 h-full w-full object-cover"
            loading="lazy"
          />
        )}

        {/* legibility gradient */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-2/5 bg-gradient-to-t from-[hsl(228_44%_3%/0.92)] via-[hsl(228_44%_3%/0.45)] to-transparent" />

        {/* kind badge + sound flip */}
        <span className="gold-text absolute left-3 top-3 z-10 rounded-full border border-accent/40 bg-black/55 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider backdrop-blur-md">
          {card.kind === "spark" ? "Showcase" : "Feed"}
        </span>
        {card.isVideo && (
          <button
            type="button"
            aria-label={muted ? "Unmute video" : "Mute video"}
            data-cursor={muted ? "Sound on" : "Sound off"}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setMuted((m) => !m);
            }}
            className="absolute right-3 top-3 z-10 inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-black/45 text-white/90 backdrop-blur-md transition-smooth hover:border-accent/70 hover:text-accent"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
        )}

        {/* whole-card tap = the network space where this lives */}
        <Link
          to={to}
          data-cursor={card.kind === "spark" ? "Watch the showcase" : "See the feed"}
          className="absolute inset-0 z-[5]"
          aria-label={`${card.title} - open ${card.kind}`}
        />

        {/* TikTok overlay stack */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[6] flex flex-col gap-2.5 p-4">
          <div>
            <h3 className="line-clamp-2 text-sm font-bold leading-snug text-white drop-shadow">{card.title}</h3>
            <p className="mt-0.5 line-clamp-1 text-[11px] text-white/70">{card.subtitle}</p>
          </div>
          <div className="pointer-events-auto flex items-center gap-2">
            {/* creator chip -> their account */}
            <Link
              to={`/inventor/${card.authorId}`}
              data-cursor={`Meet ${card.author.name}`}
              className="inline-flex max-w-[190px] items-center gap-1.5 rounded-full border border-white/20 bg-black/45 py-1 pl-1 pr-2.5 text-[11px] font-semibold text-white backdrop-blur-md transition-smooth hover:border-accent/70 hover:text-accent"
            >
              <Avatar className="h-6 w-6 shrink-0">
                {card.author.avatar && <AvatarImage src={card.author.avatar} alt={card.author.name} />}
                <AvatarFallback className="bg-gradient-gold text-[10px] font-extrabold text-[hsl(228_60%_6%)]">
                  {card.author.name.charAt(0).toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <span className="truncate">@{card.author.name}</span>
            </Link>
            <span className="inline-flex items-center gap-1 rounded-full border border-white/20 bg-black/45 px-2 py-1 text-[11px] font-semibold text-white backdrop-blur-md">
              <Heart className="h-3 w-3 text-accent" /> {card.score}
            </span>
          </div>
        </div>

        {/* play glyph until the video actually starts */}
        {card.isVideo && (
          <div className="pointer-events-none absolute left-3 top-12 z-[6] inline-flex h-9 w-9 items-center justify-center rounded-full border border-accent/50 bg-black/45 text-accent backdrop-blur-md">
            <Play className="h-4 w-4 fill-current" />
          </div>
        )}
        {!card.isVideo && (
          <div className="pointer-events-none absolute left-3 top-12 z-[6] inline-flex h-9 w-9 items-center justify-center rounded-full border border-accent/50 bg-black/45 text-accent backdrop-blur-md">
            <Film className="h-4 w-4" />
          </div>
        )}
      </div>
    </div>
  );
}

export default function TrendingNow() {
  const [cards, setCards] = useState<TrendCard[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        // both sources of the network, then one likes call over everything
        const [sparks, posts] = await Promise.all([
          fetchSparkPosts().catch(() => []),
          fetchNetworkPosts({ limit: 60 }).catch(() => []),
        ]);
        const ids = [
          ...sparks.map((s) => s.id),
          ...posts.map((p) => p.id),
        ];
        const authors = [
          ...new Set([...sparks.map((s) => s.user_id), ...posts.map((p) => p.user_id)]),
        ];
        let likes: Record<string, number> = {};
        try {
          likes = (await fetchLikesSummary(ids, authors)).likes;
        } catch {
          /* score falls back to 0 */
        }

        const scoreOf = (id: string) => likes[id] ?? 0;
        const topSparks = sparks
          .filter((s) => s.video_url)
          .sort((a, b) => scoreOf(b.id) - scoreOf(a.id))
          .slice(0, 1)
          .map<TrendCard>((s) => ({
            kind: "spark",
            id: s.id,
            media: s.video_url,
            isVideo: !s.video_url.startsWith("data:image/") && !/\.(jpe?g|png|gif|webp|avif)(\?|#|$)/i.test(s.video_url),
            title: s.title || "A clip from the showcase",
            subtitle: s.caption ?? "Showcase",
            authorId: s.user_id,
            author: { name: s.author.display_name || s.author.username || "Inventor", avatar: s.author.avatar_url ?? null },
            score: scoreOf(s.id),
          }));
        const topFeed = posts
          .filter((p) => p.image_url || p.video_url)
          .sort((a, b) => scoreOf(b.id) - scoreOf(a.id))
          .slice(0, 2)
          .map<TrendCard>((p) => ({
            kind: "feed",
            id: p.id,
            media: p.video_url ?? p.image_url!,
            isVideo: !!p.video_url,
            title: (p.body || "A network post").slice(0, 90),
            subtitle: p.author.display_name || p.author.username || "The Network",
            authorId: p.user_id,
            author: { name: p.author.display_name || p.author.username || "Inventor", avatar: p.author.avatar_url ?? null },
            score: scoreOf(p.id),
          }));

        // the promised mix: one showcase clip + two feed (fill from the other side when one is empty)
        let mix: TrendCard[] = [...topSparks, ...topFeed];
        if (topSparks.length === 0 && topFeed.length < 3) {
          const moreFeed = posts
            .filter((p) => (p.image_url || p.video_url) && !mix.some((c) => c.id === p.id))
            .sort((a, b) => scoreOf(b.id) - scoreOf(a.id))
            .slice(0, 3 - topFeed.length)
            .map<TrendCard>((p) => ({
              kind: "feed",
              id: p.id,
              media: p.video_url ?? p.image_url!,
              isVideo: !!p.video_url,
              title: (p.body || "A network post").slice(0, 90),
              subtitle: p.author.display_name || p.author.username || "The Network",
              authorId: p.user_id,
              author: { name: p.author.display_name || p.author.username || "Inventor", avatar: p.author.avatar_url ?? null },
              score: scoreOf(p.id),
            }));
          mix = [...mix, ...moreFeed];
        }
        if (alive) setCards(mix);
      } catch {
        /* the rail stays warm */
      } finally {
        if (alive) setLoaded(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  return (
    <section className="relative overflow-hidden py-12 md:py-16" aria-label="Most loved from the network">
      {/* the editorial heading - static, big, calm */}
      <div className="mb-2 px-4 md:px-6">
        <h2 className="mx-auto max-w-7xl text-3xl font-bold md:text-4xl">
          <span className="text-muted-foreground/30">Most</span> <span className="gold-text">loved</span>
        </h2>
      </div>

      <div className="mx-auto max-w-7xl px-4 md:px-6">
        <div
          className="mb-8 flex flex-col items-start justify-between gap-5 md:flex-row md:items-center"
        >
          <p className="max-w-xl text-lg text-muted-foreground">
            One showcase clip and two feed posts the community can&rsquo;t stop loving. Tap one to step into The
            Network, or meet its maker on their account.
          </p>
          <Link
            to="/network"
            data-cursor="Open The Network"
            className="group inline-flex shrink-0 items-center gap-1.5 rounded-full border border-accent/50 px-5 py-2.5 text-sm font-semibold text-accent transition-smooth hover:bg-accent/10 hover:glow-gold"
          >
            The Network <ArrowUpRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
          </Link>
        </div>

        {!loaded ? (
          <div className="flex h-56 items-center text-muted-foreground">Loading the showcase&hellip;</div>
        ) : cards.length === 0 ? (
          <div className="rounded-3xl border border-border/60 bg-card/60 px-8 py-14 text-center text-muted-foreground elegant-shadow">
            The rail is warming up &mdash; post a clip or a feed post and it lands here. {" "}
            <Link to="/network" className="gold-text font-semibold">Open The Network</Link>
          </div>
        ) : (
          <div className="-mx-4 flex snap-x snap-mandatory gap-5 overflow-x-auto px-4 pb-4 md:-mx-6 md:px-6 [scrollbar-width:thin]">
            {cards.map((c) => (
              <TrendCardView key={`${c.kind}-${c.id}`} card={c} />
            ))}
            {/* trailing join card - keeps the rail feeling endless like the feed */}
            <Link
              to="/network"
              data-cursor="See them all"
              className="group flex aspect-[9/16] w-[200px] shrink-0 snap-center flex-col items-center justify-center gap-3 rounded-3xl border border-dashed border-accent/40 bg-accent/5 text-accent transition-smooth hover:border-accent hover:bg-accent/10 sm:w-[220px]"
            >
              <ArrowUpRight className="h-7 w-7 transition-transform group-hover:translate-x-1 group-hover:-translate-y-1" />
              <span className="px-6 text-center text-sm font-semibold leading-snug">
                Everything the network is watching
              </span>
            </Link>
          </div>
        )}
      </div>
    </section>
  );
}

/**
 * The TikTok-style autoplay video used by the Network spotlight feed too:
 * plays while on screen, pauses when scrolled away (keeps RAM flat).
 */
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
