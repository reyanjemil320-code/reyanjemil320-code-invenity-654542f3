import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  ArrowUpRight, Heart, Image as ImageIcon, Lightbulb, Link2, Loader2, Mail,
  MessageCircle, Send, Share2, Trash2, UserCheck, UserPlus, Video as VideoIcon,
  Volume2, VolumeX,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAuth } from "@/hooks/useAuth";
import {
  fetchInvention, createNetworkPost, deleteNetworkPost, fetchNetworkPosts,
  FEED_UPLOAD_BYTES, fetchLikesSummary, toggleLike, toggleFollow, uploadMediaChunked, type InventionDetail, type NetworkPost,
} from "@/lib/api";
import { compressImage } from "@/lib/media";
import { AutoVideo } from "@/components/home/TrendingNow";
import { Lightbox } from "@/components/network/Lightbox";
import { SendToDialog } from "@/components/network/SendToDialog";
import { toast } from "sonner";

/**
 * The Network feed — real posts, stored in Turso (network_posts).
 * Inventions do NOT appear here on their own; they show up only when
 * a member explicitly attaches one to their post.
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

/** The showcase clip you tapped on the home page, staged here in The Network. */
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
      <Card className="mb-6 flex items-center justify-center gap-3 p-8 text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin text-accent" />
        <span className="text-sm">Fetching the clip you tapped&hellip;</span>
      </Card>
    );
  }

  const { invention, author } = detail;
  const inventorName = author?.display_name || invention.author?.display_name || "Inventor";
  const initial = inventorName.slice(0, 1).toUpperCase();
  const accountTo = `/inventor/${invention.user_id}`;

  return (
    <Card className="mb-6 overflow-hidden p-0">
      <div className="flex items-center gap-2 border-b border-border/60 px-5 py-3">
        <span className="text-xs font-bold uppercase tracking-[0.16em] gold-text">
          Brought over from the home page
        </span>
      </div>

      <div className="grid gap-0 sm:grid-cols-[minmax(0,1fr)_auto]">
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
            <Link
              to={accountTo}
              data-cursor="Open the account"
              className="mb-4 flex items-center gap-3 rounded-2xl border border-accent/30 bg-accent/5 p-3 transition-smooth hover:border-accent/60 hover:bg-accent/10"
            >
              <Avatar className="h-10 w-10 border-2 border-accent/50">
                {author?.avatar_url && <AvatarImage src={author.avatar_url} alt={inventorName} />}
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

            <Button asChild className="w-full rounded-full bg-gradient-primary">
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

/** The clean autoplay clip inside a post card: no native pause/settings
 * buttons, no format menu — it plays by itself while on screen, loops, and a
 * tap flips the sound. The frame fits the clip's own shape. */
function PostVideo({ src }: { src: string }) {
  const ref = useRef<HTMLVideoElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [muted, setMuted] = useState(true);
  const [ratio, setRatio] = useState<number | null>(null);

  useEffect(() => {
    const wrap = wrapRef.current;
    const vid = ref.current;
    if (!wrap || !vid) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          void vid.play().catch(() => {
            /* retried on canplay */
          });
        } else {
          vid.pause();
        }
      },
      { threshold: 0.4 },
    );
    io.observe(wrap);
    return () => {
      io.disconnect();
      vid.pause();
    };
  }, []);

  return (
    <div
      ref={wrapRef}
      className="relative w-full border-y border-border/40 bg-black"
      style={ratio ? { aspectRatio: String(ratio), maxHeight: 620 } : undefined}
      onClick={() => setMuted((m) => !m)}
      data-cursor={muted ? "Sound on" : "Sound off"}
    >
      <video
        ref={ref}
        src={src}
        muted={muted}
        loop
        playsInline
        preload="metadata"
        onLoadedMetadata={(e) => {
          const v = e.currentTarget;
          if (v.videoWidth && v.videoHeight) setRatio(v.videoWidth / v.videoHeight);
          void v.play().catch(() => {});
        }}
        onCanPlay={() => {
          if (ref.current) void ref.current.play().catch(() => {});
        }}
        className="h-full w-full cursor-pointer object-contain"
      />
      <span className="pointer-events-none absolute right-3 top-3 z-10 inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/20 bg-black/45 text-white/90 backdrop-blur-md">
        {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
      </span>
    </div>
  );
}

/** One post in the feed - with the social layer: like, share, send, follow. */
function PostCard({
  post,
  canDelete,
  onDelete,
  viewerId,
}: {
  post: NetworkPost;
  canDelete: boolean;
  onDelete: (id: string) => void;
  viewerId: string | null;
}) {
  const name = post.author.display_name || post.author.username || "Inventor";
  const initial = name.slice(0, 1).toUpperCase();
  const isMine = viewerId === post.user_id;

  const [liked, setLiked] = useState(!!post.liked_by_viewer);
  const [likeCount, setLikeCount] = useState(post.like_count ?? 0);
  const [likeBusy, setLikeBusy] = useState(false);
  const [following, setFollowing] = useState(!!post.viewer_follows_author);
  const [followBusy, setFollowBusy] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);
  const [lightbox, setLightbox] = useState<string | null>(null);

  const postUrl = `${window.location.origin}/network/feed#post-${post.id}`;
  const shareText = post.body.length > 90 ? `${post.body.slice(0, 90)}…` : post.body;

  const onLike = async () => {
    if (!viewerId) {
      toast.error("Sign in to like posts.");
      return;
    }
    if (likeBusy) return;
    setLikeBusy(true);
    try {
      const res = await toggleLike(post.id);
      setLiked(res.liked);
      setLikeCount(res.count);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not register the like.");
    } finally {
      setLikeBusy(false);
    }
  };

  const onFollow = async () => {
    if (!viewerId) {
      toast.error("Sign in to follow inventors.");
      return;
    }
    if (followBusy) return;
    setFollowBusy(true);
    try {
      const res = await toggleFollow(post.user_id);
      setFollowing(res.following);
      toast.success(res.following ? `Following ${name}.` : `Unfollowed ${name}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update the follow.");
    } finally {
      setFollowBusy(false);
    }
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(postUrl);
      toast.success("Post link copied - paste it anywhere.");
    } catch {
      toast.error("Could not copy the link.");
    }
  };

  return (
    <Card id={`post-${post.id}`} className="card-lift overflow-hidden p-0">
      <div className="flex items-center gap-3 px-5 pt-4">
        <Link to={`/inventor/${post.user_id}`} data-cursor="Open the account">
          <Avatar className="h-10 w-10 border border-accent/40">
            {post.author.avatar_url ? (
              <AvatarImage src={post.author.avatar_url} alt={name} />
            ) : null}
            <AvatarFallback className="bg-primary/10 text-sm font-bold text-primary">{initial}</AvatarFallback>
          </Avatar>
        </Link>
        <div className="min-w-0 flex-1">
          <Link to={`/inventor/${post.user_id}`} className="block truncate text-sm font-semibold hover:text-accent">
            {name}
          </Link>
          <p className="text-xs text-muted-foreground">
            {post.author.username ? `@${post.author.username} · ` : ""}{timeAgo(post.created_at)}
          </p>
        </div>

        {/* Follow the author right from their post */}
        {!isMine && (
          <Button
            variant={following ? "outline" : "default"}
            size="sm"
            className="h-7 rounded-lg px-3 text-xs"
            disabled={followBusy}
            onClick={onFollow}
          >
            {followBusy ? (
              <Loader2 className="mr-1 h-3 w-3 animate-spin" />
            ) : following ? (
              <UserCheck className="mr-1 h-3 w-3" />
            ) : (
              <UserPlus className="mr-1 h-3 w-3" />
            )}
            {following ? "Following" : "Follow"}
          </Button>
        )}

        {canDelete && (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="ghost" size="icon" className="h-8 w-8 rounded-full text-muted-foreground hover:text-destructive" aria-label="Delete post">
                <Trash2 className="h-4 w-4" />
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent className="glass-strong">
              <AlertDialogHeader>
                <AlertDialogTitle>Delete this post?</AlertDialogTitle>
                <AlertDialogDescription>This cannot be undone.</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={() => onDelete(post.id)}>Delete</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
      </div>

      <p className="whitespace-pre-wrap px-5 py-3 text-sm leading-relaxed">{post.body}</p>

      {post.image_url && (
        <button
          type="button"
          className="block w-full cursor-zoom-in"
          onClick={() => setLightbox(post.image_url!)}
          aria-label="Open the photo full-screen"
        >
          <img src={post.image_url} alt="Post photo" className="max-h-[420px] w-full border-y border-border/40 object-cover" loading="lazy" />
        </button>
      )}

      {post.video_url && <PostVideo src={post.video_url} />}

      {post.invention && (
        <Link
          to={`/inventions/${post.invention.id}`}
          className="mx-5 mb-4 mt-3 flex items-center gap-3 rounded-2xl border border-accent/30 bg-accent/5 p-3 transition-smooth hover:border-accent/60 hover:bg-accent/10"
          data-cursor="See the invention"
        >
          {post.invention.cover_image_url ? (
            <img src={post.invention.cover_image_url} alt="" className="h-12 w-16 shrink-0 rounded-lg object-cover" />
          ) : (
            <div className="flex h-12 w-16 shrink-0 items-center justify-center rounded-lg bg-secondary/60">
              <Lightbulb className="h-5 w-5 text-accent/70" />
            </div>
          )}
          <span className="min-w-0 flex-1">
            <span className="gold-text block text-[10px] font-bold uppercase tracking-wider">Shared invention</span>
            <span className="block truncate text-sm font-semibold">{post.invention.title}</span>
          </span>
          <ArrowUpRight className="h-4 w-4 shrink-0 text-accent" />
        </Link>
      )}

      {/* the social row - like, share, send */}
      <div className="flex items-center gap-1 border-t border-border/40 px-3 py-1.5">
        <Button
          variant="ghost"
          size="sm"
          className={`h-8 rounded-lg px-3 text-xs ${liked ? "text-accent" : "text-muted-foreground"}`}
          disabled={likeBusy}
          onClick={onLike}
          aria-pressed={liked}
        >
          {likeBusy ? (
            <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
          ) : (
            <Heart className={`mr-1.5 h-3.5 w-3.5 ${liked ? "fill-accent" : ""}`} />
          )}
          {likeCount > 0 ? likeCount : "Like"}
        </Button>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="sm" className="h-8 rounded-lg px-3 text-xs text-muted-foreground">
              <Share2 className="mr-1.5 h-3.5 w-3.5" /> Share
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="glass-strong rounded-xl">
            <DropdownMenuItem onClick={copyLink}>
              <Link2 className="mr-2 h-3.5 w-3.5" /> Copy link
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setSendOpen(true)}>
              <MessageCircle className="mr-2 h-3.5 w-3.5" /> Send to a member
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() =>
                window.open(`https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(postUrl)}`, "_blank")}
            >
              <Share2 className="mr-2 h-3.5 w-3.5" /> Share on X
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() =>
                window.open(`mailto:?subject=${encodeURIComponent("An Invenity post worth seeing")}&body=${encodeURIComponent(`${shareText}\n${postUrl}`)}`)}
            >
              <Mail className="mr-2 h-3.5 w-3.5" /> Email
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <Button
          variant="ghost"
          size="sm"
          className="h-8 rounded-lg px-3 text-xs text-muted-foreground"
          onClick={() => setSendOpen(true)}
        >
          <Send className="mr-1.5 h-3.5 w-3.5" /> Send
        </Button>
      </div>

      {/* in-app send: straight into a member's inbox, no external apps */}
      <SendToDialog open={sendOpen} onOpenChange={setSendOpen} message={`${shareText}\n${postUrl}`} />

      {/* tap a photo to see it full-screen, individually */}
      {lightbox && (
        <Lightbox src={lightbox} alt="Post photo" onClose={() => setLightbox(null)} />
      )}
    </Card>
  );
}

export default function Feed() {
  const { user, isAdmin } = useAuth();
  const [posts, setPosts] = useState<NetworkPost[]>([]);
  const [postsLoading, setPostsLoading] = useState(true);
  const [body, setBody] = useState("");
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [posting, setPosting] = useState(false);
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);

  const loadPosts = useCallback(async () => {
    try {
      const list = await fetchNetworkPosts({ limit: 60 });
      // Hydrate the social layer in one call: like counts for every post,
      // which ones the viewer already liked, which authors the viewer follows
      try {
        const ids = list.map((p) => p.id);
        if (ids.length > 0) {
          const authors = [...new Set(list.map((p) => p.user_id))];
          const summary = await fetchLikesSummary(ids, authors);
          const likedSet = new Set(summary.liked);
          const followSet = new Set(summary.following);
          setPosts(
            list.map((p) => ({
              ...p,
              like_count: summary.likes[p.id] ?? 0,
              liked_by_viewer: likedSet.has(p.id),
              viewer_follows_author: followSet.has(p.user_id),
            })),
          );
        } else {
          setPosts(list);
        }
      } catch {
        setPosts(list);
      }
    } catch {
      /* keep the current list on transient errors */
    } finally {
      setPostsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPosts();
    const timer = window.setInterval(() => void loadPosts(), 15000);
    return () => window.clearInterval(timer);
  }, [loadPosts]);

  const canDelete = (post: NetworkPost) => (user && post.user_id === user.id) || isAdmin;

  const submit = async () => {
    if (!user) {
      toast.error("Sign in to post to The Network.");
      return;
    }
    if (body.trim().length < 2) {
      toast.error("Write a little more before posting.");
      return;
    }
    setPosting(true);
    try {
      let imageUrl: string | null = null;
      if (photoFile) {
        const compressed = await compressImage(photoFile, { maxDimension: 1100, maxBytes: 140_000 });
        imageUrl = compressed.dataUrl;
      }
      let videoUrl: string | null = null;
      if (videoFile) {
        // real multi-MB device clips ride the chunked same-origin upload —
        // served back from /api/media/:id with Range support
        setUploadPct(0);
        videoUrl = await uploadMediaChunked(videoFile, (p) => {
          setUploadPct(Math.round((p.sent / p.total) * 100));
        }, FEED_UPLOAD_BYTES);
        setUploadPct(null);
      }
      await createNetworkPost({ body: body.trim(), image_url: imageUrl, video_url: videoUrl });
      setBody("");
      setPhotoFile(null);
      setVideoFile(null);
      if (photoInputRef.current) photoInputRef.current.value = "";
      if (videoInputRef.current) videoInputRef.current.value = "";
      toast.success("Posted to The Network.");
      await loadPosts();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not publish the post.");
    } finally {
      setPosting(false);
      setUploadPct(null);
    }
  };

  const removePost = async (id: string) => {
    try {
      await deleteNetworkPost(id);
      setPosts((prev) => prev.filter((p) => p.id !== id));
      toast.success("Post deleted.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete the post.");
    }
  };

  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-6">
      <HomeSpotlight />

      <Card className="mb-6 p-5">
        <div className="flex items-start gap-3">
          <Avatar className="h-10 w-10 border border-accent/30">
            <AvatarFallback className="bg-primary/10 font-bold text-primary">
              {(user?.email || "U").slice(0, 1).toUpperCase()}
            </AvatarFallback>
          </Avatar>
          <div className="flex-1">
            {user ? (
              <>
                <Textarea
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Share progress, ask the network a question, or tell what you are building…"
                  className="min-h-20 resize-none rounded-2xl border-border/60"
                />
                <div className="mt-3 flex items-center justify-between gap-3">
                  <label
                    className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-border px-3 py-1.5 text-xs text-muted-foreground transition-smooth hover:border-accent/50 hover:text-accent"
                    onClick={() => photoInputRef.current?.click()}
                  >
                    <ImageIcon className="h-3.5 w-3.5" />
                    {photoFile ? photoFile.name.slice(0, 18) || "Photo attached" : "Photo"}
                  </label>
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => setPhotoFile(e.target.files?.[0] ?? null)}
                  />
                  <label
                    className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-border px-3 py-1.5 text-xs text-muted-foreground transition-smooth hover:border-accent/50 hover:text-accent"
                    onClick={() => videoInputRef.current?.click()}
                  >
                    <VideoIcon className="h-3.5 w-3.5" />
                    {videoFile ? videoFile.name.slice(0, 18) || "Clip attached" : "Video"}
                  </label>
                  <input
                    ref={videoInputRef}
                    type="file"
                    accept="video/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0] ?? null;
                      if (f && f.size > FEED_UPLOAD_BYTES) {
                        toast.error("Feed clips can be up to 100MB — trim it first.");
                        return;
                      }
                      setVideoFile(f);
                    }}
                  />
                  <Button
                    size="sm"
                    className="rounded-lg bg-gradient-primary"
                    onClick={submit}
                    disabled={posting || body.trim().length < 2}
                  >
                    {posting ? (
                      <>
                        <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
                        {uploadPct !== null ? `Uploading ${uploadPct}%` : "Posting…"}
                      </>
                    ) : (
                      <>
                        <Send className="mr-2 h-3.5 w-3.5" /> Post
                      </>
                    )}
                  </Button>
                </div>
              </>
            ) : (
              <div className="rounded-2xl border border-border/60 bg-secondary/30 p-4 text-center">
                <p className="text-sm text-muted-foreground">Sign in to post to The Network.</p>
                <Button asChild size="sm" className="mt-3 rounded-lg bg-gradient-primary">
                  <Link to="/auth">Sign in</Link>
                </Button>
              </div>
            )}
          </div>
        </div>
      </Card>

      {postsLoading ? (
        <div className="flex items-center justify-center gap-3 py-10 text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin text-accent" />
          <span className="text-sm">Loading the network…</span>
        </div>
      ) : posts.length === 0 ? (
        <Card className="p-10 text-center">
          <div className="mx-auto mb-4 w-fit">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-lg border border-border/60 bg-secondary/40">
              <Send className="text-accent h-6 w-6" />
            </div>
          </div>
          <h2 className="mb-2 text-xl font-bold">
            The feed is <span className="gold-text">yours to start</span>
          </h2>
          <p className="mx-auto max-w-sm text-sm text-muted-foreground">
            Be the first to post. Share what you are building, ask a question, or attach one of your
            inventions — only posts appear here, inventions stay in Browse until you share them.
          </p>
        </Card>
      ) : (
        <div className="space-y-5">
          {posts.map((post) => (
            <PostCard
              key={post.id}
              post={post}
              canDelete={canDelete(post)}
              onDelete={removePost}
              viewerId={user?.id ?? null}
            />
          ))}
        </div>
      )}
    </div>
  );
}
