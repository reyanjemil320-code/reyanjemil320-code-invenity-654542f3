import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowLeft, ArrowUpRight, BadgeCheck, Check, Hourglass, Loader2,
  MessageSquare, Send, ShieldCheck, Users, X, XCircle,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/hooks/useAuth";
import { MessageBody } from "@/components/network/MessageBody";
import {
  decideTechRequest, fetchChatMessages, fetchChatThreads, fetchTechRequests,
  sendChatMessage, fetchFriends, openDm, fetchDmMessages, sendDmMessage,
  fetchGroups, createGroup, fetchGroupMessages, sendGroupMessage,
  type ChatMessage, type ChatThread, type Friend, type DmMessage,
  type GroupThread, type GroupMessage,
  type TechRequestIncoming, type TechRequestOutgoing,
} from "@/lib/api";
import { toast } from "sonner";

/**
 * Inbox — three halves of The Network's private side:
 *  1. Your people — everyone who follows you lands here automatically;
 *     follow them back and you land in theirs. Tap to chat directly.
 *  2. Access requests to technical explanations (incoming + outgoing)
 *  3. Private two-person chats (inventor <-> the member who asked)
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
                  <p className="break-words text-sm"><MessageBody body={m.body} /></p>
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

/** Group chat panel — same shape as the DM panels, plus the sender's name
 *  above every message that isn't yours (it's a crowd, not a duo). */
function GroupPanel({ group, onBack }: { group: GroupThread; onBack: () => void }) {
  const [messages, setMessages] = useState<GroupMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const list = await fetchGroupMessages(group.id);
      setMessages(list);
    } catch {
      /* keep current messages on transient errors */
    } finally {
      setLoading(false);
    }
  }, [group.id]);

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
      await sendGroupMessage(group.id, text);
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
        <div className="flex h-9 w-9 items-center justify-center rounded-full border border-accent/40 bg-accent/10">
          <Users className="h-4 w-4 text-accent" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{group.name}</p>
          <p className="truncate text-xs text-muted-foreground">
            Group chat · {group.members} member{group.members === 1 ? "" : "s"}
            {group.is_creator ? " · created by you" : ""}
          </p>
        </div>
      </div>

      <Card className="glass-strong flex min-h-[50vh] flex-1 flex-col overflow-hidden p-0">
        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {loading ? (
            <div className="flex items-center justify-center gap-3 py-10 text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin text-accent" /> Loading messages…
            </div>
          ) : messages.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              No messages yet — kick off the group with an idea.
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
                  {!m.mine && (
                    <p className="gold-text mb-0.5 text-[10px] font-bold">{m.sender_name}</p>
                  )}
                  <p className="break-words text-sm"><MessageBody body={m.body} /></p>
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
            placeholder={`Message ${group.name}…`}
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

function DmPanel({ friend, threadId, onBack }: { friend: Friend; threadId: string; onBack: () => void }) {
  const [messages, setMessages] = useState<DmMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const list = await fetchDmMessages(threadId);
      setMessages(list);
    } catch {
      /* keep current messages on transient errors */
    } finally {
      setLoading(false);
    }
  }, [threadId]);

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
      await sendDmMessage(threadId, text);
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
          {friend.avatar && <AvatarImage src={friend.avatar} alt={friend.name} />}
          <AvatarFallback className="bg-primary/10 text-xs font-bold text-primary">
            {friend.name.slice(0, 1).toUpperCase()}
          </AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{friend.name}</p>
          <p className="truncate text-xs text-muted-foreground">
            {friend.username ? `@${friend.username}` : "Private chat"}
            {friend.follows_me && friend.i_follow ? " · you follow each other" : friend.follows_me ? " · follows you" : " · you follow them"}
          </p>
        </div>
      </div>

      <Card className="glass-strong flex min-h-[50vh] flex-1 flex-col overflow-hidden p-0">
        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {loading ? (
            <div className="flex items-center justify-center gap-3 py-10 text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin text-accent" /> Loading messages…
            </div>
          ) : messages.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              No messages yet. Say hello — you two found each other through the follow.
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
                  <p className="break-words text-sm"><MessageBody body={m.body} /></p>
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
  const [friends, setFriends] = useState<Friend[]>([]);
  const [groups, setGroups] = useState<GroupThread[]>([]);
  const [loading, setLoading] = useState(true);
  const [requestsTab, setRequestsTab] = useState<string>("incoming");
  const [dmWith, setDmWith] = useState<Friend | null>(null);
  const [dmThreadId, setDmThreadId] = useState<string | null>(null);
  const [dmOpening, setDmOpening] = useState(false);
  // Group chats: pick a name, tick the members, create — the whole group
  // lands in everyone's inbox with a bell notification.
  const [groupOpen, setGroupOpen] = useState(false);
  const [groupName, setGroupName] = useState("");
  const [groupPicked, setGroupPicked] = useState<string[]>([]);
  const [groupCreating, setGroupCreating] = useState(false);
  const [activeGroup, setActiveGroup] = useState<GroupThread | null>(null);

  const load = useCallback(async () => {
    try {
      const [reqs, chat, ppl, grps] = await Promise.all([
        fetchTechRequests(),
        fetchChatThreads(),
        fetchFriends().catch(() => []),
        fetchGroups().catch(() => []),
      ]);
      setIncoming(reqs.incoming);
      setOutgoing(reqs.outgoing);
      setThreads(chat);
      setFriends(ppl);
      setGroups(grps);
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

  const startDm = async (friend: Friend) => {
    if (dmOpening) return;
    setDmOpening(true);
    try {
      const dm = await openDm(friend.id);
      setDmWith(friend);
      setDmThreadId(dm.thread_id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not open the chat.");
    } finally {
      setDmOpening(false);
    }
  };

  const openGroup = (group: GroupThread) => {
    setActiveGroup(group);
  };

  const toggleGroupPick = (id: string) => {
    setGroupPicked((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const submitCreateGroup = async () => {
    if (groupCreating) return;
    const name = groupName.trim();
    if (!name) {
      toast.error("Give the group a name first.");
      return;
    }
    if (groupPicked.length === 0) {
      toast.error("Pick at least one member to add.");
      return;
    }
    setGroupCreating(true);
    try {
      const res = await createGroup(name, groupPicked);
      toast.success(`Group "${name}" created — everyone got a bell.`);
      setGroupOpen(false);
      setGroupName("");
      setGroupPicked([]);
      await load();
      const created = await fetchGroups();
      const fresh = created.find((g) => g.id === res.thread_id) ?? null;
      if (fresh) setActiveGroup(fresh);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not create the group.");
    } finally {
      setGroupCreating(false);
    }
  };

  if (dmWith && dmThreadId) {
    return (
      <div className="mx-auto w-full max-w-2xl px-4 py-6">
        <DmPanel friend={dmWith} threadId={dmThreadId} onBack={() => { setDmWith(null); setDmThreadId(null); }} />
      </div>
    );
  }

  if (activeGroup) {
    return (
      <div className="mx-auto w-full max-w-2xl px-4 py-6">
        <GroupPanel group={activeGroup} onBack={() => setActiveGroup(null)} />
      </div>
    );
  }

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
          Your people, permission requests for your technical explanations, and your private conversations.
        </p>
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-3 py-16 text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin text-accent" />
          <span className="text-sm">Loading your inbox…</span>
        </div>
      ) : (
        <Tabs defaultValue="requests" className="w-full">
          <TabsList className="grid w-full grid-cols-3 rounded-full">
            <TabsTrigger value="friends" className="rounded-full">
              <Users className="mr-1.5 h-3.5 w-3.5" /> People
              {friends.length > 0 && (
                <span className="ml-2 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1.5 text-[10px] font-bold text-accent-foreground">
                  {friends.length}
                </span>
              )}
            </TabsTrigger>
            <TabsTrigger value="requests" className="rounded-full">
              Access requests
              {pendingCount > 0 && (
                <span className="ml-2 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1.5 text-[10px] font-bold text-accent-foreground">
                  {pendingCount}
                </span>
              )}
            </TabsTrigger>
            <TabsTrigger value="chats" className="rounded-full">Chats</TabsTrigger>
          </TabsList>

          <TabsContent value="friends" className="mt-5 space-y-3">
            {friends.length === 0 ? (
              <Card className="glass-strong p-8 text-center">
                <Users className="mx-auto mb-3 h-8 w-8 text-accent/70" />
                <p className="text-sm font-semibold">No connections yet</p>
                <p className="mt-2 text-sm text-muted-foreground">
                  The moment someone follows you they appear here — your inbox grows by itself.
                  Follow them back and you appear in theirs.
                </p>
              </Card>
            ) : (
              friends.map((f) => (
                <Card key={f.id} className="glass-strong card-lift p-0 transition-smooth hover:border-accent/40">
                  <button
                    className="flex w-full items-center gap-3 p-4 text-left"
                    onClick={() => void startDm(f)}
                    data-cursor={`Chat with ${f.name}`}
                  >
                    <Avatar className="h-11 w-11 border border-accent/40">
                      {f.avatar && <AvatarImage src={f.avatar} alt={f.name} />}
                      <AvatarFallback className="bg-primary/10 text-sm font-bold text-primary">
                        {f.name.slice(0, 1).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{f.name}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {f.username ? `@${f.username}` : "Member"}
                        {f.follows_me && f.i_follow ? " · mutual" : f.follows_me ? " · follows you" : " · you follow them"}
                      </p>
                    </div>
                    {dmOpening && <Loader2 className="h-4 w-4 animate-spin text-accent" />}
                    <Send className="h-4 w-4 shrink-0 text-accent" />
                  </button>
                </Card>
              ))
            )}
          </TabsContent>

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
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs text-muted-foreground">
                Private chats open themselves; groups are yours to create.
              </p>
              <Button
                size="sm"
                variant="outline"
                className="shrink-0 rounded-full border-accent/40 hover:border-accent hover:text-accent"
                onClick={() => { setGroupOpen(true); setGroupPicked([]); }}
              >
                <Users className="mr-1.5 h-3.5 w-3.5" /> New group
              </Button>
            </div>

            {groups.map((g) => (
              <Card key={g.id} className="glass-strong card-lift p-0 transition-smooth hover:border-accent/40">
                <button
                  className="flex w-full items-center gap-3 p-4 text-left"
                  onClick={() => openGroup(g)}
                  data-cursor="Open the group"
                >
                  <div className="flex h-11 w-11 items-center justify-center rounded-full border border-accent/40 bg-accent/10">
                    <Users className="h-4 w-4 text-accent" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-sm font-semibold">{g.name}</p>
                      {g.is_creator && <Badge variant="outline" className="border-accent/40 text-[10px] text-accent">yours</Badge>}
                    </div>
                    <p className="truncate text-xs text-muted-foreground">
                      {g.members} member{g.members === 1 ? "" : "s"} · {g.last_body ? (g.last_body.length > 44 ? `${g.last_body.slice(0, 44)}…` : g.last_body) : "No messages yet"}
                    </p>
                  </div>
                  <ArrowUpRight className="h-4 w-4 shrink-0 text-accent" />
                </button>
              </Card>
            ))}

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
                      <AvatarFallback className="bg-primary/10 text-xs font-bold text-primary">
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

      {/* Create a group: name it, tick the members, everyone gets a bell. */}
      {groupOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm"
          onClick={() => setGroupOpen(false)}
        >
          <Card
            className="glass-strong elegant-shadow relative flex max-h-[85vh] w-full max-w-md flex-col border-accent/30 p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-1 flex items-center gap-2">
              <Users className="text-accent h-5 w-5" />
              <h3 className="gradient-text text-xl font-bold">Create a group</h3>
            </div>
            <p className="mb-4 text-sm leading-relaxed text-muted-foreground">
              Name it, pick the members from your connections, and the group lands in everyone's inbox.
            </p>
            <Input
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              placeholder="Group name — e.g. Garage inventors"
              maxLength={80}
              className="mb-3 rounded-xl border-accent/25 bg-card/70"
            />
            <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-1">
              {friends.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  Your connections land here once people follow you. Follow members from
                  <Link to="/network/explore" className="ml-1 text-accent underline">Explore</Link> and create groups after.
                </p>
              ) : (
                friends.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => toggleGroupPick(f.id)}
                    className={`flex w-full items-center gap-3 rounded-xl border p-2.5 text-left transition-colors ${
                      groupPicked.includes(f.id)
                        ? "border-accent/60 bg-accent/10"
                        : "border-border/50 hover:border-accent/30 hover:bg-secondary/50"
                    }`}
                  >
                    <Avatar className="h-8 w-8 border border-accent/30">
                      {f.avatar && <AvatarImage src={f.avatar} alt={f.name} />}
                      <AvatarFallback className="bg-primary/10 text-[10px] font-bold text-primary">
                        {f.name.slice(0, 1).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{f.name}</span>
                      {f.username && <span className="block truncate text-xs text-muted-foreground">@{f.username}</span>}
                    </span>
                    {groupPicked.includes(f.id) && <Check className="h-4 w-4 shrink-0 text-accent" />}
                  </button>
                ))
              )}
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              {groupPicked.length} member{groupPicked.length === 1 ? "" : "s"} picked
            </p>
            <div className="mt-4 flex justify-end gap-3">
              <Button variant="outline" className="rounded-full" onClick={() => setGroupOpen(false)}>
                Cancel
              </Button>
              <Button
                onClick={() => void submitCreateGroup()}
                disabled={groupCreating || friends.length === 0}
                className="btn-shine rounded-full bg-gradient-primary"
              >
                {groupCreating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Users className="mr-2 h-4 w-4" />}
                Create group
              </Button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
