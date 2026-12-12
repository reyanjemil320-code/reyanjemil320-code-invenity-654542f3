import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import {
  Activity,
  Ban,
  Crown,
  Images,
  KeyRound,
  Lightbulb,
  Loader2,
  LogOut,
  Plus,
  RotateCcw,
  Save,
  Search,
  Shield,
  ShieldCheck,
  ShieldOff,
  Trash2,
  UserCheck,
  Users,
  Video,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  fetchAdminOverview,
  fetchAuth,
  fetchSlides,
  saveSlides,
  adminBan,
  adminModerate,
  changePassword,
  type AdminMember,
  type AdminOverview,
  type DeckSlide,
} from "@/lib/api";
import { compressImage } from "@/lib/media";
import { useAuth } from "@/hooks/useAuth";
import { toast } from "sonner";

/**
 * The admin controller - everything that runs the site lives here:
 *  - ban / unban accounts (banned members are signed out everywhere)
 *  - moderate inventions and network posts: approve (unhide), hide, delete,
 *    strip videos/photos
 *  - change the admin password
 *  - control the home-page live preview: the admin picks the images that
 *    cycle inside the animation
 * Sign in on the normal sign-in page with the email `admin`.
 */

export default function AdminDashboard() {
  const navigate = useNavigate();
  const { user, isAdmin, loading: authLoading, signOut } = useAuth();
  const [loading, setLoading] = useState(true);
  const [members, setMembers] = useState<AdminMember[]>([]);
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [query, setQuery] = useState("");
  const [acting, setActing] = useState<string | null>(null);

  // password change
  const [pwCurrent, setPwCurrent] = useState("");
  const [pwNew, setPwNew] = useState("");
  const [pwConfirm, setPwConfirm] = useState("");
  const [pwBusy, setPwBusy] = useState(false);

  // live-preview slides
  const [slides, setSlides] = useState<DeckSlide[]>([]);
  const [slidesLoaded, setSlidesLoaded] = useState(false);
  const [slideBusy, setSlideBusy] = useState(false);
  const slideFileRef = useRef<HTMLInputElement>(null);

  const load = async () => {
    setLoading(true);
    try {
      const data = await fetchAdminOverview();
      setOverview(data);
      setMembers(data.members);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not load admin data.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!authLoading && isAdmin) void load();
  }, [authLoading, isAdmin]);

  useEffect(() => {
    if (!authLoading || !isAdmin) return;
    let cancelled = false;
    fetchSlides()
      .then((s) => {
        if (!cancelled) setSlides(s ?? []);
      })
      .catch(() => {
        /* the manager just starts from the defaults */
      })
      .finally(() => {
        if (!cancelled) setSlidesLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [authLoading, isAdmin]);

  const filtered = useMemo(() => {
    if (!query.trim()) return members;
    const q = query.toLowerCase();
    return members.filter(
      (u) =>
        u.username?.toLowerCase().includes(q) ||
        u.display_name?.toLowerCase().includes(q) ||
        u.email?.toLowerCase().includes(q),
    );
  }, [members, query]);

  /* ------------------------------ admin actions --------------------------- */

  const toggleAdminRole = async (row: AdminMember) => {
    setActing(row.user_id);
    try {
      await fetchAuth("/api/admin-role", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: row.user_id, make_admin: !row.isAdmin }),
      });
      toast.success(
        row.isAdmin ? `Removed admin from ${row.display_name || row.username}` : `Promoted ${row.display_name || row.username} to admin`,
      );
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Action failed.");
    } finally {
      setActing(null);
    }
  };

  const toggleBan = async (row: AdminMember) => {
    setActing(row.user_id);
    try {
      const res = await adminBan(row.user_id, !row.banned);
      toast.success(res.banned ? `${row.display_name || row.username} is banned and signed out everywhere.` : `${row.display_name || row.username} is unbanned.`);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not change the ban.");
    } finally {
      setActing(null);
    }
  };

  const moderate = async (type: "invention" | "post", id: string, action: "delete" | "clear_video") => {
    setActing(id);
    try {
      await adminModerate({ type, id, action });
      toast.success(action === "delete" ? "Deleted." : "Media removed.");
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Action failed.");
    } finally {
      setActing(null);
    }
  };

  const doChangePassword = async () => {
    if (pwNew !== pwConfirm) {
      toast.error("The two new passwords do not match.");
      return;
    }
    if (pwNew.length < 8 || !/[A-Za-z]/.test(pwNew) || !/[0-9]/.test(pwNew)) {
      toast.error("New password must be at least 8 characters with letters and numbers.");
      return;
    }
    setPwBusy(true);
    try {
      await changePassword({ current_password: pwCurrent, new_password: pwNew });
      setPwCurrent("");
      setPwNew("");
      setPwConfirm("");
      toast.success("Admin password changed. Other devices were signed out.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not change the password.");
    } finally {
      setPwBusy(false);
    }
  };

  /* --------------------------- live preview slides ------------------------- */

  const addSlideImage = async (file: File | null) => {
    if (!file) return;
    try {
      const compressed = await compressImage(file, { maxDimension: 1280, maxBytes: 190_000 });
      setSlides((prev) => [
        ...prev,
        { image: compressed.dataUrl, title: "", desc: "", tag: "", to: "/browse" },
      ]);
      toast.success("Image added to the preview - write its sentence and save.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not read the image.");
    } finally {
      if (slideFileRef.current) slideFileRef.current.value = "";
    }
  };

  const updateSlide = (i: number, patch: Partial<DeckSlide>) => {
    setSlides((prev) => prev.map((s, idx) => (idx === i ? { ...s, ...patch } : s)));
  };

  const removeSlide = (i: number) => {
    setSlides((prev) => prev.filter((_, idx) => idx !== i));
  };

  const saveAllSlides = async () => {
    const clean = slides
      .filter((s) => s.image)
      .map((s) => ({
        image: s.image,
        title: s.title.trim() || "Invenity",
        desc: s.desc.trim(),
        tag: s.tag.trim() || "Live preview",
        to: s.to.trim().startsWith("/") ? s.to.trim() : "/browse",
      }));
    setSlideBusy(true);
    try {
      await saveSlides(clean);
      setSlides(clean);
      toast.success("Live preview updated - the home page now cycles these images.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save the slides.");
    } finally {
      setSlideBusy(false);
    }
  };

  const resetSlides = async () => {
    setSlideBusy(true);
    try {
      await saveSlides([]);
      setSlides([]);
      toast.success("Back to the built-in live preview.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not reset the slides.");
    } finally {
      setSlideBusy(false);
    }
  };

  const lockOut = async () => {
    await signOut();
    toast.message("Signed out of admin");
    navigate("/");
  };

  /* -------------------------------- render --------------------------------- */

  if (authLoading) {
    return (
      <div className="flex min-h-screen flex-col bg-background">
        <Navbar />
        <main className="flex flex-1 items-center justify-center p-6">
          <Loader2 className="text-accent h-8 w-8 animate-spin" />
        </main>
        <Footer />
      </div>
    );
  }

  if (!user || !isAdmin) {
    return (
      <div className="flex min-h-screen flex-col bg-background">
        <Navbar />
        <main className="flex flex-1 items-center justify-center p-6">
          <Card className="glass-strong max-w-md p-10 text-center">
            <Shield className="text-accent mx-auto mb-4 h-12 w-12" />
            <h1 className="text-2xl font-bold">Admin area locked</h1>
            <p className="mt-3 text-muted-foreground">
              Sign in on the sign-in page with the admin email to open the controller.
            </p>
            <Button asChild className="mt-6 rounded-full bg-gradient-primary">
              <Link to="/auth">Go to sign in</Link>
            </Button>
          </Card>
        </main>
        <Footer />
      </div>
    );
  }

  const totals = overview?.totals ?? { members: 0, inventions: 0, admins: 0, posts: 0 };
  const statCards = [
    { label: "Members", value: totals.members, icon: Users },
    { label: "Inventions", value: totals.inventions, icon: Lightbulb },
    { label: "Network posts", value: totals.posts, icon: Activity },
    { label: "Admins", value: totals.admins, icon: Crown },
  ];

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Navbar />
      <main className="relative flex-1 px-4 py-8 md:px-6 md:py-12">
        <div className="bg-gradient-mesh pointer-events-none absolute inset-0 opacity-40" />
        <div className="relative mx-auto max-w-6xl space-y-6">

          {/* Hero */}
          <motion.section
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="relative overflow-hidden rounded-[2rem] border border-accent/20 bg-gradient-hero p-6 md:p-10"
          >
            <div className="starfield pointer-events-none absolute inset-0 opacity-40" />
            <div className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-accent/15 blur-3xl" />
            <div className="relative flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
              <div>
                <Badge className="gold-text mb-4 rounded-full border border-accent/40 bg-accent/10 px-4 py-1">
                  <Activity className="mr-1 h-3 w-3" /> Admin Control Room
                </Badge>
                <h1 className="text-3xl font-bold md:text-5xl">Mission control</h1>
                <p className="mt-3 max-w-2xl text-muted-foreground md:text-lg">
                  The controller for the whole site: ban and unban accounts, approve or remove inventions,
                  posts and videos, change the admin password, and decide what the home-page live preview shows.
                </p>
              </div>
              <Button variant="outline" onClick={lockOut} className="self-start rounded-full border-accent/40 hover:border-accent hover:text-accent">
                <LogOut className="mr-2 h-4 w-4" /> Sign out
              </Button>
            </div>
          </motion.section>

          {/* Stats */}
          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {statCards.map((s, i) => (
              <motion.div key={s.label} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
                <Card className="glass-strong card-lift p-5">
                  <s.icon className="text-accent h-5 w-5" />
                  <p className="text-shine mt-3 text-3xl font-bold">{loading ? "—" : s.value}</p>
                  <p className="text-sm text-muted-foreground">{s.label}</p>
                </Card>
              </motion.div>
            ))}
          </section>

          {/* Members: roles + bans */}
          <Card className="glass-strong p-5 md:p-6">
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div className="flex items-center gap-3">
                <Users className="text-accent h-5 w-5" />
                <h2 className="text-xl font-bold">Members</h2>
                <Badge variant="outline" className="rounded-full">{filtered.length}</Badge>
              </div>
              <div className="relative w-full md:w-80">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search name, username, or email"
                  className="rounded-full pl-9"
                />
              </div>
            </div>

            <div className="mt-5 space-y-3">
              {loading ? (
                Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-20 rounded-2xl" />)
              ) : filtered.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-border/60 p-10 text-center text-muted-foreground">
                  No members match your search.
                </div>
              ) : (
                filtered.map((u) => (
                  <motion.div
                    key={u.user_id}
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    className={`flex flex-col gap-4 rounded-2xl border border-border/60 p-4 md:flex-row md:items-center md:justify-between ${u.banned ? "opacity-60" : ""}`}
                  >
                    <div className="flex min-w-0 items-center gap-4">
                      <Avatar className="h-12 w-12 border border-accent/30">
                        <AvatarImage src={u.avatar_url || undefined} />
                        <AvatarFallback className="bg-primary/15 text-primary">
                          {(u.display_name || u.username || "U").slice(0, 1).toUpperCase()}
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate font-semibold">{u.display_name || u.username || "Unnamed"}</p>
                          {u.isAdmin && (
                            <Badge className="gold-text rounded-full border border-accent/40 bg-accent/10 px-2 py-0 text-[10px]">
                              <Crown className="mr-1 h-3 w-3" /> ADMIN
                            </Badge>
                          )}
                          {u.banned && (
                            <Badge variant="destructive" className="rounded-full px-2 py-0 text-[10px]">
                              <Ban className="mr-1 h-3 w-3" /> BANNED
                            </Badge>
                          )}
                        </div>
                        <p className="truncate text-xs text-muted-foreground">
                          @{u.username || "—"} · {u.email || "no email"}
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">{u.invention_count} inventions</p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        size="sm"
                        variant={u.isAdmin ? "outline" : "default"}
                        className="rounded-full"
                        disabled={acting === u.user_id}
                        onClick={() => toggleAdminRole(u)}
                      >
                        {acting === u.user_id ? (
                          <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
                        ) : u.isAdmin ? (
                          <ShieldOff className="mr-1 h-3.5 w-3.5" />
                        ) : (
                          <ShieldCheck className="mr-1 h-3.5 w-3.5" />
                        )}
                        {u.isAdmin ? "Remove admin" : "Make admin"}
                      </Button>
                      {u.email !== "admin" && (
                        <Button
                          size="sm"
                          variant={u.banned ? "outline" : "destructive"}
                          className="rounded-full"
                          disabled={acting === u.user_id}
                          onClick={() => toggleBan(u)}
                        >
                          {acting === u.user_id ? (
                            <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
                          ) : u.banned ? (
                            <UserCheck className="mr-1 h-3.5 w-3.5" />
                          ) : (
                            <Ban className="mr-1 h-3.5 w-3.5" />
                          )}
                          {u.banned ? "Unban" : "Ban"}
                        </Button>
                      )}
                    </div>
                  </motion.div>
                ))
              )}
            </div>
          </Card>

          {/* Inventions moderation */}
          <Card className="glass-strong p-5">
            <div className="mb-3 flex items-center gap-2">
              <Lightbulb className="h-4 w-4 text-accent" />
              <h3 className="font-bold">Inventions</h3>
              <Badge variant="outline" className="ml-auto rounded-full">
                {overview?.inventions.length ?? 0}
              </Badge>
            </div>
            <div className="max-h-[380px] space-y-2 overflow-y-auto pr-1">
              {loading ? (
                <p className="text-sm text-muted-foreground">Loading…</p>
              ) : !overview || overview.inventions.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nothing here yet.</p>
              ) : (
                overview.inventions.map((it) => (
                  <div key={it.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/60 p-3">
                    <div className="min-w-0">
                      <p className="line-clamp-1 text-sm">{it.title}</p>
                      <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        {it.category.replace(/_/g, " ")}
                        {it.has_video && <span className="inline-flex items-center gap-1 text-accent"><Video className="h-3 w-3" />video</span>}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {it.has_video && (
                        <Button size="sm" variant="ghost" className="h-7 rounded-full px-2 text-xs text-muted-foreground hover:text-destructive" disabled={acting === it.id}
                          onClick={() => moderate("invention", it.id, "clear_video")}>
                          <Video className="mr-1 h-3 w-3" />Remove video
                        </Button>
                      )}
                      <Button size="sm" variant="ghost" className="h-7 rounded-full px-2 text-xs text-muted-foreground hover:text-destructive" disabled={acting === it.id}
                        onClick={() => moderate("invention", it.id, "delete")}>
                        {acting === it.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Trash2 className="h-3 w-3" />}
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </Card>

          {/* Network posts moderation */}
          <Card className="glass-strong p-5">
            <div className="mb-3 flex items-center gap-2">
              <Activity className="h-4 w-4 text-accent" />
              <h3 className="font-bold">Network posts</h3>
              <Badge variant="outline" className="ml-auto rounded-full">
                {overview?.posts.length ?? 0}
              </Badge>
            </div>
            <div className="max-h-[380px] space-y-2 overflow-y-auto pr-1">
              {loading ? (
                <p className="text-sm text-muted-foreground">Loading…</p>
              ) : !overview || overview.posts.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nothing here yet.</p>
              ) : (
                overview.posts.map((p) => (
                  <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/60 p-3">
                    <div className="min-w-0">
                      <p className="line-clamp-2 text-sm">{p.body}</p>
                      <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        {p.author_name || "Member"}
                        <span>· {p.like_count} likes</span>
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {p.image_url && (
                        <Button size="sm" variant="ghost" className="h-7 rounded-full px-2 text-xs text-muted-foreground hover:text-destructive" disabled={acting === p.id}
                          onClick={() => moderate("post", p.id, "clear_video")}>
                          <Trash2 className="mr-1 h-3 w-3" />Remove photo
                        </Button>
                      )}
                      <Button size="sm" variant="ghost" className="h-7 rounded-full px-2 text-xs text-muted-foreground hover:text-destructive" disabled={acting === p.id}
                        onClick={() => moderate("post", p.id, "delete")}>
                        {acting === p.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Trash2 className="h-3 w-3" />}
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </Card>

          {/* Live preview control */}
          <Card className="glass-strong p-5 md:p-6">
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div className="flex items-center gap-3">
                <Images className="text-accent h-5 w-5" />
                <h2 className="text-xl font-bold">Live preview images</h2>
                <Badge variant="outline" className="rounded-full">{slides.length}</Badge>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={slideFileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => void addSlideImage(e.target.files?.[0] ?? null)}
                />
                <Button size="sm" variant="outline" className="rounded-full border-accent/40 hover:border-accent hover:text-accent" onClick={() => slideFileRef.current?.click()}>
                  <Plus className="mr-1.5 h-3.5 w-3.5" /> Add image
                </Button>
                <Button size="sm" variant="ghost" className="rounded-full text-muted-foreground" disabled={slideBusy} onClick={resetSlides}>
                  <RotateCcw className="mr-1.5 h-3.5 w-3.5" /> Default preview
                </Button>
              </div>
            </div>
            <p className="mt-2 text-sm text-muted-foreground">
              These images cycle inside the home-page animation with their sentences written inside them.
              Up to 6 slides; leave empty and the built-in site screenshots run instead.
            </p>

            <div className="mt-5 space-y-4">
              {!slidesLoaded ? (
                <Skeleton className="h-24 rounded-2xl" />
              ) : slides.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-border/60 p-8 text-center text-sm text-muted-foreground">
                  Using the built-in live preview. Add an image to take control of the animation.
                </div>
              ) : (
                slides.map((s, i) => (
                  <div key={`slide-${i}`} className="grid gap-4 rounded-2xl border border-border/60 p-4 sm:grid-cols-[140px_1fr]">
                    <div className="relative aspect-video overflow-hidden rounded-xl border border-accent/25 bg-secondary/40">
                      <img src={s.image} alt={`Slide ${i + 1}`} className="h-full w-full object-cover" />
                      <button
                        type="button"
                        aria-label="Remove slide"
                        onClick={() => removeSlide(i)}
                        className="absolute right-1.5 top-1.5 rounded-full bg-black/60 p-1 text-white backdrop-blur-sm transition-smooth hover:bg-destructive"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="sm:col-span-2">
                        <Label htmlFor={`slide-title-${i}`}>Sentence (title)</Label>
                        <Input id={`slide-title-${i}`} value={s.title} onChange={(e) => updateSlide(i, { title: e.target.value })} placeholder="e.g. Showcase Your Ideas" />
                      </div>
                      <div className="sm:col-span-2">
                        <Label htmlFor={`slide-desc-${i}`}>Subtitle</Label>
                        <Input id={`slide-desc-${i}`} value={s.desc} onChange={(e) => updateSlide(i, { desc: e.target.value })} placeholder="Short line under the title" />
                      </div>
                      <div>
                        <Label htmlFor={`slide-tag-${i}`}>Tag</Label>
                        <Input id={`slide-tag-${i}`} value={s.tag} onChange={(e) => updateSlide(i, { tag: e.target.value })} placeholder="Showcase" />
                      </div>
                      <div>
                        <Label htmlFor={`slide-to-${i}`}>Opens</Label>
                        <Input id={`slide-to-${i}`} value={s.to} onChange={(e) => updateSlide(i, { to: e.target.value })} placeholder="/post" />
                      </div>
                    </div>
                  </div>
                ))
              )}
              {slides.length > 0 && (
                <Button onClick={saveAllSlides} disabled={slideBusy} className="btn-shine glow-shadow w-full rounded-full bg-gradient-primary">
                  {slideBusy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                  Save live preview
                </Button>
              )}
            </div>
          </Card>

          {/* Admin password */}
          <Card className="glass-strong p-5 md:p-6">
            <div className="flex items-center gap-2">
              <KeyRound className="h-5 w-5 text-accent" />
              <h2 className="text-xl font-bold">Change admin password</h2>
            </div>
            <p className="mt-2 text-sm text-muted-foreground">
              Changes the sign-in password for the admin account. Other signed-in admin devices are signed out.
            </p>
            <div className="mt-5 grid gap-4 md:grid-cols-3">
              <div>
                <Label htmlFor="admin-pw-current">Current password</Label>
                <Input id="admin-pw-current" type="password" autoComplete="current-password" value={pwCurrent} onChange={(e) => setPwCurrent(e.target.value)} />
              </div>
              <div>
                <Label htmlFor="admin-pw-new">New password</Label>
                <Input id="admin-pw-new" type="password" autoComplete="new-password" placeholder="8+ characters, letters and numbers" value={pwNew} onChange={(e) => setPwNew(e.target.value)} />
              </div>
              <div>
                <Label htmlFor="admin-pw-confirm">Repeat new password</Label>
                <Input id="admin-pw-confirm" type="password" autoComplete="new-password" value={pwConfirm} onChange={(e) => setPwConfirm(e.target.value)} />
              </div>
            </div>
            <Button
              onClick={doChangePassword}
              disabled={pwBusy || !pwCurrent || !pwNew || !pwConfirm}
              className="mt-4 rounded-full border-accent/40 bg-accent/10 text-accent transition-smooth hover:bg-accent/20"
              variant="outline"
            >
              {pwBusy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <KeyRound className="mr-2 h-4 w-4" />}
              Change password
            </Button>
          </Card>
        </div>
      </main>
      <Footer />
    </div>
  );
}
