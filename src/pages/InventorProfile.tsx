import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowRight, Building2, Film, Lightbulb, Loader2, MapPin, MessageSquare,
  UserCheck, UserPlus, Zap,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  fetchInventions, fetchLikesSummary, fetchMember, fetchNetworkPosts,
  fetchSparkPosts, toggleFollow,
  type Invention, type MemberCard, type NetworkPost, type SparkPost,
} from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import { BULB_ART } from "@/assets/bulb-art";
import { toast } from "sonner";

function timeAgo(iso: string): string {
  const seconds = Math.max(1, (Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 60) return "just now";
  const minutes = seconds / 60;
  if (minutes < 60) return `${Math.floor(minutes)}m ago`;
  const hours = minutes / 60;
  if (hours < 24) return `${Math.floor(hours)}h ago`;
  const days = hours / 24;
  if (days < 30) return `${Math.floor(days)}d ago`;
  return new Date(iso).toLocaleDateString();
}

function countLabel(n: number, one: string, many: string): string {
  return `${n.toLocaleString()} ${n === 1 ? one : many}`;
}

/**
 * The account page — /inventor/:userId. Opened from anywhere an account is
 * tapped (the Spark reel's creator strip, feed posts, Explore, invention
 * pages). Shows the identity, the follower graph and everything the member
 * released: ideas, spark clips and network posts.
 */
export default function InventorProfile() {
  const { userId } = useParams<{ userId: string }>();
  const { user } = useAuth();

  const [member, setMember] = useState<MemberCard | null>(null);
  const [inventions, setInventions] = useState<Invention[]>([]);
  const [sparks, setSparks] = useState<SparkPost[]>([]);
  const [posts, setPosts] = useState<NetworkPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const [following, setFollowing] = useState(false);
  const [followBusy, setFollowBusy] = useState(false);

  const isSelf = !!user && user.id === userId;

  const load = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    setFailed(false);
    try {
      const [m, invs, allSparks, p] = await Promise.all([
        fetchMember(userId),
        fetchInventions({ author: userId, limit: 60 }),
        fetchSparkPosts(),
        fetchNetworkPosts({ author: userId, limit: 40 }),
      ]);
      setMember(m);
      setInventions(invs);
      setSparks(allSparks.filter((s) => s.user_id === userId));
      setPosts(p);
      if (user) {
        try {
          const summary = await fetchLikesSummary([], [userId]);
          setFollowing(summary.following.includes(userId));
        } catch {
          /* follow state stays false — the button still works */
        }
      }
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [userId, user]);

  useEffect(() => {
    void load();
  }, [load]);

  const onFollow = async () => {
    if (!user) {
      toast.error("Sign in to follow inventors.");
      return;
    }
    if (followBusy) return;
    setFollowBusy(true);
    try {
      const res = await toggleFollow(userId as string);
      setFollowing(res.following);
      toast.success(res.following ? "Following — their sparks land in your feed." : "Unfollowed.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update the follow.");
    } finally {
      setFollowBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col bg-background">
        <Navbar />
        <div className="flex flex-1 items-center justify-center gap-3 text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin text-accent" />
          <span className="text-sm">Opening the account…</span>
        </div>
        <Footer />
      </div>
    );
  }

  if (failed || !member) {
    return (
      <div className="flex min-h-screen flex-col bg-background">
        <Navbar />
        <Card className="mx-auto my-16 max-w-lg p-8 text-center">
          <Lightbulb className="mx-auto h-6 w-6 text-accent" />
          <p className="mt-3 font-semibold">This account could not be opened.</p>
          <p className="mt-1 text-sm text-muted-foreground">
            The member may be new or the Network is out of reach right now.
          </p>
          <Button asChild variant="outline" className="mt-5 rounded-lg border-accent/40">
            <Link to="/browse">Back to the archive</Link>
          </Button>
        </Card>
        <Footer />
      </div>
    );
  }

  const name = member.display_name || member.username || "Inventor";
  const initial = name.slice(0, 1).toUpperCase();
  const counts = member.counts;

  const stats: { label: string; value: number }[] = [
    { label: "Followers", value: counts.followers },
    { label: "Following", value: counts.following },
    { label: "Ideas", value: counts.inventions },
    { label: "Sparks", value: counts.sparks },
    { label: "Posts", value: counts.posts },
  ];

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Navbar />

      <main className="relative flex-1">
        <div className="bg-gradient-mesh pointer-events-none absolute inset-0 opacity-30" />

        <div className="relative mx-auto max-w-6xl px-4 py-10 md:px-6 md:py-14">
          {/* identity header */}
          <section className="relative overflow-hidden rounded-[1.6rem] border border-accent/20 bg-gradient-hero p-6 md:p-8">
            <div className="relative flex flex-col items-center gap-6 text-center md:flex-row md:text-left">
              <Avatar className="h-24 w-24 border-2 border-accent/50 md:h-28 md:w-28">
                {member.avatar_url ? (
                  <AvatarImage src={member.avatar_url} alt={name} />
                ) : null}
                <AvatarFallback className="bg-primary/15 text-3xl font-bold text-primary">
                  {initial}
                </AvatarFallback>
              </Avatar>

              <div className="min-w-0 flex-1">
                <h1 className="text-2xl font-bold md:text-3xl">{name}</h1>
                {member.username && (
                  <p className="gold-text mt-1 text-sm font-medium">@{member.username}</p>
                )}
                {member.bio && (
                  <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">{member.bio}</p>
                )}
                <p className="mt-2 flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-muted-foreground md:justify-start">
                  {member.company && (
                    <span className="inline-flex items-center gap-1">
                      <Building2 className="h-3 w-3 text-accent/70" /> {member.company}
                    </span>
                  )}
                  {member.location && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3 w-3 text-accent/70" /> {member.location}
                    </span>
                  )}
                  {member.member_since && (
                    <span className="inline-flex items-center gap-1">
                      Joined {new Date(member.member_since).toLocaleDateString(undefined, { month: "short", year: "numeric" })}
                    </span>
                  )}
                </p>
              </div>

              {isSelf ? (
                <Button asChild variant="outline" className="shrink-0 rounded-lg border-accent/40">
                  <Link to="/profile">Edit your profile</Link>
                </Button>
              ) : (
                <div className="flex shrink-0 flex-col gap-2">
                  <Button
                    variant={following ? "outline" : "default"}
                    className="rounded-lg"
                    disabled={followBusy}
                    onClick={onFollow}
                  >
                    {followBusy ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : following ? (
                      <UserCheck className="mr-2 h-4 w-4" />
                    ) : (
                      <UserPlus className="mr-2 h-4 w-4" />
                    )}
                    {following ? "Following" : "Follow"}
                  </Button>
                  <Button asChild variant="outline" size="sm" className="rounded-lg border-border/60 text-muted-foreground">
                    <Link to="/network/inbox">
                      <MessageSquare className="mr-2 h-4 w-4" /> Chat
                    </Link>
                  </Button>
                </div>
              )}
            </div>
          </section>

          {/* the numbers row */}
          <section className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
            {stats.map((s) => (
              <Card key={s.label} className="px-4 py-3 text-center">
                <p className="text-xl font-bold">{s.value.toLocaleString()}</p>
                <p className="text-[11px] uppercase tracking-wider text-muted-foreground">{s.label}</p>
              </Card>
            ))}
          </section>

          {/* their spark clips */}
          {sparks.length > 0 && (
            <section className="mt-10">
              <h2 className="mb-4 flex items-center gap-2 text-lg font-bold md:text-xl">
                <Film className="h-5 w-5 text-accent" />
                Their sparks
                <span className="text-sm font-normal text-muted-foreground">
                  {countLabel(sparks.length, "clip", "clips")}
                </span>
              </h2>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
                {sparks.map((s) => {
                  const isPhoto = s.video_url.startsWith("data:image/") || /\.(jpe?g|png|gif|webp|avif)(\?|#|$)/i.test(s.video_url);
                  return (
                    <Link
                      key={s.id}
                      to={`/network/spark?i=${s.id}`}
                      data-cursor="Play the clip"
                      className="group overflow-hidden rounded-xl border border-border/60 bg-card transition-smooth hover:border-accent/50"
                    >
                      <div className="relative aspect-[9/16] max-h-64 w-full overflow-hidden bg-black/80">
                        {isPhoto ? (
                          <img src={s.video_url} alt={s.title} className="h-full w-full object-cover" />
                        ) : (
                          <video
                            src={s.video_url}
                            muted
                            playsInline
                            preload="metadata"
                            className="h-full w-full object-cover"
                          />
                        )}
                        <span className="absolute inset-0 flex items-center justify-center">
                          <span className="flex h-10 w-10 items-center justify-center rounded-full border border-white/30 bg-black/50 text-white backdrop-blur-sm">
                            <Film className="h-4 w-4" />
                          </span>
                        </span>
                      </div>
                      <div className="p-3">
                        <p className="truncate text-sm font-semibold">{s.title}</p>
                        {s.caption && <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">{s.caption}</p>}
                        <p className="mt-1 text-[11px] text-muted-foreground">{timeAgo(s.created_at)}</p>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </section>
          )}

          {/* their ideas */}
          <section className="mt-10">
            <h2 className="mb-4 flex items-center gap-2 text-lg font-bold md:text-xl">
              <Zap className="h-5 w-5 text-accent" />
              Their ideas
              <span className="text-sm font-normal text-muted-foreground">
                {countLabel(inventions.length, "idea", "ideas")}
              </span>
            </h2>

            {inventions.length === 0 ? (
              <Card className="mx-auto max-w-lg p-8 text-center">
                <Lightbulb className="mx-auto h-6 w-6 text-accent" />
                <p className="mt-3 font-semibold">No ideas published yet.</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {isSelf ? "Your first idea belongs here — post it from the workshop." : "This inventor is still in the workshop — check back soon."}
                </p>
                {isSelf && (
                  <Button asChild className="mt-5 rounded-lg bg-gradient-primary">
                    <Link to="/post">Post an invention</Link>
                  </Button>
                )}
              </Card>
            ) : (
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {inventions.map((inv) => (
                  <Link
                    key={inv.id}
                    to={`/inventions/${inv.id}`}
                    data-cursor="Open this idea"
                    className="group overflow-hidden rounded-[1.2rem] border border-border/60 bg-card/80 transition-smooth hover:border-accent/40 hover:shadow-[var(--shadow-gold)]"
                  >
                    <div className="relative aspect-[4/3] overflow-hidden bg-secondary/40">
                      {inv.cover_image_url ? (
                        <img
                          src={inv.cover_image_url}
                          alt={inv.title}
                          loading="lazy"
                          className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.04]"
                        />
                      ) : inv.video_url ? (
                        <video src={inv.video_url} muted loop playsInline preload="metadata" className="h-full w-full object-cover" />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center">
                          <img src={BULB_ART} alt="" className="max-h-[65%] object-contain opacity-80" />
                        </div>
                      )}
                    </div>
                    <div className="p-4">
                      <p className="gold-text text-[11px] font-semibold uppercase tracking-[0.14em]">
                        {(inv.category ?? "").replace(/_/g, " ")}
                      </p>
                      <h3 className="mt-1 truncate font-semibold">{inv.title}</h3>
                      <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                        <Zap className="h-3 w-3 text-accent/70" />
                        {(inv.views || 0).toLocaleString()} views
                        <span className="ml-auto inline-flex items-center gap-0.5 text-accent opacity-0 transition-smooth group-hover:opacity-100">
                          Read <ArrowRight className="h-3 w-3" />
                        </span>
                      </p>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </section>

          {/* their network posts */}
          {posts.length > 0 && (
            <section className="mt-10">
              <h2 className="mb-4 flex items-center gap-2 text-lg font-bold md:text-xl">
                <MessageSquare className="h-5 w-5 text-accent" />
                Their posts
                <span className="text-sm font-normal text-muted-foreground">
                  {countLabel(posts.length, "post", "posts")}
                </span>
              </h2>
              <div className="space-y-3">
                {posts.map((p) => (
                  <Card key={p.id} className="p-4">
                    <Link to="/network/feed" data-cursor="Open the feed" className="block">
                      <p className="line-clamp-2 text-sm leading-relaxed">{p.body}</p>
                      <p className="mt-2 text-xs text-muted-foreground">{timeAgo(p.created_at)}</p>
                    </Link>
                  </Card>
                ))}
              </div>
            </section>
          )}
        </div>
      </main>

      <Footer />
    </div>
  );
}
