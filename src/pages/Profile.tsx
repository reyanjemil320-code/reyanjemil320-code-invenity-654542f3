import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { FileVideo, Globe, Image as ImageIcon, KeyRound, Lightbulb, Loader2, MapPin, Pencil, Save, Sparkles, Trash2, Trophy, X } from "lucide-react";
import { Footer } from "@/components/Footer";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  changePassword, fetchAiUsage, fetchAuth, fetchInvention, fetchInventions, fetchProfile, updateInvention,
  type AiUsage, type Invention, type ProfileData,
} from "@/lib/api";
import { compressImage } from "@/lib/media";
import { useAuth } from "@/hooks/useAuth";
import { toast } from "sonner";

const CATEGORIES = [
  { value: "clean_energy", label: "Clean Energy" },
  { value: "biotech", label: "BioTech" },
  { value: "infrastructure", label: "Infrastructure" },
  { value: "consumer_goods", label: "Consumer Goods" },
  { value: "agriculture", label: "Agriculture" },
  { value: "health_tech", label: "Health Tech" },
  { value: "ai_software", label: "AI / Software" },
  { value: "transportation", label: "Transportation" },
  { value: "other", label: "Other" },
];

const STATUSES = [
  { value: "concept", label: "Concept" },
  { value: "prototype_ready", label: "Prototype Ready" },
  { value: "patent_pending", label: "Patent Pending" },
  { value: "available", label: "Available for License" },
  { value: "licensed", label: "Licensed" },
];

interface EditForm {
  title: string;
  description: string;
  category: string;
  status: string;
  location: string;
  patent_status: string;
  technical_details: string;
  use_case: string;
  industrial_application: string;
  current_milestone: string;
  video_url: string;
  cover_image_url: string | null; // null = keep current, "" = cleared
  gallery_urls: string[] | null; // null = keep current
}

const emptyForm: EditForm = {
  title: "", description: "", category: "other", status: "concept", location: "",
  patent_status: "", technical_details: "", use_case: "", industrial_application: "",
  current_milestone: "", video_url: "", cover_image_url: null, gallery_urls: null,
};

/** Edit dialog for one of your inventions — text, cover image, gallery and video. */
function InventionEditDialog({
  inventionId,
  open,
  onOpenChange,
  onSaved,
}: {
  inventionId: string;
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onSaved: () => void;
}) {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<EditForm>(emptyForm);
  const [currentCover, setCurrentCover] = useState<string | null>(null);
  const [currentGallery, setCurrentGallery] = useState<string[]>([]);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [galleryFiles, setGalleryFiles] = useState<File[]>([]);

  const set = (patch: Partial<EditForm>) => setForm((prev) => ({ ...prev, ...patch }));

  useEffect(() => {
    if (!open || !inventionId) return;
    let cancelled = false;
    setLoading(true);
    fetchInvention(inventionId)
      .then((d) => {
        if (cancelled) return;
        const inv = d.invention;
        setForm({
          title: inv.title,
          description: inv.description,
          category: inv.category,
          status: inv.status,
          location: inv.location ?? "",
          patent_status: inv.patent_status ?? "",
          technical_details: inv.technical_details ?? "",
          use_case: inv.use_case ?? "",
          industrial_application: inv.industrial_application ?? "",
          current_milestone: inv.current_milestone ?? "",
          video_url: inv.video_url ?? "",
          cover_image_url: null,
          gallery_urls: null,
        });
        setCurrentCover(inv.cover_image_url);
        setCurrentGallery(inv.gallery_urls ?? []);
      })
      .catch(() => {
        if (!cancelled) toast.error("Could not load the invention for editing.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, inventionId]);

  const save = async () => {
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        id: inventionId,
        title: form.title,
        description: form.description,
        category: form.category,
        status: form.status,
        location: form.location,
        patent_status: form.patent_status,
        technical_details: form.technical_details,
        use_case: form.use_case,
        industrial_application: form.industrial_application,
        current_milestone: form.current_milestone,
        video_url: form.video_url,
      };

      if (coverFile) {
        const compressed = await compressImage(coverFile, { maxDimension: 1200, maxBytes: 150_000 });
        payload.cover_image_url = compressed.dataUrl;
      } else if (form.cover_image_url === "") {
        payload.cover_image_url = ""; // explicit clear
      }

      if (galleryFiles.length > 0) {
        const compressedList: string[] = [];
        for (const f of galleryFiles.slice(0, 6)) {
          const c = await compressImage(f, { maxDimension: 1100, maxBytes: 130_000 });
          compressedList.push(c.dataUrl);
        }
        payload.gallery_urls = compressedList;
      } else if (form.gallery_urls !== null) {
        payload.gallery_urls = [];
      }

      await updateInvention(payload as never);
      toast.success("Invention updated.");
      onOpenChange(false);
      onSaved();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save your changes.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="glass-strong max-h-[85vh] max-w-2xl overflow-y-auto rounded-3xl border-accent/25">
        <DialogHeader>
          <DialogTitle>Edit invention</DialogTitle>
          <DialogDescription>Update the story, the images and the video — changes go live immediately.</DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="flex items-center justify-center gap-3 py-12 text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin text-accent" /> Loading…
          </div>
        ) : (
          <div className="space-y-4">
            <div>
              <Label htmlFor="inv-title">Title</Label>
              <Input id="inv-title" value={form.title} onChange={(e) => set({ title: e.target.value })} />
            </div>
            <div>
              <Label htmlFor="inv-desc">Description</Label>
              <Textarea id="inv-desc" value={form.description} onChange={(e) => set({ description: e.target.value })} className="min-h-24" />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label>Category</Label>
                <Select value={form.category} onValueChange={(v) => set({ category: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {CATEGORIES.map((c) => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Status</Label>
                <Select value={form.status} onValueChange={(v) => set({ status: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {STATUSES.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="inv-location">Location</Label>
                <Input id="inv-location" value={form.location} onChange={(e) => set({ location: e.target.value })} placeholder="City, Country" />
              </div>
              <div>
                <Label htmlFor="inv-patent">Patent status</Label>
                <Input id="inv-patent" value={form.patent_status} onChange={(e) => set({ patent_status: e.target.value })} placeholder="e.g. US provisional filed" />
              </div>
            </div>

            <div>
              <Label htmlFor="inv-tech">Technical explanation (private — shown only with your permission)</Label>
              <Textarea id="inv-tech" value={form.technical_details} onChange={(e) => set({ technical_details: e.target.value })} className="min-h-24" placeholder="How it works: the mechanics, electronics, chemistry…" />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="inv-use">Primary use case</Label>
                <Textarea id="inv-use" value={form.use_case} onChange={(e) => set({ use_case: e.target.value })} className="min-h-16" />
              </div>
              <div>
                <Label htmlFor="inv-ind">Industrial application</Label>
                <Textarea id="inv-ind" value={form.industrial_application} onChange={(e) => set({ industrial_application: e.target.value })} className="min-h-16" />
              </div>
            </div>
            <div>
              <Label htmlFor="inv-milestone">Current milestone</Label>
              <Input id="inv-milestone" value={form.current_milestone} onChange={(e) => set({ current_milestone: e.target.value })} placeholder="e.g. Working prototype v0.3" />
            </div>

            <div className="rounded-2xl border border-border/60 p-4">
              <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold"><ImageIcon className="h-4 w-4 text-accent" /> Cover image</h3>
              {currentCover && form.cover_image_url !== "" && (
                <div className="relative mb-3 w-fit">
                  <img src={coverFile ? URL.createObjectURL(coverFile) : currentCover} alt="Cover" className="h-24 w-40 rounded-xl object-cover" />
                  <button
                    type="button"
                    aria-label="Remove cover image"
                    className="absolute -right-2 -top-2 rounded-full bg-destructive p-1 text-white"
                    onClick={() => { setCoverFile(null); set({ cover_image_url: "" }); setCurrentCover(null); }}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              )}
              <Input
                type="file" accept="image/*"
                onChange={(e) => {
                  const f = e.target.files?.[0] ?? null;
                  setCoverFile(f);
                  if (f) set({ cover_image_url: null });
                }}
              />
            </div>

            <div className="rounded-2xl border border-border/60 p-4">
              <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold"><ImageIcon className="h-4 w-4 text-accent" /> Gallery (up to 6)</h3>
              {form.gallery_urls === null && currentGallery.length > 0 && (
                <div className="mb-3 flex flex-wrap gap-2">
                  {currentGallery.map((g, i) => (
                    <div key={i} className="relative">
                      <img src={g} alt={`Gallery ${i + 1}`} className="h-16 w-24 rounded-lg object-cover" />
                    </div>
                  ))}
                </div>
              )}
              {form.gallery_urls !== null && (
                <p className="mb-2 text-xs text-muted-foreground">Current gallery will be replaced by the files below.</p>
              )}
              <Input
                type="file" accept="image/*" multiple
                onChange={(e) => {
                  const files = Array.from(e.target.files ?? []);
                  setGalleryFiles(files.slice(0, 6));
                  if (files.length > 0) set({ gallery_urls: [] });
                  else set({ gallery_urls: null });
                }}
              />
              {galleryFiles.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {galleryFiles.map((f, i) => (
                    <img key={i} src={URL.createObjectURL(f)} alt={`New ${i + 1}`} className="h-16 w-24 rounded-lg object-cover" />
                  ))}
                </div>
              )}
              {form.gallery_urls !== null && galleryFiles.length === 0 && (
                <button type="button" className="mt-2 text-xs text-accent underline" onClick={() => set({ gallery_urls: null })}>
                  Keep the current gallery instead
                </button>
              )}
            </div>

            <div>
              <Label htmlFor="inv-video" className="flex items-center gap-2"><FileVideo className="h-4 w-4 text-accent" /> Demo video link (https://…)</Label>
              <Input id="inv-video" value={form.video_url} onChange={(e) => set({ video_url: e.target.value })} placeholder="https://…mp4 or a video page" />
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <Button variant="outline" className="rounded-full" onClick={() => onOpenChange(false)}>Cancel</Button>
              <Button onClick={save} disabled={saving} className="btn-shine rounded-full bg-gradient-primary">
                {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                Save changes
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

const fmtTokens = (n: number) => n.toLocaleString("en-US");

export default function Profile() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [profile, setProfile] = useState<Partial<ProfileData>>({});
  const [inventions, setInventions] = useState<Invention[]>([]);
  const [voteCount, setVoteCount] = useState(0);
  const [editingId, setEditingId] = useState<string | null>(null);
  // AI usage this month (the profile's "AI usage" card; hidden if the
  // endpoint is unreachable — never blocks the rest of the page).
  const [usage, setUsage] = useState<AiUsage | null>(null);

  // password change
  const [pwCurrent, setPwCurrent] = useState("");
  const [pwNew, setPwNew] = useState("");
  const [pwConfirm, setPwConfirm] = useState("");
  const [pwBusy, setPwBusy] = useState(false);

  const reloadInventions = async () => {
    if (!user) return;
    try {
      setInventions(await fetchInventions({ author: user.id }));
    } catch {
      /* keep the old list */
    }
  };

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      try {
        const [me, myInventions] = await Promise.all([
          fetchProfile(),
          fetchInventions({ author: user.id }),
        ]);
        if (cancelled) return;
        setProfile(
          me.profile ?? {
            display_name: user.displayName || user.email?.split("@")[0] || "",
            username: user.email?.split("@")[0] || "",
          },
        );
        setInventions(myInventions);
        setVoteCount(me.counts?.votesCast ?? 0);
        fetchAiUsage()
          .then((u) => { if (!cancelled) setUsage(u); })
          .catch(() => { /* the card simply stays hidden */ });
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Could not load your profile.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [user]);

  const saveProfile = async () => {
    if (!user) {
      navigate("/auth");
      return;
    }

    setSaving(true);
    try {
      // Avatar: compress to a small data URL, stored with the profile row
      let avatarUrl: string | null = null;
      if (avatarFile) {
        const compressed = await compressImage(avatarFile, { maxDimension: 400, maxBytes: 60_000 });
        avatarUrl = compressed.dataUrl;
      }

      await fetchAuth("/api/profiles-update", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          display_name: profile.display_name ?? "",
          bio: profile.bio ?? "",
          location: profile.location ?? "",
          website: profile.website ?? "",
          twitter: profile.twitter ?? "",
          whatsapp: profile.whatsapp ?? "",
          avatar_url: avatarUrl,
        }),
      });

      if (avatarUrl) setProfile((prev) => ({ ...prev, avatar_url: avatarUrl }));
      setAvatarFile(null);
      toast.success("Profile updated.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save your profile.");
    } finally {
      setSaving(false);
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
      toast.success("Password changed. Other devices were signed out.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not change the password.");
    } finally {
      setPwBusy(false);
    }
  };

  const deleteInvention = async (id: string) => {
    try {
      await fetchAuth(`/api/inventions-delete?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      toast.success("Invention deleted.");
      setInventions((prev) => prev.filter((i) => i.id !== id));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete the invention.");
    }
  };

  if (!user) {
    return (
      <div className="flex min-h-screen flex-col bg-background">
        {/* The NetworkLayout already renders the site navbar — a second one
            here made two stacked bars on the profile page. */}
        <main className="flex flex-1 items-center justify-center p-6">
          <Card className="glass-strong max-w-md p-10 text-center">
            <h1 className="text-2xl font-bold">Sign in to edit your profile</h1>
            <p className="mt-3 text-muted-foreground">Your inventor profile lives here.</p>
            <Button asChild className="mt-6 rounded-full bg-gradient-primary">
              <Link to="/auth">Go to sign in</Link>
            </Button>
          </Card>
        </main>
        <Footer />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-background">
      {/* The NetworkLayout already renders the site navbar — a second one
          here made two stacked bars on the profile page. */}
      <main className="relative flex-1 px-4 py-8 md:px-6 md:py-12">
        <div className="bg-gradient-mesh pointer-events-none absolute inset-0 opacity-40" />
        <div className="relative mx-auto max-w-6xl space-y-6">
          <section className="animate-rise relative overflow-hidden rounded-[2rem] border border-accent/20 bg-gradient-hero p-6 md:p-10">
            <div className="starfield pointer-events-none absolute inset-0 opacity-40" />
            <div className="pointer-events-none absolute -top-20 -left-20 h-64 w-64 rounded-full bg-accent/15 blur-3xl animate-blob" />
            <div className="relative flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
              <div className="flex items-center gap-4">
                <Avatar className="h-24 w-24 border-2 border-accent/50 ring-4 ring-accent/10">
                  <AvatarImage src={profile.avatar_url || undefined} />
                  <AvatarFallback className="text-primary bg-primary/10 text-2xl font-bold">
                    {(profile.display_name || profile.username || user.email || "S").slice(0, 1).toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                <div>
                  <h1 className="gradient-text text-4xl font-bold">{profile.display_name || "Your profile"}</h1>
                  {profile.username && <p className="gold-text mt-1 text-sm">@{profile.username}</p>}
                  <p className="mt-2 text-muted-foreground">{profile.bio || "Tell the network what you build and why it matters."}</p>
                  <div className="mt-3 flex flex-wrap gap-4 text-sm text-muted-foreground">
                    {profile.location && <span className="inline-flex items-center gap-1"><MapPin className="h-4 w-4" />{profile.location}</span>}
                    {profile.website && <span className="inline-flex items-center gap-1"><Globe className="h-4 w-4" />{profile.website}</span>}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 text-center">
                <Card className="card-lift p-4"><p className="text-shine text-2xl font-bold">{inventions.length}</p><p className="text-xs text-muted-foreground">Ideas</p></Card>
                <Card className="card-lift p-4"><p className="text-shine text-2xl font-bold">{voteCount}</p><p className="text-xs text-muted-foreground">Arena votes</p></Card>
                <Card className="card-lift p-4"><Trophy className="mx-auto h-6 w-6 text-accent" /><p className="mt-1 text-xs text-muted-foreground">Inventor</p></Card>
              </div>
            </div>
          </section>

          <div className="grid gap-6 lg:grid-cols-[0.9fr_1.1fr]">
            <Card className="glass-strong card-lift p-6">
              <h2 className="text-xl font-bold">Edit profile</h2>
              <div className="mt-6 space-y-4">
                <div>
                  <Label htmlFor="display-name">Display name</Label>
                  <Input id="display-name" value={profile.display_name ?? ""} onChange={(e) => setProfile((prev) => ({ ...prev, display_name: e.target.value }))} />
                </div>
                <div>
                  <Label htmlFor="bio">Bio</Label>
                  <Textarea id="bio" value={profile.bio ?? ""} onChange={(e) => setProfile((prev) => ({ ...prev, bio: e.target.value }))} className="min-h-28" />
                </div>
                <div>
                  <Label htmlFor="location">Location</Label>
                  <Input id="location" value={profile.location ?? ""} onChange={(e) => setProfile((prev) => ({ ...prev, location: e.target.value }))} />
                </div>
                <div>
                  <Label htmlFor="website">Website</Label>
                  <Input id="website" value={profile.website ?? ""} onChange={(e) => setProfile((prev) => ({ ...prev, website: e.target.value }))} />
                </div>
                <div>
                  <Label htmlFor="twitter">X / Twitter</Label>
                  <Input id="twitter" value={profile.twitter ?? ""} onChange={(e) => setProfile((prev) => ({ ...prev, twitter: e.target.value }))} />
                </div>
                <div>
                  <Label htmlFor="whatsapp">WhatsApp</Label>
                  <Input id="whatsapp" value={profile.whatsapp ?? ""} onChange={(e) => setProfile((prev) => ({ ...prev, whatsapp: e.target.value }))} />
                </div>
                <div>
                  <Label htmlFor="avatar">Avatar</Label>
                  <Input id="avatar" type="file" accept="image/*" onChange={(e) => setAvatarFile(e.target.files?.[0] || null)} />
                </div>
                <Button onClick={saveProfile} disabled={saving || loading} className="btn-shine glow-shadow w-full rounded-full bg-gradient-primary">
                  {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                  Save profile
                </Button>
              </div>
            </Card>

            <Card className="glass-strong card-lift p-6">
              <div className="flex items-center gap-2">
                <KeyRound className="h-5 w-5 text-accent" />
                <h2 className="text-xl font-bold">Change password</h2>
              </div>
              <p className="mt-2 text-sm text-muted-foreground">
                Set a new sign-in password. Your other devices are signed out when it changes.
              </p>
              <div className="mt-5 space-y-4">
                <div>
                  <Label htmlFor="pw-current">Current password</Label>
                  <Input
                    id="pw-current"
                    type="password"
                    autoComplete="current-password"
                    value={pwCurrent}
                    onChange={(e) => setPwCurrent(e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="pw-new">New password</Label>
                  <Input
                    id="pw-new"
                    type="password"
                    autoComplete="new-password"
                    placeholder="At least 8 characters with letters and numbers"
                    value={pwNew}
                    onChange={(e) => setPwNew(e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="pw-confirm">Repeat the new password</Label>
                  <Input
                    id="pw-confirm"
                    type="password"
                    autoComplete="new-password"
                    value={pwConfirm}
                    onChange={(e) => setPwConfirm(e.target.value)}
                  />
                </div>
                <Button
                  onClick={doChangePassword}
                  disabled={pwBusy || !pwCurrent || !pwNew || !pwConfirm}
                  className="w-full rounded-full border-accent/40 bg-accent/10 text-accent transition-smooth hover:bg-accent/20"
                  variant="outline"
                >
                  {pwBusy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <KeyRound className="mr-2 h-4 w-4" />}
                  Change password
                </Button>
              </div>
            </Card>

            <div className="space-y-6">
              {usage && (
                <Card className="glass-strong card-lift p-6">
                  <div className="flex items-center gap-2">
                    <Sparkles className="h-5 w-5 text-accent" />
                    <h2 className="text-xl font-bold">AI usage</h2>
                  </div>
                  <p className="mt-2 text-sm text-muted-foreground">
                    Tokens your AI Brainstorm chats and reports have used this month. The limit is
                    deliberately enormous and resets monthly.
                  </p>
                  <div className="mt-4">
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-secondary/70">
                      <div
                        className="h-full rounded-full bg-gradient-gold transition-all duration-500"
                        style={{ width: `${Math.max(2, usage.pct)}%` }}
                      />
                    </div>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-1 text-xs text-muted-foreground">
                      <span>
                        <span className="font-semibold text-foreground">{fmtTokens(usage.used)}</span>
                        {" / "}
                        {fmtTokens(usage.limit)} tokens
                      </span>
                      <span>
                        {usage.limitReached ? "Limit reached" : `${fmtTokens(usage.remaining)} left · resets monthly`}
                      </span>
                    </div>
                    {usage.limitReached && (
                      <p className="gold-text mt-3 text-xs font-bold uppercase tracking-[0.14em]">
                        Limit reached — try again later
                      </p>
                    )}
                  </div>
                </Card>
              )}
              <Card className="glass-strong card-lift p-6">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-xl font-bold">Your inventions</h2>
                  <Button asChild variant="outline" className="rounded-full border-accent/40 hover:border-accent hover:text-accent">
                    <Link to="/post">Post another idea</Link>
                  </Button>
                </div>
                <div className="mt-4 grid gap-4 md:grid-cols-2">
                  {loading ? (
                    <p className="text-sm text-muted-foreground">Loading your work…</p>
                  ) : inventions.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No inventions posted yet — share your first idea.</p>
                  ) : (
                    inventions.map((item) => (
                      <div key={item.id} className="transition-smooth rounded-[1.5rem] border border-border/60 p-4 hover:border-accent/40 hover:bg-secondary/30">
                        <div className="flex items-start justify-between gap-2">
                          <Link to={`/inventions/${item.id}`} className="min-w-0 flex-1">
                            <p className="gold-text text-xs font-medium uppercase tracking-wider">{(item.category ?? "").replace(/_/g, " ")}</p>
                            <h3 className="mt-1 font-semibold">{item.title}</h3>
                            <p className="mt-2 line-clamp-3 text-sm text-muted-foreground">{item.description}</p>
                          </Link>
                          {item.cover_image_url && (
                            <img src={item.cover_image_url} alt="" className="h-14 w-20 shrink-0 rounded-lg object-cover" />
                          )}
                        </div>
                        <div className="mt-3 flex items-center gap-2 border-t border-border/40 pt-3">
                          <Button
                            size="sm"
                            variant="outline"
                            className="rounded-full border-accent/40 text-xs hover:border-accent hover:text-accent"
                            onClick={() => setEditingId(item.id)}
                          >
                            <Pencil className="mr-1.5 h-3 w-3" /> Edit
                          </Button>
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <Button size="sm" variant="outline" className="rounded-full border-destructive/40 text-xs text-destructive hover:bg-destructive/10">
                                <Trash2 className="mr-1.5 h-3 w-3" /> Delete
                              </Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent className="glass-strong">
                              <AlertDialogHeader>
                                <AlertDialogTitle>Delete "{item.title}"?</AlertDialogTitle>
                                <AlertDialogDescription>This cannot be undone.</AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel>Cancel</AlertDialogCancel>
                                <AlertDialogAction onClick={() => deleteInvention(item.id)}>Delete</AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                          <Link to={`/inventions/${item.id}`} className="ml-auto text-xs text-muted-foreground hover:text-accent">View page</Link>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </Card>

              <Card className="glass-strong p-6">
                <div className="flex items-start gap-3">
                  <Lightbulb className="text-accent mt-1 h-5 w-5" />
                  <div>
                    <h2 className="text-lg font-bold">Profile tip</h2>
                    <p className="mt-1 text-sm text-muted-foreground">Creators with a strong bio, clear location, and at least one invention tend to get more profile visits.</p>
                  </div>
                </div>
              </Card>
            </div>
          </div>
        </div>
      </main>
      <Footer />

      {editingId && (
        <InventionEditDialog
          inventionId={editingId}
          open={!!editingId}
          onOpenChange={(v) => { if (!v) setEditingId(null); }}
          onSaved={reloadInventions}
        />
      )}
    </div>
  );
}
