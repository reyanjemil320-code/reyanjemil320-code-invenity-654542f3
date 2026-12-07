import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { Heart, Play, ArrowUpRight, Volume2, VolumeX } from "lucide-react";
import { fetchInventions, fetchVotesTally, type Invention } from "@/lib/api";
import ParallaxHeading from "@/components/anim/ParallaxHeading";

/**
 * MOST LOVED FROM THE NETWORK - the TikTok-style video rail.
 * The three most-loved posts (arena wins + views) play vertically,
 * muted and looping, the moment they scroll into view and pause the
 * moment they leave - the autoplay language of the reference, without
 * the battery drain (max three videos, metadata preload, zero loops
 * while off-screen).
 *
 * The navigation chain the owner asked for: tapping a video opens the
 * video page (/inventions/:id) where the creator's account rides on top;
 * the creator chip on the card drops you into The Network feed where
 * their account and the post both live.
 */

interface TrendCard {
  item: Invention;
  score: number;
}

function TrendVideo({ item, score, index }: { item: Invention; score: number; index: number }) {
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

  const author = item.author?.display_name || item.author?.username || "Inventor";

  return (
    <motion.div
      ref={wrapRef}
      initial={{ opacity: 0, y: 40, rotateX: 10 }}
      whileInView={{ opacity: 1, y: 0, rotateX: 0 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: 0.7, delay: index * 0.12, ease: [0.22, 1, 0.36, 1] }}
      style={{ transformPerspective: 900 }}
      className="w-[248px] shrink-0 snap-center sm:w-[272px]"
    >
      <div className="group relative aspect-[9/16] overflow-hidden rounded-3xl border border-border/60 bg-card elegant-shadow transition-smooth hover:border-accent/50 hover:glow-gold">
        {/* TikTok-style vertical video */}
        {item.video_url ? (
          <video
            ref={videoRef}
            src={item.video_url}
            poster={item.cover_image_url ?? undefined}
            muted={muted}
            loop
            playsInline
            preload="metadata"
            className="absolute inset-0 h-full w-full object-cover"
          />
        ) : (
          <img
            src={item.cover_image_url ?? ""}
            alt={item.title}
            className="absolute inset-0 h-full w-full object-cover"
          />
        )}

        {/* legibility gradient */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-2/5 bg-gradient-to-t from-[hsl(228_44%_3%/0.92)] via-[hsl(228_44%_3%/0.45)] to-transparent" />

        {/* muted badge + sound flip */}
        {item.video_url && (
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

        {/* whole-card tap = the video page (creator account + video live there) */}
        <Link
          to={`/inventions/${item.id}`}
          data-cursor="Watch the invention"
          className="absolute inset-0 z-[5]"
          aria-label={`${item.title} - open video page`}
        />

        {/* TikTok overlay stack */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[6] flex flex-col gap-2.5 p-4">
          <div>
            <h3 className="line-clamp-2 text-sm font-bold leading-snug text-white drop-shadow">{item.title}</h3>
            <p className="mt-0.5 line-clamp-1 text-[11px] text-white/70">{item.category}</p>
          </div>
          <div className="pointer-events-auto flex items-center gap-2">
            {/* creator chip -> The Network, where the account lives */}
            <Link
              to="/network"
              data-cursor={`Meet ${author}`}
              className="inline-flex max-w-[190px] items-center gap-1.5 rounded-full border border-white/20 bg-black/45 py-1 pl-1 pr-2.5 text-[11px] font-semibold text-white backdrop-blur-md transition-smooth hover:border-accent/70 hover:text-accent"
            >
              <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gradient-gold text-[10px] font-extrabold text-[hsl(228_60%_6%)]">
                {author.charAt(0).toUpperCase()}
              </span>
              <span className="truncate">@{author}</span>
            </Link>
            <span className="inline-flex items-center gap-1 rounded-full border border-white/20 bg-black/45 px-2 py-1 text-[11px] font-semibold text-white backdrop-blur-md">
              <Heart className="h-3 w-3 text-accent" /> {score}
            </span>
          </div>
        </div>

        {/* play glyph until the video actually starts */}
        {item.video_url && (
          <div className="pointer-events-none absolute left-3 top-3 z-[6] inline-flex h-9 w-9 items-center justify-center rounded-full border border-accent/50 bg-black/45 text-accent backdrop-blur-md">
            <Play className="h-4 w-4 fill-current" />
          </div>
        )}
      </div>
    </motion.div>
  );
}

export default function TrendingNow() {
  const [inventions, setInventions] = useState<Invention[]>([]);
  const [tally, setTally] = useState<Record<string, number>>({});
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let alive = true;
    Promise.all([fetchInventions({ sort: "views", limit: 40 }), fetchVotesTally()])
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

  const cards = useMemo<TrendCard[]>(() => {
    const withMedia = inventions.filter((i) => i.video_url || i.cover_image_url);
    const scored = withMedia
      .map((item) => ({ item, score: (tally[item.id] ?? 0) * 10 + Math.round((item.views ?? 0) / 25) }))
      .sort((a, b) => b.score - a.score);
    const vids = scored.filter((c) => c.item.video_url).slice(0, 3);
    if (vids.length >= 3) return vids;
    const rest = scored.filter((c) => !vids.includes(c)).slice(0, 3 - vids.length);
    return [...vids, ...rest];
  }, [inventions, tally]);

  return (
    <section className="relative overflow-hidden py-14 md:py-20" aria-label="Most loved from the network">
      {/* the giant editorial heading - the scroll animation from the video:
          ghost words flood with gold one by one while drifting on parallax */}
      <ParallaxHeading text="Most loved" className="mb-2 px-4 md:px-6" />

      <div className="mx-auto max-w-7xl px-4 md:px-6">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-60px" }}
          transition={{ duration: 0.7 }}
          className="mb-8 flex flex-col items-start justify-between gap-5 md:flex-row md:items-center"
        >
          <p className="max-w-xl text-lg text-muted-foreground">
            The three sparks the community can&rsquo;t stop watching. Tap a video for the full invention
            and its maker, or step into The Network to meet them.
          </p>
          <Link
            to="/network"
            data-cursor="Open The Network"
            className="group inline-flex shrink-0 items-center gap-1.5 rounded-full border border-accent/50 px-5 py-2.5 text-sm font-semibold text-accent transition-smooth hover:bg-accent/10 hover:glow-gold"
          >
            The Network <ArrowUpRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
          </Link>
        </motion.div>

        {!loaded ? (
          <div className="flex h-56 items-center text-muted-foreground">Loading the sparks&hellip;</div>
        ) : cards.length === 0 ? (
          <div className="rounded-3xl border border-border/60 bg-card/60 px-8 py-14 text-center text-muted-foreground elegant-shadow">
            The rail is warming up &mdash; post the first invention and it lands here.{" "}
            <Link to="/post" className="gold-text font-semibold">Post an idea</Link>
          </div>
        ) : (
          <div className="-mx-4 flex snap-x snap-mandatory gap-5 overflow-x-auto px-4 pb-4 md:-mx-6 md:px-6 [scrollbar-width:thin]">
            {cards.map((c, i) => (
              <TrendVideo key={c.item.id} item={c.item} score={c.score} index={i} />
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
