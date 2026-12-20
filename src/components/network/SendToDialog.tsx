import { useEffect, useMemo, useState } from "react";
import { Loader2, Search, Send } from "lucide-react";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { fetchFriends, openDm, sendDmMessage, type Friend } from "@/lib/api";
import { toast } from "sonner";

/**
 * SendToDialog — the in-app replacement for WhatsApp sharing. Lists your
 * Invenity connections (everyone who follows you or whom you follow) and
 * drops the post link straight into a private chat with whoever you pick.
 */
export function SendToDialog({
  open,
  onOpenChange,
  message,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  message: string;
}) {
  const [friends, setFriends] = useState<Friend[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [query, setQuery] = useState("");
  const [sendingTo, setSendingTo] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    setLoadError(false);
    setQuery("");
    fetchFriends()
      .then((list) => {
        if (active) setFriends(list);
      })
      .catch(() => {
        if (active) {
          setFriends([]);
          setLoadError(true);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return friends;
    return friends.filter(
      (f) => f.name.toLowerCase().includes(q) || (f.username ?? "").toLowerCase().includes(q),
    );
  }, [friends, query]);

  const send = async (friend: Friend) => {
    setSendingTo(friend.id);
    try {
      const dm = await openDm(friend.id);
      await sendDmMessage(dm.thread_id, message);
      toast.success(`Sent to ${friend.name} — check their inbox.`);
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not send the message.");
    } finally {
      setSendingTo(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="glass-strong max-h-[80vh] overflow-hidden rounded-2xl sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Send className="h-4 w-4 text-accent" /> Send to an Invenity member
          </DialogTitle>
          <DialogDescription>
            Your connections on Invenity — the post lands in your private chat with them.
          </DialogDescription>
        </DialogHeader>

        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search members…"
            className="rounded-full pl-9"
          />
        </div>

        <div className="-mx-1 max-h-[46vh] space-y-1 overflow-y-auto px-1 py-1">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin text-accent" /> Loading your connections…
            </div>
          ) : loadError ? (
            <p role="alert" className="py-8 text-center text-sm text-destructive">
              Your connections couldn't be loaded. Please try again.
            </p>
          ) : filtered.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No connections yet. Follow members in The Network and they appear here — and in your inbox.
            </p>
          ) : (
            filtered.map((f) => (
              <button
                key={f.id}
                type="button"
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-smooth hover:bg-accent/10"
                onClick={() => void send(f)}
                disabled={sendingTo !== null}
              >
                <Avatar className="h-9 w-9 border border-accent/40">
                  {f.avatar && <AvatarImage src={f.avatar} alt={f.name} />}
                  <AvatarFallback className="bg-primary/10 text-xs font-bold text-primary">
                    {f.name.slice(0, 1).toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{f.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {f.username ? `@${f.username}` : "Member"}
                    {f.follows_me && f.i_follow ? " · mutual" : f.follows_me ? " · follows you" : ""}
                  </span>
                </span>
                {sendingTo === f.id ? (
                  <Loader2 className="h-4 w-4 animate-spin text-accent" />
                ) : (
                  <Send className="h-4 w-4 shrink-0 text-accent" />
                )}
              </button>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
