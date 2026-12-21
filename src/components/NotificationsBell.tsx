import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  Bell, Eye, Heart, MessageSquare, UserPlus, ShieldQuestion, Loader2, Film,
} from "lucide-react";
import {
  Popover, PopoverContent, PopoverTrigger,
} from "@/components/ui/popover";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { fetchNotifications, markNotificationsRead, type NotificationItem } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";

const LABELS: Record<string, string> = {
  follow: "started following you",
  message: "sent you a message",
  post_like: "liked your post",
  spark_like: "liked your clip",
  spark_comment: "commented on your clip",
  view: "viewed your invention",
  tech_request: "asked for the technical explanation",
};

function href(n: NotificationItem): string {
  switch (n.type) {
    case "follow":
      return `/inventor/${n.actor.id}`;
    case "message":
      return "/network/inbox";
    case "tech_request":
      return n.ref_id ? `/inventions/${n.ref_id}` : "/network/inbox";
    case "view":
      return n.ref_id ? `/inventions/${n.ref_id}` : "/browse";
    case "post_like":
      return "/network/feed";
    case "spark_like":
      return "/network/spark";
    case "spark_comment":
      return n.ref_id ? `/network/spark?i=${n.ref_id}` : "/network/spark";
    default:
      return "/network";
  }
}

function icon(n: NotificationItem) {
  switch (n.type) {
    case "follow":
      return <UserPlus className="h-3.5 w-3.5 text-accent" />;
    case "message":
      return <MessageSquare className="h-3.5 w-3.5 text-accent" />;
    case "post_like":
    case "spark_like":
      return <Heart className="h-3.5 w-3.5 text-destructive" />;
    case "spark_comment":
      return <Film className="h-3.5 w-3.5 text-accent" />;
    case "view":
      return <Eye className="h-3.5 w-3.5 text-accent" />;
    case "tech_request":
      return <ShieldQuestion className="h-3.5 w-3.5 text-warning" />;
    default:
      return <Bell className="h-3.5 w-3.5 text-accent" />;
  }
}

/**
 * The bell — one feed for everything that happens to you on Invenity:
 * follows, inbox messages, likes and views. Polls quietly, shows the
 * unread count, and marks everything read when you open it.
 */
export function NotificationsBell() {
  const { user } = useAuth();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const pollRef = useRef<number | null>(null);

  const load = useCallback(async (): Promise<number | null> => {
    try {
      const res = await fetchNotifications();
      setItems(res.items);
      setUnread(res.unread);
      setLoadError(false);
      return res.unread;
    } catch {
      setLoadError(true);
      return null;
    }
  }, []);

  useEffect(() => {
    if (!user) {
      setItems([]);
      setUnread(0);
      setLoadError(false);
      return;
    }
    void load();
    pollRef.current = window.setInterval(() => void load(), 20000);
    return () => {
      if (pollRef.current) window.clearInterval(pollRef.current);
    };
  }, [user, load]);

  const onOpenChange = async (next: boolean) => {
    setOpen(next);
    if (next && user) {
      setLoading(true);
      const unreadCount = await load();
      setLoading(false);
      if (unreadCount !== null && unreadCount > 0) {
        try {
          await markNotificationsRead();
          setUnread(0);
          setItems((current) => current.map((item) => ({ ...item, read: true })));
        } catch {
          // Keep the unread indicator if marking notifications read fails.
        }
      }
    }
  };

  if (!user) return null;

  return (
    <Popover open={open} onOpenChange={(v) => void onOpenChange(v)}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative h-9 w-9 rounded-full"
          aria-label={`Notifications${unread > 0 ? ` (${unread} unread)` : ""}`}
          data-cursor="Notifications"
        >
          <Bell className={`h-[18px] w-[18px] ${unread > 0 ? "text-accent" : ""}`} />
          {unread > 0 && (
            <span className="absolute -right-0.5 -top-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[10px] font-bold text-accent-foreground">
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="glass-strong w-80 rounded-2xl p-0 z-[60]">
        <div className="flex items-center justify-between border-b border-border/60 px-4 py-3">
          <p className="text-sm font-bold">Notifications</p>
          {loading && <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" />}
        </div>
        <div className="max-h-[55vh] overflow-y-auto">
          {items.length === 0 ? (
            <p role={loadError ? "alert" : undefined} className={`px-4 py-8 text-center text-sm ${loadError ? "text-destructive" : "text-muted-foreground"}`}>
              {loadError
                ? "Notifications are temporarily unavailable. Please try again later."
                : "Nothing yet. When people follow you, message you, like or view your work — it all lands here."}
            </p>
          ) : (
            items.map((n) => (
              <Link
                key={n.id}
                to={href(n)}
                onClick={() => setOpen(false)}
                className={`flex items-start gap-3 border-b border-border/40 px-4 py-3 transition-smooth last:border-0 hover:bg-accent/10 ${n.read ? "opacity-70" : ""}`}
              >
                <Avatar className="h-8 w-8 border border-accent/30">
                  {n.actor.avatar && <AvatarImage src={n.actor.avatar} alt={n.actor.name} />}
                  <AvatarFallback className="bg-primary/10 text-[10px] font-bold text-primary">
                    {n.actor.name.slice(0, 1).toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 text-sm">
                    {icon(n)}
                    <span className="truncate font-semibold">{n.actor.name}</span>
                    <span className="truncate text-muted-foreground">{LABELS[n.type] ?? n.type}</span>
                  </span>
                  {n.body && (n.type === "message" || n.type === "spark_comment") && (
                    <span className="mt-0.5 block truncate text-xs text-muted-foreground">{n.body}</span>
                  )}
                  <span className="mt-0.5 block text-[10px] text-muted-foreground">
                    {new Date(n.created_at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}
                  </span>
                </span>
                {!n.read && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-accent" />}
              </Link>
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
