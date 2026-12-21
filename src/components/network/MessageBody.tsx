import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Film } from "lucide-react";
import { fetchSparkPosts, type SparkPost } from "@/lib/api";

/**
 * Rich message body for chats and DMs.
 *
 * Plain text messages used to arrive as nothing but words — a shared clip was
 * a long "A spark for you: … — https://…" line the reader had to leave the
 * chat to watch. This renderer splits the message into text and links:
 *   - a Showcase deep link  (/network/spark?i=…)  -> the actual clip card,
 *     playable right inside the bubble
 *   - an uploaded media URL (/api/media/:id) or a direct video/image link
 *     -> an inline player / image
 *   - any other URL -> a tappable link
 * Media that fails to load degrades to the plain link, never to an error.
 */

const URL_RE = /(https?:\/\/[^\s<>"')]+|\/api\/media\/[0-9a-f-]{16,64})/gi;
const VIDEO_EXT_RE = /\.(mp4|webm|ogv|ogg|mov|m4v)(\?|#|$)/i;
const IMAGE_EXT_RE = /\.(jpe?g|png|gif|webp|avif)(\?|#|$)/i;
const SPARK_LINK_RE = /\/network\/spark\?i=([0-9a-f-]{16,64})/i;

type Segment = { kind: "text" | "spark" | "video" | "image" | "link"; value: string; sparkId?: string };

function splitSegments(body: string): Segment[] {
  const segments: Segment[] = [];
  let last = 0;
  for (const match of body.matchAll(URL_RE)) {
    const idx = match.index ?? 0;
    const url = match[0];
    if (idx > last) segments.push({ kind: "text", value: body.slice(last, idx) });

    const sparkId = url.match(SPARK_LINK_RE)?.[1];
    if (sparkId) {
      segments.push({ kind: "spark", value: url, sparkId });
    } else if (/^\/api\/media\//i.test(url) || /^data:video\//i.test(url) || VIDEO_EXT_RE.test(url)) {
      segments.push({ kind: "video", value: url });
    } else if (/^data:image\//i.test(url) || IMAGE_EXT_RE.test(url)) {
      segments.push({ kind: "image", value: url });
    } else {
      segments.push({ kind: "link", value: url });
    }
    last = idx + url.length;
  }
  if (last < body.length) segments.push({ kind: "text", value: body.slice(last) });
  return segments;
}

/* One shared fetch for all spark links on the page — the reel list is small
   and public, so resolving a deep link costs at most one request per panel. */
let sparkListPromise: Promise<SparkPost[]> | null = null;
function loadSparkList(): Promise<SparkPost[]> {
  if (!sparkListPromise) {
    sparkListPromise = fetchSparkPosts().catch(() => [] as SparkPost[]);
  }
  return sparkListPromise;
}

function SparkClipCard({ sparkId, url }: { sparkId: string; url: string }) {
  const [spark, setSpark] = useState<SparkPost | null | undefined>(undefined); // undefined = loading

  useEffect(() => {
    let cancelled = false;
    loadSparkList().then((list) => {
      if (!cancelled) setSpark(list.find((s) => s.id === sparkId) ?? null);
    });
    return () => {
      cancelled = true;
    };
  }, [sparkId]);

  if (spark === undefined) {
    return (
      <span className="my-1 block max-w-[280px] animate-pulse rounded-lg bg-black/20 px-3 py-2 text-xs">
        Loading the clip…
      </span>
    );
  }

  if (!spark) {
    return (
      <Link to={url.replace(/^https?:\/\/[^/]+/, "") || "/network/spark"} className="underline underline-offset-2">
        {url}
      </Link>
    );
  }

  const author = spark.author?.display_name || spark.author?.username || "Inventor";
  const playableVideo = /^data:video\//i.test(spark.video_url) || /^\/api\/media\//i.test(spark.video_url) || VIDEO_EXT_RE.test(spark.video_url) || /^https?:\/\/.+/i.test(spark.video_url);
  const isPhoto = /^data:image\//i.test(spark.video_url) || IMAGE_EXT_RE.test(spark.video_url);

  return (
    <span className="my-1.5 block overflow-hidden rounded-xl border border-black/10 bg-black/5 dark:border-white/10 dark:bg-white/5">
      {playableVideo && !isPhoto ? (
        <video
          src={spark.video_url}
          controls
          playsInline
          preload="metadata"
          className="max-h-72 w-full bg-black object-contain"
        />
      ) : (
        <img src={spark.video_url} alt={spark.title} className="max-h-72 w-full object-cover" loading="lazy" />
      )}
      <span className="block px-3 py-2">
        <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
          <Film className="h-3 w-3 text-accent" /> Showcase clip · {author}
        </span>
        <span className="mt-0.5 block truncate text-sm font-semibold">{spark.title}</span>
        {spark.caption && <span className="mt-0.5 block truncate text-xs text-muted-foreground">{spark.caption}</span>}
        <Link
          to={`/network/spark?i=${spark.id}`}
          className="mt-1 inline-block text-xs font-semibold text-accent underline underline-offset-2"
        >
          Watch in the Showcase
        </Link>
      </span>
    </span>
  );
}

function InlineMedia({ url, video }: { url: string; video: boolean }) {
  const [failed, setFailed] = useState(false);
  const href = url.startsWith("/") ? url : url;

  if (failed) {
    return (
      <a href={href} target="_blank" rel="noreferrer" className="underline underline-offset-2">
        {url}
      </a>
    );
  }
  if (video) {
    return (
      <video
        src={url}
        controls
        playsInline
        preload="metadata"
        onError={() => setFailed(true)}
        className="my-1.5 max-h-72 w-full max-w-[320px] rounded-xl bg-black object-contain"
      />
    );
  }
  return (
    <img
      src={url}
      alt="Shared media"
      onError={() => setFailed(true)}
      className="my-1.5 max-h-72 w-full max-w-[320px] rounded-xl object-cover"
      loading="lazy"
    />
  );
}

export function MessageBody({ body }: { body: string }) {
  const segments = useMemo(() => splitSegments(body), [body]);

  return (
    <span className="whitespace-pre-wrap break-words">
      {segments.map((seg, i) => {
        if (seg.kind === "text") return <span key={i}>{seg.value}</span>;
        if (seg.kind === "spark" && seg.sparkId) {
          return <SparkClipCard key={i} sparkId={seg.sparkId} url={seg.value} />;
        }
        if (seg.kind === "video" || seg.kind === "image") {
          return <InlineMedia key={i} url={seg.value} video={seg.kind === "video"} />;
        }
        // plain links — absolute only; keep the visible label short
        return (
          <a key={i} href={seg.value} target="_blank" rel="noreferrer" className="underline underline-offset-2">
            {seg.value.length > 60 ? `${seg.value.slice(0, 60)}…` : seg.value}
          </a>
        );
      })}
    </span>
  );
}
