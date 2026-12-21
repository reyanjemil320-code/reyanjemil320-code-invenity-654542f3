import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  Check, Copy, Film, Flame, Heart, Lightbulb, Loader2, MessageCircle, Plus, Send, Trash2,
  UserCheck, UserPlus, Volume2, VolumeX, Video, X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Lightbox } from "@/components/network/Lightbox";
import {
  fetchInventions, fetchSparkPosts, fetchLikesSummary, fetchSparkRecipients, sendSparkToThread,
  toggleFollow, toggleLike, deleteSparkPost, createSparkPost, uploadMediaChunked, FEED_UPLOAD_BYTES,
  fetchSparkComments, addSparkComment, deleteSparkComment,
  type Invention, type SparkPost, type SparkComment, type SparkRecipient,
} from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import { compressImage } from "@/lib/media";
import { toast } from "sonner";

/**
 * Showcase — the Invenity reel. A vertical, swipe-through feed of demo clips:
 * videos members add straight here (device upload or link) plus the videos
 * attached to inventions. The clip in view plays by itself; every slide
 * carries its creator and the full social row — like, comment, send to a
 * member you know, share — the way short-video apps do it.
 */

function timeAgo(iso: string): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "";
  const secs = Math.max(1, Math.floor((Date.now() - then) / 1000));
  if (secs < 60) return "just now";
  const mins = Math.floor(secs / 60);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString();
}

interface ReelItem {
  key: string;
  sparkId: string | null;
  videoUrl: string;
  poster?: string | null;
  title: string;
  desc: string;
  category: string;
  to: string | null;
  author: { userId: string; name: string; handle: string | null; avatar: string | null };
}

export default function Spark() {
  const { user, isAdmin } = useAuth();
  const [items, setItems] = useState<ReelItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchParams] = useSearchParams();

  // playback state
  const [activeIndex, setActiveIndex] = useState(0);
  const [muted, setMuted] = useState(true);
  const [zoom, setZoom] = useState<string | null>(null);

  // social state (hydrated from the server once the list arrives)
  const [likes, setLikes] = useState<Record<string, number>>({});
  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());
  const [followIds, setFollowIds] = useState<Set<string>>(new Set());

  // the send sheet
  const [sendItem, setSendItem] = useState<ReelItem | null>(null);
  const [recipients, setRecipients] = useState<SparkRecipient[] | null>(null);
  const [recipientsLoading, setRecipientsLoading] = useState(false);
  const [sentTo, setSentTo] = useState<Set<string>>(new Set());

  // the comments panel
  const [commentsFor, setCommentsFor] = useState<ReelItem | null>(null);
  const [comments, setComments] = useState<SparkComment[]>([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [commentDraft, setCommentDraft] = useState("");
  const [commentBusy, setCommentBusy] = useState(false);
  const [commentCounts, setCommentCounts] = useState<Record<string, number>>({});

  // clips whose bytes arrived damaged — shown as an honest "cannot play"
  // card instead of a pitch-black player
  const [broken, setBroken] = useState<Set<string>>(new Set());

  // the direct add-video form
  const [adding, setAdding] = useState(false);
  const [videoUrl, setVideoUrl] = useState("");
  const [title, setTitle] = useState("");
  const [caption, setCaption] = useState("");
  const [posting, setPosting] = useState(false);
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const mediaInputRef = useRef<HTMLInputElement>(null);

  // every slide fits its own media: width/height per reel key, learned from
  // the clip or photo itself — phone gets the phone shape, desktop the desktop shape
  const [ratios, setRatios] = useState<Record<string, number>>({});
  // thin, non-interactive playback line for the clip in view
  const [playPct, setPlayPct] = useState(0);

  const reelRef = useRef<HTMLDivElement>(null);
  const videoRefs = useRef<Map<number, HTMLVideoElement>>(new Map());

  /** Merge sparks + invention videos into one reel, newest sparks first. */
  const buildItems = useCallback(
    (sparks: SparkPost[], inventions: Invention[]): ReelItem[] => {
      const fromSparks: ReelItem[] = sparks.map((s) => ({
        key: `spark-${s.id}`,
        sparkId: s.id,
        videoUrl: s.video_url,
        poster: null,
        title: s.title,
        desc: s.caption ?? "",
        category: "Showcase",
        to: null,
        author: {
          userId: s.user_id,
          name: s.author?.display_name || s.author?.username || "Inventor",
          handle: s.author?.username ?? null,
          avatar: s.author?.avatar_url ?? null,
        },
      }));
      const fromInventions: ReelItem[] = inventions
        .filter((i: Invention) => i.video_url)
        .map((i: Invention) => ({
          key: `inv-${i.id}`,
          sparkId: null,
          videoUrl: i.video_url as string,
          poster: i.cover_image_url,
          title: i.title,
          desc: i.description ?? "",
          category: (i.category ?? "").replace(/_/g, " "),
          to: `/inventions/${i.id}`,
          author: {
            userId: i.user_id,
            name: i.author?.display_name || i.author?.username || "Inventor",
            handle: i.author?.username ?? null,
            avatar: null,
          },
        }));
      return [...fromSparks, ...fromInventions];
    },
    [],
  );

  // first load
  useEffect(() => {
    let cancelled = false;
    Promise.all([fetchInventions({ limit: 100 }), fetchSparkPosts()])
      .then(async ([inventions, sparks]) => {
        if (cancelled) return;
        const reel = buildItems(sparks, inventions);
        setItems(reel);
        setCommentCounts(Object.fromEntries(sparks.map((s) => [s.id, s.comment_count ?? 0])));

        // hydrate like counts + which authors the viewer follows
        const sparkIds = sparks.map((s) => s.id);
        const authorIds = [...new Set(reel.map((r) => r.author.userId))];
        if (sparkIds.length > 0) {
          try {
            const summary = await fetchLikesSummary(sparkIds, authorIds);
            if (cancelled) return;
            setLikes(summary.likes ?? {});
            setLikedIds(new Set(summary.liked ?? []));
            setFollowIds(new Set(summary.following ?? []));
          } catch {
            /* likes stay empty — the reel still plays */
          }
        }

        // deep link: /network/spark?i=<spark id> opens that clip
        const wanted = searchParams.get("i");
        if (wanted) {
          const idx = reel.findIndex((r) => r.sparkId === wanted);
          if (idx > 0) {
            requestAnimationFrame(() => {
              const node = reelRef.current?.children[idx] as HTMLElement | undefined;
              node?.scrollIntoView({ behavior: "auto" });
              setActiveIndex(idx);
            });
          }
        }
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
  }, [buildItems, isAdmin, searchParams, user]);

  // play the clip in view, pause the rest — the TikTok behaviour
  const attemptPlay = (index: number) => {
    const video = videoRefs.current.get(index);
    if (!video || index !== activeIndex) return;
    video.muted = muted;
    void video.play().catch(() => {
      /* the poster holds the frame; retried on canplay */
    });
  };

  useEffect(() => {
    setPlayPct(0);
    videoRefs.current.forEach((video, index) => {
      if (index === activeIndex) {
        video.currentTime = 0;
        attemptPlay(index);
      } else {
        video.pause();
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeIndex, items, muted]);

  // observe which slide is on screen
  useEffect(() => {
    const root = reelRef.current;
    if (!root || items.length === 0) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.6) {
            const idx = Number((entry.target as HTMLElement).dataset.index ?? 0);
            setActiveIndex(idx);
          }
        }
      },
      { root, threshold: [0.6] },
    );
    for (const child of Array.from(root.children)) observer.observe(child);
    return () => observer.disconnect();
  }, [items]);

  /** Read a device file as a data URL so it travels inside the post. */
  const readAsDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error(`Could not read "${file.name}"`));
      reader.readAsDataURL(file);
    });

  const openAdd = () => {
    if (!user) {
      toast.error("Sign in to add a clip to the Showcase.");
      return;
    }
    setAdding(true);
  };

  const submitVideo = async () => {
    if (posting) return;
    if (!title.trim()) {
      toast.error("Give the clip a short title.");
      return;
    }
    setPosting(true);
    try {
      let videoUrlValue = videoUrl.trim();
      if (mediaFile) {
        if (mediaFile.type.startsWith("video/")) {
          // big multi-MB clips travel as a chunked same-origin upload —
          // the reel then streams them from /api/media/:id with seeking
          setUploadPct(0);
          videoUrlValue = await uploadMediaChunked(mediaFile, (p) => {
            setUploadPct(Math.round((p.sent / p.total) * 100));
          }, FEED_UPLOAD_BYTES);
          setUploadPct(null);
        } else {
          const compressed = await compressImage(mediaFile, { maxDimension: 1100, maxBytes: 190_000 });
          videoUrlValue = compressed.dataUrl;
        }
      } else if (!/^https?:\/\//i.test(videoUrlValue)) {
        throw new Error("Pick a video or photo from your device, or paste an https link.");
      }
      const { id } = await createSparkPost({ video_url: videoUrlValue, title: title.trim(), caption: caption.trim() });
      toast.success("Added to the Showcase.");
      setVideoUrl("");
      setTitle("");
      setCaption("");
      setMediaFile(null);
      if (mediaInputRef.current) mediaInputRef.current.value = "";
      setAdding(false);

      // put the new clip at the top of the reel and jump to it
      setItems((prev) => {
        const next: ReelItem = {
          key: `spark-${id}`,
          sparkId: id,
          videoUrl: videoUrlValue,
          poster: null,
          title: title.trim(),
          desc: caption.trim(),
          category: "Showcase",
          to: null,
          author: {
            userId: user?.id ?? "",
            name: user?.displayName ?? "You",
            handle: null,
            avatar: null,
          },
        };
        return [next, ...prev];
      });
      reelRef.current?.scrollTo({ top: 0, behavior: "smooth" });
      setActiveIndex(0);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not add the video.");
    } finally {
      setPosting(false);
      setUploadPct(null);
    }
  };

  const removeSpark = async (id: string) => {
    try {
      await deleteSparkPost(id);
      setItems((prev) => prev.filter((p) => p.sparkId !== id));
      toast.success("Clip removed from the Showcase.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not remove the clip.");
    }
  };

  const onLike = async (item: ReelItem) => {
    if (!item.sparkId) {
      toast.info("Likes live on member clips — open the invention to support it there.");
      return;
    }
    const id = item.sparkId;
    const wasLiked = likedIds.has(id);
    const current = likes[id] ?? 0;
    setLikedIds((prev) => {
      const next = new Set(prev);
      if (wasLiked) next.delete(id);
      else next.add(id);
      return next;
    });
    setLikes((prev) => ({ ...prev, [id]: current + (wasLiked ? -1 : 1) }));
    try {
      const res = await toggleLike(id);
      setLikes((prev) => ({ ...prev, [id]: res.count }));
      setLikedIds((prev) => {
        const next = new Set(prev);
        if (res.liked) next.add(id);
        else next.delete(id);
        return next;
      });
    } catch {
      // roll back on failure
      setLikedIds((prev) => {
        const next = new Set(prev);
        if (wasLiked) next.add(id);
        else next.delete(id);
        return next;
      });
      setLikes((prev) => ({ ...prev, [id]: current }));
      toast.error("Could not save the like — try again.");
    }
  };

  const onFollow = async (authorId: string) => {
    if (!user) {
      toast.error("Sign in to follow inventors.");
      return;
    }
    const was = followIds.has(authorId);
    setFollowIds((prev) => {
      const next = new Set(prev);
      if (was) next.delete(authorId);
      else next.add(authorId);
      return next;
    });
    try {
      await toggleFollow(authorId);
    } catch {
      setFollowIds((prev) => {
        const next = new Set(prev);
        if (was) next.add(authorId);
        else next.delete(authorId);
        return next;
      });
      toast.error("Could not update the follow.");
    }
  };

  const shareUrl = (item: ReelItem) =>
    `${window.location.origin}/network/spark${item.sparkId ? `?i=${item.sparkId}` : item.to ?? ""}`;

  const onShare = async (item: ReelItem) => {
    const url = shareUrl(item);
    const text = `Watch "${item.title}" on Invenity`;
    if (navigator.share) {
      try {
        await navigator.share({ title: item.title, text, url });
        return;
      } catch {
        /* user dismissed — fall through to copy */
      }
    }
    try {
      await navigator.clipboard.writeText(`${text} — ${url}`);
      toast.success("Link copied — paste it anywhere.");
    } catch {
      toast.error("Could not copy the link.");
    }
  };

  const openSend = async (item: ReelItem) => {
    if (!user) {
      toast.error("Sign in to send clips to members.");
      return;
    }
    if (!item.sparkId) {
      toast.info("This one opens the invention — share it from the invention page.");
      return;
    }
    setSendItem(item);
    setRecipients(null);
    setRecipientsLoading(true);
    try {
      const list = await fetchSparkRecipients();
      setRecipients(list);
    } catch {
      setRecipients([]);
    } finally {
      setRecipientsLoading(false);
    }
  };

  const doSend = async (item: ReelItem, recipient: SparkRecipient) => {
    if (!recipient.thread_id) return;
    try {
      await sendSparkToThread(item.sparkId as string, recipient.thread_id);
      setSentTo((prev) => new Set(prev).add(recipient.user_id));
      toast.success(`Sent to ${recipient.display_name}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not send it.");
    }
  };

  /* ------------------------------ comments -------------------------------- */

  const openComments = async (item: ReelItem) => {
    if (!item.sparkId) {
      toast.info("Comments live on member clips — open the invention to talk about it there.");
      return;
    }
    if (!user) {
      toast.error("Sign in to comment on clips.");
      return;
    }
    setCommentsFor(item);
    setComments([]);
    setCommentsLoading(true);
    try {
      const list = await fetchSparkComments(item.sparkId);
      setComments(list);
    } catch {
      /* empty list on transient errors */
    } finally {
      setCommentsLoading(false);
    }
  };

  const submitComment = async () => {
    const item = commentsFor;
    const text = commentDraft.trim();
    if (!item?.sparkId || !text || commentBusy) return;
    setCommentBusy(true);
    try {
      const created = await addSparkComment(item.sparkId, text);
      setComments((prev) => [created, ...prev]);
      setCommentDraft("");
      setCommentCounts((prev) => ({ ...prev, [item.sparkId as string]: (prev[item.sparkId as string] ?? 0) + 1 }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not post the comment.");
    } finally {
      setCommentBusy(false);
    }
  };

  const removeComment = async (id: string) => {
    const item = commentsFor;
    if (!item?.sparkId) return;
    try {
      await deleteSparkComment(id);
      setComments((prev) => prev.filter((c) => c.id !== id));
      setCommentCounts((prev) => ({ ...prev, [item.sparkId as string]: Math.max(0, (prev[item.sparkId as string] ?? 1) - 1) }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not remove the comment.");
    }
  };

  const slideCount = items.length;

  return (
    <div className="relative h-[calc(100vh-3.5rem-2.5rem)] md:h-[calc(100vh-3.5rem)]">
      <div className="absolute right-4 top-4 z-20 flex items-center gap-2">
        {slideCount > 0 && (
          <span className="rounded-lg border border-white/15 bg-black/40 px-2.5 py-1 text-[11px] font-semibold text-white/80 backdrop-blur-sm">
            {activeIndex + 1} / {slideCount}
          </span>
        )}
        <Button size="sm" variant="secondary" className="rounded-lg gap-1.5" onClick={openAdd}>
          <Plus className="h-4 w-4" /> Add video
        </Button>
      </div>

      {adding && (
        <div className="absolute inset-x-0 top-0 z-30 flex justify-center bg-black/80 p-4">
          <Card className="w-full max-w-md p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-bold">
                <Video className="h-4 w-4 text-accent" /> Add a clip to the Showcase
              </h2>
              <Button variant="ghost" size="icon" className="h-7 w-7 rounded-lg" onClick={() => setAdding(false)} aria-label="Close">
                <X className="h-4 w-4" />
              </Button>
            </div>
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={mediaInputRef}
                  type="file"
                  accept="video/*,image/*"
                  className="hidden"
                  onChange={(e) => setMediaFile(e.target.files?.[0] ?? null)}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="rounded-lg border-border/70"
                  onClick={() => mediaInputRef.current?.click()}
                >
                  <Film className="mr-1.5 h-3.5 w-3.5" />
                  {mediaFile ? mediaFile.name.slice(0, 22) : "Upload from device"}
                </Button>
                <p className="text-xs text-muted-foreground">Videos up to 100MB, or a photo — straight from this device.</p>
              </div>
              <div>
                <Label htmlFor="spark-video">…or paste a video link</Label>
                <Input
                  id="spark-video"
                  value={videoUrl}
                  onChange={(e) => setVideoUrl(e.target.value)}
                  placeholder="https://youtube.com/watch?v=… or a direct video link"
                />
              </div>
              <div>
                <Label htmlFor="spark-title">Title</Label>
                <Input
                  id="spark-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. My prototype in action"
                  maxLength={120}
                />
              </div>
              <div>
                <Label htmlFor="spark-caption">Caption (optional)</Label>
                <Input
                  id="spark-caption"
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder="One line about the clip"
                  maxLength={300}
                />
              </div>
              <Button
                onClick={submitVideo}
                disabled={posting}
                className="w-full rounded-lg bg-gradient-primary"
              >
                {posting ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    {uploadPct !== null ? `Uploading… ${uploadPct}%` : "Adding…"}
                  </>
                ) : (
                  <>
                    <Send className="mr-2 h-4 w-4" /> Add to Showcase
                  </>
                )}
              </Button>
              <p className="text-xs text-muted-foreground">
                Clips up to 100MB straight from this device. The clip plays right in the reel — no invention post needed; remove it any time, admins moderate too.
              </p>
            </div>
          </Card>
        </div>
      )}

      {sendItem && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/80 p-4" onClick={() => setSendItem(null)}>
          <Card className="w-full max-w-sm p-5" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-bold">Send to…</h2>
              <Button variant="ghost" size="icon" className="h-7 w-7 rounded-lg" onClick={() => setSendItem(null)} aria-label="Close">
                <X className="h-4 w-4" />
              </Button>
            </div>
            <p className="mb-3 text-xs text-muted-foreground">
              Members you follow and already chat with. Everything else stays on the public share.
            </p>
            {recipientsLoading ? (
              <div className="flex items-center justify-center gap-2 py-6 text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin text-accent" /> <span className="text-xs">Opening your circle…</span>
              </div>
            ) : !recipients || recipients.length === 0 ? (
              <div className="py-4 text-center text-xs text-muted-foreground">
                Nobody here yet — follow inventors and start a chat from
                <Link to="/network/inbox" className="ml-1 text-accent underline" onClick={() => setSendItem(null)}>
                  your inbox
                </Link>
                , then their clips can be sent straight to you two.
              </div>
            ) : (
              <div className="max-h-72 space-y-1 overflow-y-auto pr-1">
                {recipients.map((r) => (
                  <button
                    key={r.user_id}
                    type="button"
                    disabled={sentTo.has(r.user_id)}
                    onClick={() => doSend(sendItem, r)}
                    className="flex w-full items-center gap-3 rounded-xl border border-transparent p-2 text-left transition-smooth hover:border-accent/40 hover:bg-accent/5 disabled:opacity-60"
                  >
                    <Avatar className="h-9 w-9 border border-accent/30">
                      {r.avatar_url && <AvatarImage src={r.avatar_url} alt={r.display_name} />}
                      <AvatarFallback className="bg-primary/10 text-xs font-bold text-primary">
                        {r.display_name.slice(0, 1).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{r.display_name}</span>
                      {r.username && <span className="block truncate text-xs text-muted-foreground">@{r.username}</span>}
                    </span>
                    {sentTo.has(r.user_id) ? (
                      <Check className="h-4 w-4 text-accent" />
                    ) : (
                      <Send className="h-4 w-4 text-accent/70" />
                    )}
                  </button>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {loading ? (
        <div className="flex h-full items-center justify-center gap-3 text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin text-accent" />
          <span className="text-sm">Loading the showcase…</span>
        </div>
      ) : items.length === 0 ? (
        <div className="flex h-full snap-y snap-mandatory items-center justify-center overflow-y-scroll bg-black/90 px-4">
          <div className="max-w-md rounded-xl border border-border/60 bg-card p-10 text-center">
            <div className="mx-auto mb-4 w-fit">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-xl border border-accent/40 bg-accent/10">
                <Flame className="text-accent h-6 w-6" />
              </div>
            </div>
            <h2 className="mb-2 text-xl font-bold text-white">
              No clips yet — <span className="gold-text">light the first one</span>
            </h2>
            <p className="mx-auto max-w-sm text-sm text-muted-foreground">
              Add a demo video directly here, or post an invention with a video and it will play here for the whole network.
            </p>
            <Button asChild className="mt-6 rounded-lg bg-gradient-primary">
              <Link to="/post">
                <Lightbulb className="mr-2 h-4 w-4" /> Post an invention
              </Link>
            </Button>
          </div>
        </div>
      ) : (
        <div ref={reelRef} className="h-full snap-y snap-mandatory overflow-y-scroll overscroll-contain bg-black/90">
          {items.map((item, index) => {
            const ytMatch = item.videoUrl.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/)|youtu\.be\/)([\w-]{6,})/);
            const isPhoto = item.videoUrl.startsWith("data:image/") || /\.(jpe?g|png|gif|webp|avif)(\?|#|$)/i.test(item.videoUrl);
            const ratio = ratios[item.key];
            const likeCount = item.sparkId ? likes[item.sparkId] ?? 0 : 0;
            const isLiked = item.sparkId ? likedIds.has(item.sparkId) : false;
            const isFollowed = followIds.has(item.author.userId);
            const isMine = !!user && (item.author.userId === user.id || (isAdmin && item.sparkId));
            return (
              <div
                key={item.key}
                data-index={index}
                className="relative flex h-full snap-start items-center justify-center px-3 py-4 md:px-4 md:py-6"
              >
                {/* the box fits the media's own shape: portrait clips fill the
                    phone screen, landscape clips own the desktop width */}
                <div
                  className={
                    ytMatch
                      ? "relative aspect-[9/16] max-h-full w-auto max-w-[min(92vw,480px)] overflow-hidden rounded-xl border border-accent/20 bg-black md:aspect-video"
                      : "relative overflow-hidden rounded-xl border border-accent/20 bg-black"
                  }
                  style={
                    ytMatch
                      ? undefined
                      : ratio && ratio >= 1
                        ? { aspectRatio: String(ratio), width: "min(92vw, 960px)", maxHeight: "100%" }
                        : { aspectRatio: String(ratio ?? 9 / 16), height: "100%", maxWidth: "min(92vw, 480px)" }
                  }
                  onClick={
                    !ytMatch && !isPhoto
                      ? (e) => {
                          e.stopPropagation();
                          setMuted((m) => !m);
                        }
                      : undefined
                  }
                >
                  {ytMatch ? (
                    <iframe
                      key={`${item.key}-${index === activeIndex ? "on" : "off"}`}
                      src={`https://www.youtube.com/embed/${ytMatch[1]}?rel=0${index === activeIndex ? "&autoplay=1" : ""}`}
                      title={item.title}
                      className="h-full w-full"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                    />
                  ) : isPhoto ? (
                    <img
                      src={item.videoUrl}
                      alt={item.title}
                      className="h-full w-full cursor-zoom-in object-cover"
                      onClick={(e) => {
                        e.stopPropagation();
                        setZoom(item.videoUrl);
                      }}
                      onLoad={(e) => {
                        const img = e.currentTarget;
                        if (img.naturalWidth && img.naturalHeight) {
                          setRatios((prev) => ({ ...prev, [item.key]: img.naturalWidth / img.naturalHeight }));
                        }
                      }}
                    />
                  ) : broken.has(item.key) ? (
                    /* honest "cannot play" state instead of a pitch-black player */
                    <div className="flex h-full w-full flex-col items-center justify-center gap-2 p-6 text-center">
                      <Film className="h-8 w-8 text-white/40" />
                      <p className="text-sm font-semibold text-white">This clip could not be played</p>
                      <p className="max-w-[26ch] text-xs text-white/60">
                        The upload arrived damaged. Remove it and upload the clip again — new uploads play fine.
                      </p>
                    </div>
                  ) : (
                    <video
                      ref={(el) => {
                        if (el) videoRefs.current.set(index, el);
                        else videoRefs.current.delete(index);
                      }}
                      src={item.videoUrl}
                      poster={item.poster ?? undefined}
                      muted={muted}
                      loop
                      playsInline
                      preload={Math.abs(index - activeIndex) <= 1 ? "auto" : "metadata"}
                      onError={() => {
                        setBroken((prev) => new Set(prev).add(item.key));
                      }}
                      onLoadedMetadata={(e) => {
                        const v = e.currentTarget;
                        if (v.videoWidth && v.videoHeight) {
                          setRatios((prev) => ({ ...prev, [item.key]: v.videoWidth / v.videoHeight }));
                        }
                        attemptPlay(index);
                      }}
                      onCanPlay={() => attemptPlay(index)}
                      onTimeUpdate={(e) => {
                        if (index !== activeIndex) return;
                        const v = e.currentTarget;
                        setPlayPct(v.duration ? (v.currentTime / v.duration) * 100 : 0);
                      }}
                      data-cursor={muted ? "Sound on" : "Sound off"}
                      className="h-full w-full cursor-pointer object-cover"
                    />
                  )}

                  {/* playback line — thin, silent, no pause button anywhere */}
                  {!isPhoto && !ytMatch && !broken.has(item.key) && (
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[8] h-[3px] bg-white/10">
                      <div className="h-full bg-accent" style={{ width: `${playPct}%` }} />
                    </div>
                  )}

                  {/* the social rail — like, comment, send, share, remove */}
                  <div className="absolute bottom-20 right-2 z-10 flex flex-col items-center gap-3 md:bottom-6">
                    <button
                      type="button"
                      onClick={() => onLike(item)}
                      className="flex flex-col items-center gap-0.5 text-white"
                      aria-pressed={isLiked}
                      aria-label="Like this clip"
                    >
                      <span className={`flex h-10 w-10 items-center justify-center rounded-full border backdrop-blur-sm transition-smooth ${isLiked ? "border-accent/60 bg-accent/20" : "border-white/20 bg-black/40"}`}>
                        <Heart className={`h-5 w-5 ${isLiked ? "fill-accent text-accent" : ""}`} />
                      </span>
                      {item.sparkId && <span className="text-[10px] font-bold drop-shadow">{likeCount > 0 ? likeCount : ""}</span>}
                    </button>

                    <button
                      type="button"
                      onClick={() => openComments(item)}
                      className="flex flex-col items-center gap-0.5 text-white"
                      aria-label="Comment on this clip"
                    >
                      <span className="flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-black/40 backdrop-blur-sm text-white transition-smooth hover:border-accent/60">
                        <MessageCircle className="h-5 w-5" />
                      </span>
                      {item.sparkId && (
                        <span className="text-[10px] font-bold drop-shadow">
                          {(item.sparkId && commentCounts[item.sparkId]) || ""}
                        </span>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => openSend(item)}
                      className="flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-black/40 backdrop-blur-sm text-white transition-smooth hover:border-accent/60"
                      aria-label="Send to a member you know"
                    >
                      <Send className="h-5 w-5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => onShare(item)}
                      className="flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-black/40 backdrop-blur-sm text-white transition-smooth hover:border-accent/60"
                      aria-label="Share this clip"
                    >
                      <Copy className="h-5 w-5" />
                    </button>

                    {isMine && item.sparkId && (
                      <button
                        type="button"
                        onClick={() => removeSpark(item.sparkId as string)}
                        className="flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-black/40 text-white/80 backdrop-blur-sm transition-smooth hover:border-destructive/60 hover:text-destructive"
                        aria-label="Remove this clip"
                      >
                        <Trash2 className="h-5 w-5" />
                      </button>
                    )}
                  </div>

                  {/* creator row + title block — the account info lives at the
                      BOTTOM with the title, the way short-video apps do it, so
                      nothing covers the top of the picture */}
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/40 to-transparent p-4 pr-16 pt-12">
                    <div className="mb-2 flex items-center gap-2">
                      <Link to={`/inventor/${item.author.userId}`} className="shrink-0" aria-label="Open the account">
                        <Avatar className="h-9 w-9 border border-accent/50">
                          {item.author.avatar && <AvatarImage src={item.author.avatar} alt={item.author.name} />}
                          <AvatarFallback className="bg-primary/20 text-[11px] font-bold text-primary">
                            {item.author.name.slice(0, 1).toUpperCase()}
                          </AvatarFallback>
                        </Avatar>
                      </Link>
                      <span className="min-w-0">
                        <Link
                          to={`/inventor/${item.author.userId}`}
                          className="block max-w-[40vw] truncate text-sm font-bold text-white drop-shadow md:max-w-[30vw]"
                        >
                          {item.author.name}
                        </Link>
                        {item.author.handle && (
                          <span className="block max-w-[40vw] truncate text-[11px] text-white/60 md:max-w-[30vw]">
                            @{item.author.handle}
                          </span>
                        )}
                      </span>
                      {!isMine && (
                        <Button
                          size="sm"
                          variant={isFollowed ? "outline" : "default"}
                          className={`h-6 shrink-0 rounded-lg px-2 text-[10px] ${isFollowed ? "border-white/30 bg-transparent text-white" : "bg-accent text-black"}`}
                          onClick={() => onFollow(item.author.userId)}
                        >
                          {isFollowed ? <UserCheck className="mr-1 h-3 w-3" /> : <UserPlus className="mr-1 h-3 w-3" />}
                          {isFollowed ? "Following" : "Follow"}
                        </Button>
                      )}
                    </div>
                    <div>
                      <p className="gold-text text-[10px] font-bold uppercase tracking-[0.18em]">
                        {item.category}
                      </p>
                      <h2 className="mt-1 text-base font-bold text-white leading-snug">{item.title}</h2>
                      {item.desc && <p className="mt-1 line-clamp-2 text-xs text-white/70">{item.desc}</p>}
                      {item.to && (
                        <Link
                          to={item.to}
                          className="mt-2 inline-flex items-center gap-1 rounded-lg border border-white/25 bg-black/50 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-sm transition-smooth hover:border-accent/60"
                        >
                          View the invention
                        </Link>
                      )}
                    </div>
                  </div>

                  {/* sound toggle */}
                  {!isPhoto && !ytMatch && (
                    <button
                      type="button"
                      onClick={() => setMuted((m) => !m)}
                      className="absolute bottom-3 left-3 z-10 flex h-8 w-8 items-center justify-center rounded-full border border-white/20 bg-black/50 text-white backdrop-blur-sm"
                      aria-label={muted ? "Turn the sound on" : "Turn the sound off"}
                    >
                      {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                    </button>
                  )}
                </div>
              </div>
            );
          })}

          {/* tap a photo and it opens alone, full-screen, in its own frame */}
          {zoom && <Lightbox src={zoom} alt="Showcase photo" onClose={() => setZoom(null)} />}
        </div>
      )}

      {/* comments sheet — the clip's conversation, one panel over the reel */}
      {commentsFor && (
        <div
          className="absolute inset-0 z-30 flex items-end justify-center bg-black/80 p-4 md:items-center"
          onClick={() => setCommentsFor(null)}
        >
          <Card className="flex max-h-[70vh] w-full max-w-md flex-col p-4" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-bold">Comments</h2>
              <Button variant="ghost" size="icon" className="h-7 w-7 rounded-lg" onClick={() => setCommentsFor(null)} aria-label="Close">
                <X className="h-4 w-4" />
              </Button>
            </div>
            <p className="mb-3 truncate text-xs text-muted-foreground">On “{commentsFor.title}”</p>

            <div className="min-h-[120px] flex-1 space-y-3 overflow-y-auto pr-1">
              {commentsLoading ? (
                <div className="flex items-center justify-center gap-2 py-8 text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin text-accent" /> <span className="text-xs">Loading comments…</span>
                </div>
              ) : comments.length === 0 ? (
                <p className="py-8 text-center text-xs text-muted-foreground">
                  No comments yet — say something about this clip.
                </p>
              ) : (
                comments.map((c) => {
                  const name = c.author?.display_name || c.author?.username || "Inventor";
                  const canDelete = !!user && (c.user_id === user.id || isAdmin);
                  return (
                    <div key={c.id} className="flex items-start gap-2.5">
                      <Link to={`/inventor/${c.user_id}`} onClick={() => setCommentsFor(null)} className="shrink-0">
                        <Avatar className="h-8 w-8 border border-accent/30">
                          {c.author?.avatar_url && <AvatarImage src={c.author.avatar_url} alt={name} />}
                          <AvatarFallback className="bg-primary/10 text-[11px] font-bold text-primary">
                            {name.slice(0, 1).toUpperCase()}
                          </AvatarFallback>
                        </Avatar>
                      </Link>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span className="truncate text-xs font-semibold">{name}</span>
                          <span className="shrink-0 text-[10px] text-muted-foreground">{timeAgo(c.created_at)}</span>
                        </span>
                        <span className="mt-0.5 block whitespace-pre-wrap break-words text-sm">{c.body}</span>
                      </span>
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => removeComment(c.id)}
                          className="shrink-0 rounded-lg p-1.5 text-muted-foreground transition-smooth hover:bg-destructive/10 hover:text-destructive"
                          aria-label="Remove this comment"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {user ? (
              <div className="mt-3 flex items-center gap-2 border-t border-border/40 pt-3">
                <Input
                  value={commentDraft}
                  onChange={(e) => setCommentDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      void submitComment();
                    }
                  }}
                  placeholder="Add a comment…"
                  maxLength={500}
                  className="rounded-full border-border/60"
                />
                <Button
                  size="icon"
                  className="shrink-0 rounded-full bg-gradient-primary"
                  onClick={() => void submitComment()}
                  disabled={commentBusy || commentDraft.trim().length === 0}
                  aria-label="Post the comment"
                >
                  {commentBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                </Button>
              </div>
            ) : (
              <p className="mt-3 border-t border-border/40 pt-3 text-center text-xs text-muted-foreground">
                Sign in to join the conversation.
              </p>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
