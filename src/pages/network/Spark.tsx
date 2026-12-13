import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Flame, Lightbulb, Loader2, Plus, Send, Video, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fetchInventions, fetchSparkPosts, createSparkPost, deleteSparkPost, type Invention, type SparkPost } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import { toast } from "sonner";

/**
 * Spark — a vertical reel of demo videos: clips members add DIRECTLY here,
 * plus the videos inventors shared on their inventions. Swipe through, tap
 * through to the source page.
 */

interface ReelItem {
  key: string;
  videoUrl: string;
  poster?: string | null;
  title: string;
  desc: string;
  category: string;
  to: string | null;
  ownSparkId: string | null;
}

export default function Spark() {
  const { user, isAdmin } = useAuth();
  const [items, setItems] = useState<ReelItem[]>([]);
  const [loading, setLoading] = useState(true);

  // the direct add-video form
  const [adding, setAdding] = useState(false);
  const [videoUrl, setVideoUrl] = useState("");
  const [title, setTitle] = useState("");
  const [caption, setCaption] = useState("");
  const [posting, setPosting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([fetchInventions({ limit: 100 }), fetchSparkPosts()])
      .then(([inventions, sparks]) => {
        if (cancelled) return;
        const fromSparks: ReelItem[] = sparks.map((s: SparkPost) => ({
          key: `spark-${s.id}`,
          videoUrl: s.video_url,
          poster: null,
          title: s.title,
          desc: s.caption ?? "",
          category: "Spark",
          to: null,
          ownSparkId: user && (s.user_id === user.id || isAdmin) ? s.id : null,
        }));
        const fromInventions: ReelItem[] = inventions
          .filter((i: Invention) => i.video_url)
          .map((i: Invention) => ({
            key: `inv-${i.id}`,
            videoUrl: i.video_url as string,
            poster: i.cover_image_url,
            title: i.title,
            desc: i.description ?? "",
            category: (i.category ?? "").replace(/_/g, " "),
            to: `/inventions/${i.id}`,
            ownSparkId: null,
          }));
        setItems([...fromSparks, ...fromInventions]);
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
  }, [user, isAdmin]);

  const openAdd = () => {
    if (!user) {
      toast.error("Sign in to add a video to the Spark.");
      return;
    }
    setAdding(true);
  };

  const submitVideo = async () => {
    if (posting) return;
    if (!/^https?:\/\//i.test(videoUrl.trim())) {
      toast.error("Paste a video link starting with https://");
      return;
    }
    if (!title.trim()) {
      toast.error("Give the spark a short title.");
      return;
    }
    setPosting(true);
    try {
      await createSparkPost({ video_url: videoUrl.trim(), title: title.trim(), caption: caption.trim() });
      toast.success("Video added to the Spark.");
      setVideoUrl("");
      setTitle("");
      setCaption("");
      setAdding(false);
      // refresh the reel
      const sparks = await fetchSparkPosts();
      setItems((prev) => {
        const fromInventions = prev.filter((p) => p.key.startsWith("inv-"));
        const fromSparks: ReelItem[] = sparks.map((s: SparkPost) => ({
          key: `spark-${s.id}`,
          videoUrl: s.video_url,
          poster: null,
          title: s.title,
          desc: s.caption ?? "",
          category: "Spark",
          to: null,
          ownSparkId: user && (s.user_id === user.id || isAdmin) ? s.id : null,
        }));
        return [...fromSparks, ...fromInventions];
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not add the video.");
    } finally {
      setPosting(false);
    }
  };

  const removeSpark = async (id: string) => {
    try {
      await deleteSparkPost(id);
      setItems((prev) => prev.filter((p) => p.ownSparkId !== id));
      toast.success("Video removed from the Spark.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not remove the video.");
    }
  };

  return (
    <div className="relative h-[calc(100vh-3.5rem-2.5rem)] md:h-[calc(100vh-3.5rem)]">
      <div className="absolute right-4 top-4 z-20">
        <Button size="sm" variant="secondary" className="rounded-lg gap-1.5" onClick={openAdd}>
          <Plus className="h-4 w-4" /> Add video
        </Button>
      </div>

      {adding && (
        <div className="absolute inset-x-0 top-0 z-30 flex justify-center bg-black/80 p-4">
          <Card className="w-full max-w-md p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-bold">
                <Video className="h-4 w-4 text-accent" /> Add a video to the Spark
              </h2>
              <Button variant="ghost" size="icon" className="h-7 w-7 rounded-lg" onClick={() => setAdding(false)} aria-label="Close">
                <X className="h-4 w-4" />
              </Button>
            </div>
            <div className="space-y-3">
              <div>
                <Label htmlFor="spark-video">Video link</Label>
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
              <Button onClick={submitVideo} disabled={posting} className="w-full rounded-lg bg-gradient-primary">
                {posting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                Add to Spark
              </Button>
              <p className="text-xs text-muted-foreground">
                The clip plays right in the reel - no invention post needed. You can remove it any time; admins moderate it too.
              </p>
            </div>
          </Card>
        </div>
      )}

      {loading ? (
        <div className="flex h-full items-center justify-center gap-3 text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin text-accent" />
          <span className="text-sm">Loading sparks…</span>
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
              No sparks yet — <span className="gold-text">light the first one</span>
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
        <div className="h-full snap-y snap-mandatory overflow-y-scroll bg-black/90">
          {items.map((item) => (
            <div key={item.key} className="relative flex h-full snap-start items-center justify-center px-4 py-6">
              <div className="relative aspect-[9/16] max-h-full w-auto max-w-[min(92vw,480px)] overflow-hidden rounded-xl border border-accent/20 bg-black md:aspect-video">
                {(() => {
                  const yt = item.videoUrl.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([\w-]{6,})/);
                  if (yt) {
                    return (
                      <iframe
                        src={`https://www.youtube.com/embed/${yt[1]}`}
                        title={item.title}
                        className="h-full w-full"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                      />
                    );
                  }
                  return (
                    <video
                      src={item.videoUrl}
                      poster={item.poster ?? undefined}
                      muted
                      loop
                      playsInline
                      controls
                      className="h-full w-full object-cover"
                    />
                  );
                })()}
                <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/40 to-transparent p-4 pt-10">
                  <div>
                    <p className="gold-text text-[10px] font-bold uppercase tracking-[0.18em]">
                      {item.category}
                    </p>
                    <h2 className="mt-1 text-base font-bold text-white leading-snug">{item.title}</h2>
                    {item.desc && <p className="mt-1 line-clamp-2 text-xs text-white/70">{item.desc}</p>}
                  </div>
                </div>
                {item.ownSparkId && (
                  <button
                    type="button"
                    onClick={() => removeSpark(item.ownSparkId as string)}
                    className="absolute right-3 top-3 z-10 rounded-lg border border-white/20 bg-black/50 px-2.5 py-1 text-xs font-semibold text-white backdrop-blur-sm transition-smooth hover:bg-destructive"
                  >
                    Remove
                  </button>
                )}
                {item.to && (
                  <Link
                    to={item.to}
                    data-cursor="Open the invention"
                    className="absolute inset-0 h-full w-full"
                    aria-label={`Open ${item.title}`}
                  />
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
