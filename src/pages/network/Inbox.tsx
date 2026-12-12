import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowLeft, ArrowUpRight, BadgeCheck, Check, Hourglass, Loader2,
  MessageSquare, Send, ShieldCheck, X, XCircle,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/hooks/useAuth";
import {
  decideTechRequest, fetchChatMessages, fetchChatThreads, fetchTechRequests,
  sendChatMessage, type ChatMessage, type ChatThread, type TechRequestIncoming, type TechRequestOutgoing,
} from "@/lib/api";
import { toast } from "sonner";

/**
 * Inbox — two halves of The Network's private side:
 *  1. Access requests to technical explanations (incoming to review, outgoing to track)
 *  2. Private two-person chats (inventor <-> the member who asked about the invention)
 */

function statusBadge(status: string) {
  if (status === "approved") return <Badge className="border border-success/40 bg-success/15 text-success"><BadgeCheck className="mr-1 h-3 w-3" />Approved</Badge>;
  if (status === "denied") return <Badge variant="outline" className="border-destructive/40 bg-destructive/10 text-destructive"><XCircle className="mr-1 h-3 w-3" />Declined</Badge>;
  return <Badge variant="outline" className="border-warning/40 bg-warning/10 text-warning"><Hourglass className="mr-1 h-3 w-3" />Pending</Badge>;
}

function IncomingRequestCard({ req, onDecide }: { req: TechRequestIncoming; onDecide: (id: string, approve: boolean) => void }) {
  const [busy, setBusy] = useState(false);
  const name = req.requester_name || req.requester_username || "Member";

  return (
    <Card className="glass-strong card-lift p-4">
      <div className="flex items-start gap-3">
        <Avatar className="h-10 w-10 border border-accent/40">
          {req.requester_avatar && <AvatarImage src={req.requester_avatar} alt={name} />}
          <AvatarFallback className="bg-primary/10 text-sm font-bold text-primary">{name.slice(0, 1).toUpperCase()}</AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{name}</p>
          <p className="truncate text-xs text-muted-foreground">
            wants to see how <Link to={`/inventions/${req.invention_id}`} className="text-accent hover:underline">{req.invention_title}</Link> works
          </p>
        </div>
        {statusBadge(req.status)}
      </div>
      {req.status === "pending" && (
        <div className="mt-3 flex gap-2 border-t border-border/40 pt-3">
          <Button
            size="sm"
            className="rounded-full bg-gradient-primary"
            disabled={busy}
            onClick={async () => { setBusy(true); await onDecide(req.id, true); setBusy(false); }}
          >
            <Check className="mr-1.5 h-3.5 w-3.5" /> Approve
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="rounded-full border-destructive/40 text-destructive hover:bg-destructive/10"
            disabled={busy}
            onClick={async () => { setBusy(true); await onDecide(req.id, false); setBusy(false); }}
          >
            <X className="mr-1.5 h-3.5 w-3.5" /> Decline
          </Button>
        </div>
      )}
    </Card>
  );
}

function OutgoingRequestCard({ req }: { req: TechRequestOutgoing }) {
  return (
    <Card className="glass-strong card-lift flex items-center gap-3 p-4">
      <div className="min-w-0 flex-1">
        <Link to={`/inventions/${req.invention_id}`} className="block truncate text-sm font-semibold hover:text-accent">
          {req.invention_title}
        </Link>
        <p className="truncate text-xs text-muted-foreground">by {req.inventor_name || "the inventor"}</p>
      </div>
      {statusBadge(req.status)}
    </Card>
  );
}

function ChatPanel({ thread, onBack }: { thread: ChatThread; onBack: () => void }) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const list = await fetchChatMessages(thread.id);
      setMessages(list);
    } catch {
      /* keep current messages on transient errors */
    } finally {
      setLoading(false);
    }
  }, [thread.id]);

  useEffect(() => {
    setLoading(true);
    void load();
    const timer = window.setInterval(() => void load(), 5000);
    return () => window.clearInterval(timer);
  }, [load]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  const submit = async () => {
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    try {
      await sendChatMessage(thread.id, text);
      setDraft("");
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not send the message.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex h-full flex-col">
      <div className="mb-3 flex items-center gap-3">
        <Button variant="ghost" size="icon" className="h-8 w-8 rounded-full" onClick={onBack} aria-label="Back to inbox">
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <Avatar className="h-9 w-9 border border-accent/40">
          {thread.other_avatar && <AvatarImage src={thread.other_avatar} alt={thread.other_name} />}
          <AvatarFallback className="bg-primary/10 text-xs font-bold text-primary">
            {thread.other_name.slice(0, 1).toUpperCase()}
          </AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{thread.other_name}</p>
          <p className="truncate text-xs text-muted-foreground">
            Private chat about{" "}
            <Link to={`/inventions/${thread.invention_id}`} className="text-accent hover:underline">
              {thread.invention_title}
            </Link>
          </p>
        </div>
        {thread.am_inventor && <Badge variant="outline" className="border-accent/40 text-accent">You are the inventor</Badge>}
      </div>

      <Card className="glass-strong flex min-h-[50vh] flex-1 flex-col overflow-hidden p-0">
        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {loading ? (
            <div className="flex items-center justify-center gap-3 py-10 text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin text-accent" /> Loading messages…
            </div>
          ) : messages.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              No messages yet. Say hello and ask about how the invention works.
            </p>
          ) : (
            messages.map((m) => (
              <div key={m.id} className={`flex ${m.mine ? "justify-end" : "justify-start"}`}>
                <div
                  className={`max-w-[80%] rounded-2xl px-4 py-2 text-sm ${
                    m.mine
                      ? "rounded-br-sm bg-gradient-primary text-primary-foreground"
                      : "rounded-bl-sm border border-border/60 bg-secondary/60"
                  }`}
                >
                  <p className="whitespace-pre-wrap break-words">{m.body}</p>
                  <p className={`mt-1 text-[10px] ${m.mine ? "text-primary-foreground/70" : "text-muted-foreground"}`}>
                    {new Date(m.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                  </p>
                </div>
              </div>
            ))
          )}
          <div ref={bottomRef} />
        </div>
        <div className="flex items-center gap-2 border-t border-border/60 p-3">
          <Input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void submit(); } }}
            placeholder="Write a message…"
            className="rounded-full border-border/60"
          />
          <Button size="icon" className="shrink-0 rounded-full bg-gradient-primary" onClick={submit} disabled={sending || draft.trim().length === 0} aria-label="Send message">
            {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          </Button>
        </div>
      </Card>
    </div>
  );
}

export default function Inbox() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const openThreadId = params.get("chat");

  const [incoming, setIncoming] = useState<TechRequestIncoming[]>([]);
  const [outgoing, setOutgoing] = useState<TechRequestOutgoing[]>([]);
  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [loading, setLoading] = useState(true);
  const [requestsTab, setRequestsTab] = useState<string>("incoming");

  const load = useCallback(async () => {
    try {
      const [reqs, chat] = await Promise.all([fetchTechRequests(), fetchChatThreads()]);
      setIncoming(reqs.incoming);
      setOutgoing(reqs.outgoing);
      setThreads(chat);
    } catch {
      /* transient */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    void load();
    const timer = window.setInterval(() => void load(), 10000);
    return () => window.clearInterval(timer);
  }, [user, load]);

  if (!user) {
    return (
      <div className="flex h-[60vh] flex-col items-center justify-center gap-4 px-4 text-center">
        <MessageSquare className="text-accent h-12 w-12" />
        <h2 className="text-xl font-bold">Sign in to see your inbox</h2>
        <Button onClick={() => navigate("/auth")} className="rounded-full bg-gradient-primary">
          Sign in
        </Button>
      </div>
    );
  }

  const decide = async (id: string, approve: boolean) => {
    try {
      await decideTechRequest(id, approve);
      toast.success(approve ? "Access approved — the technical explanation is now visible to them." : "Request declined.");
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update the request.");
    }
  };

  const openThread = openThreadId ? threads.find((t) => t.id === openThreadId) : null;
  const pendingCount = incoming.filter((r) => r.status === "pending").length;

  if (openThread) {
    return (
      <div className="mx-auto w-full max-w-2xl px-4 py-6">
        <ChatPanel thread={openThread} onBack={() => setParams({}, { replace: true })} />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-6">
      <div className="animate-rise mb-5">
        <h1 className="text-2xl font-bold">Inbox</h1>
        <p className="text-sm text-muted-foreground">
          Permission requests for your technical explanations and your private conversations.
        </p>
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-3 py-16 text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin text-accent" />
          <span className="text-sm">Loading your inbox…</span>
        </div>
      ) : (
        <Tabs defaultValue="requests" className="w-full">
          <TabsList className="grid w-full grid-cols-2 rounded-full">
            <TabsTrigger value="requests" className="rounded-full">
              Access requests
              {pendingCount > 0 && (
                <span className="ml-2 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1.5 text-[10px] font-bold text-accent-foreground">
                  {pendingCount}
                </span>
              )}
            </TabsTrigger>
            <TabsTrigger value="chats" className="rounded-full">Private chats</TabsTrigger>
          </TabsList>

          <TabsContent value="requests" className="mt-5 space-y-5">
            <Tabs value={requestsTab} onValueChange={setRequestsTab}>
              <TabsList className="grid w-full grid-cols-2 rounded-full">
                <TabsTrigger value="incoming" className="rounded-full">Incoming</TabsTrigger>
                <TabsTrigger value="outgoing" className="rounded-full">Sent by me</TabsTrigger>
              </TabsList>

              <TabsContent value="incoming" className="mt-4 space-y-3">
                {incoming.length === 0 ? (
                  <Card className="glass-strong p-8 text-center">
                    <ShieldCheck className="mx-auto mb-3 h-8 w-8 text-accent/70" />
                    <p className="text-sm text-muted-foreground">
                      No access requests yet. When someone asks to see how one of your inventions works, the request lands here.
                    </p>
                  </Card>
                ) : (
                  incoming.map((r) => <IncomingRequestCard key={r.id} req={r} onDecide={decide} />)
                )}
              </TabsContent>

              <TabsContent value="outgoing" className="mt-4 space-y-3">
                {outgoing.length === 0 ? (
                  <Card className="glass-strong p-8 text-center">
                    <Hourglass className="mx-auto mb-3 h-8 w-8 text-accent/70" />
                    <p className="text-sm text-muted-foreground">
                      You have not asked any inventor for permission yet. Open an invention and tap "Request technical explanation".
                    </p>
                  </Card>
                ) : (
                  outgoing.map((r) => <OutgoingRequestCard key={r.id} req={r} />)
                )}
              </TabsContent>
            </Tabs>
          </TabsContent>

          <TabsContent value="chats" className="mt-5 space-y-3">
            {threads.length === 0 ? (
              <Card className="glass-strong p-8 text-center">
                <Send className="mx-auto mb-3 h-8 w-8 text-accent/70" />
                <p className="text-sm font-semibold">No private conversations yet</p>
                <p className="mt-2 text-sm text-muted-foreground">
                  A private chat opens automatically when a member asks an inventor for the technical
                  explanation of an invention — just the two of them, about that invention.
                </p>
              </Card>
            ) : (
              threads.map((t) => (
                <Card key={t.id} className="glass-strong card-lift p-0 transition-smooth hover:border-accent/40">
                  <button
                    className="flex w-full items-center gap-3 p-4 text-left"
                    onClick={() => setParams({ chat: t.id }, { replace: true })}
                    data-cursor="Open the chat"
                  >
                    <Avatar className="h-11 w-11 border border-accent/40">
                      {t.other_avatar && <AvatarImage src={t.other_avatar} alt={t.other_name} />}
                      <AvatarFallback className="bg-primary/10 text-sm font-bold text-primary">
                        {t.other_name.slice(0, 1).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-sm font-semibold">{t.other_name}</p>
                        {t.am_inventor && <Badge variant="outline" className="border-accent/40 text-[10px] text-accent">inventor side</Badge>}
                      </div>
                      <p className="truncate text-xs text-muted-foreground">
                        {t.invention_title} · {t.last_body ? (t.last_body.length > 44 ? `${t.last_body.slice(0, 44)}…` : t.last_body) : "No messages yet"}
                      </p>
                    </div>
                    <ArrowUpRight className="h-4 w-4 shrink-0 text-accent" />
                  </button>
                </Card>
              ))
            )}
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
