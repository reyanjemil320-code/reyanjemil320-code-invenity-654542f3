import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import {
  Banknote, Brain, Building2, CheckCircle2, ChevronDown, CircleDot, Copy, FileText, Globe,
  Lightbulb, Loader2, Lock, MessageSquare, PanelLeft, PanelLeftClose, PenLine, Plus,
  RotateCcw, Rocket, Send, ShieldCheck, Trash2, Wrench,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { Logo } from "@/components/Logo";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  brainstormIdea, brainstormChat, fetchAiStatus,
  type BrainstormConcept, type BrainstormChatTurn,
} from "@/lib/api";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

const CATEGORY_LABEL: Record<string, string> = {
  clean_energy: "Clean Energy",
  biotech: "BioTech",
  infrastructure: "Infrastructure",
  consumer_goods: "Consumer Goods",
  agriculture: "Agriculture",
  health_tech: "Health Tech",
  ai_software: "AI / Software",
  transportation: "Transportation",
  other: "Other",
};

/* One chat session. The conversation lives ONLY here in the page and in
 * this browser's localStorage (the chat endpoint is stateless by design —
 * every turn ships the whole local history to the server). The concept
 * report rides along inside the session, so reopening a previous chat
 * brings its report back with it. */
interface BrainstormChatSession {
  id: string;
  title: string;
  concept: BrainstormConcept | null;
  turns: BrainstormChatTurn[];
  createdAt: string;
  updatedAt: string;
}

const CHAT_KEY = "invenity:brainstorm-chats";
const ACTIVE_KEY = "invenity:brainstorm-active";
const HIST_KEY = "invenity:brainstorm-history-open";
const SIDEBAR_KEY = "invenity:brainstorm-sidebar-open";
const MAX_SESSIONS = 30;
const MAX_TURNS = 80;

function loadSessions(userId: string): BrainstormChatSession[] {
  try {
    const raw = localStorage.getItem(`${CHAT_KEY}:${userId}`);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const now = new Date().toISOString();
    return parsed
      .filter(
        (s): s is BrainstormChatSession =>
          !!s && typeof s === "object" &&
          typeof (s as BrainstormChatSession).id === "string" &&
          Array.isArray((s as BrainstormChatSession).turns),
      )
      .map((s) => {
        const concept =
          s.concept && typeof s.concept === "object" && typeof s.concept.headline === "string"
            ? s.concept
            : null;
        const turns = s.turns.filter(
          (t) => !!t && (t.role === "user" || t.role === "assistant") && typeof t.content === "string",
        );
        return {
          id: s.id,
          concept,
          turns: turns.slice(-MAX_TURNS),
          title: typeof s.title === "string" && s.title.trim() ? s.title : concept?.headline ?? "Free talk",
          createdAt: typeof s.createdAt === "string" ? s.createdAt : now,
          updatedAt: typeof s.updatedAt === "string" ? s.updatedAt : now,
        };
      })
      .slice(0, MAX_SESSIONS);
  } catch {
    return [];
  }
}

function newSessionId(): string {
  return typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `chat-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

/* Quick questions for the chat. With a report open they push the concept
 * toward a real company / first web app; without one they are plain
 * idea-fuel. They ride the normal chat path (a real model must be wired in
 * for the conversation mode to answer). */
const CONCEPT_CHIPS = [
  "How do I turn this into a company?",
  "What web app should I build first for this?",
  "What would the first prototype cost?",
  "Make the pitch punchier",
];

const FREE_CHIPS = [
  "Help me pick an invention worth building this weekend",
  "I want something that saves energy at home",
  "What makes an idea a real company?",
];

/* The deterministic "how do I make this a company" route. It is part of
 * the report itself (not the model), so it renders even when the AI
 * engine is offline — the exact situation the honest model report
 * describes. Concrete, ordered, and honest about what costs money. */
const companyRoute = (c: BrainstormConcept) => [
  {
    icon: Globe,
    title: "1 · Prove the demand with a landing page",
    body: `Put the one-sentence promise of "${c.headline}" on a free one-page site (Carrd, Framer, or a single Next.js page on Vercel) with a waitlist button. Share it where the problem is felt daily. A hundred visits and twenty emails is a stronger signal than any opinion — including the AI's.`,
  },
  {
    icon: Rocket,
    title: "2 · Build the web app before the hardware",
    body: "Ship the experience people would pay for as a web app first: one dashboard screen that simulates the sensing → deciding → acting loop with demo data. React or Next.js plus Supabase/Firebase free tiers is enough — it doubles as the companion app for the real device later.",
  },
  {
    icon: Building2,
    title: "3 · Pick the company lane that fits the money",
    body: "Hardware-first: crowdfund the first batch before registering anything heavy. Service-first: sell the web app as a subscription while the device stays optional. Licensing: let an established maker pay for the mechanism. Formalize the company only when money or partners arrive — and write down founder splits from day one.",
  },
  {
    icon: Banknote,
    title: "4 · First revenue: pilots and pre-orders, not ads",
    body: "Get 3-5 real users on a paid pilot — even discounted — or open pre-orders from the waitlist. Price the ongoing service, not just the gadget: recurring revenue is what keeps a young company alive. Reinvest the first money into safety testing and the first production run.",
  },
];

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="border-t border-border/40 pt-4">
      <h3 className="gold-text mb-2 text-xs font-bold uppercase tracking-[0.18em]">{title}</h3>
      {children}
    </div>
  );
}

/* Faint per-user, per-date watermark laid over the protected report. It
 * stays sharp even while the report blurs, so any camera shot of the
 * screen is traceable back to the account that opened it. */
function AiWatermark({ owner }: { owner: string }) {
  const stamp = `${owner} · ${new Date().toISOString().slice(0, 10)} · invenity`;
  const cells = Array.from({ length: 36 }, (_, i) => i);
  return (
    <div className="ai-watermark" aria-hidden>
      {cells.map((i) => {
        const row = Math.floor(i / 6);
        const col = i % 6;
        return (
          <span
            key={i}
            style={{ top: `${3 + row * 16}%`, left: `${-8 + col * 19 + (row % 2) * 9}%` }}
          >
            {stamp}
          </span>
        );
      })}
    </div>
  );
}

export default function AIBrainstorm() {
  const navigate = useNavigate();
  const { user, isAdmin, loading: authLoading } = useAuth();
  const [loading, setLoading] = useState(false);
  const [concept, setConcept] = useState<BrainstormConcept | null>(null);
  // null = the server did not disclose the honest model report (non-admin).
  // "ai" | "template" only ever arrive on the admin response.
  const [engine, setEngine] = useState<"ai" | "template" | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiStatus, setAiStatus] = useState<{ configured: boolean; provider: string; model: string } | null>(null);
  // View-only shield state (non-admins): blur on focus loss / PrintScreen.
  const [blurred, setBlurred] = useState(false);
  const reportRef = useRef<HTMLDivElement | null>(null);
  // "Post it as an idea" gate for non-admins: retype the concept in your
  // own words before it becomes a draft.
  const [retypeOpen, setRetypeOpen] = useState(false);
  const [retypeText, setRetypeText] = useState("");
  const [retypeError, setRetypeError] = useState<string | null>(null);
  // The chat is the main place: one active conversation plus the list of
  // previous ones. Everything is local (localStorage, per user) — the
  // server stays stateless, the whole history ships with every turn.
  const [sessions, setSessions] = useState<BrainstormChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [chatsLoaded, setChatsLoaded] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  // ChatGPT-style left rail on desktop: the chat list lives in its own
  // sidebar that folds to a thin strip and remembers its state per user.
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [chatInput, setChatInput] = useState("");
  const [chatBusy, setChatBusy] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);

  const uid = user?.id ?? null;

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) ?? null,
    [sessions, activeSessionId],
  );
  const chatTurns = activeSession?.turns ?? [];
  const sortedSessions = useMemo(
    () => [...sessions].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [sessions],
  );

  // Restore this user's previous chats (and the one they had open, report
  // included) when they arrive; give brand-new visitors a free-talk chat.
  useEffect(() => {
    if (!uid) return;
    const loaded = loadSessions(uid);
    setSessions(loaded);
    setChatsLoaded(true);
    let stored: string | null = null;
    try {
      stored = localStorage.getItem(`${ACTIVE_KEY}:${uid}`);
    } catch {
      /* no stored pointer — fall through */
    }
    const target = stored ? loaded.find((s) => s.id === stored) : null;
    if (target) {
      setActiveSessionId(target.id);
      setConcept(target.concept);
    } else if (loaded.length > 0) {
      const newest = [...loaded].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
      setActiveSessionId(newest.id);
      setConcept(newest.concept);
    } else {
      const now = new Date().toISOString();
      const session: BrainstormChatSession = {
        id: newSessionId(),
        title: "Free talk",
        concept: null,
        turns: [],
        createdAt: now,
        updatedAt: now,
      };
      setSessions([session]);
      setActiveSessionId(session.id);
    }
    try {
      setHistoryOpen(localStorage.getItem(`${HIST_KEY}:${uid}`) === "1");
      const storedSidebar = localStorage.getItem(`${SIDEBAR_KEY}:${uid}`);
      if (storedSidebar !== null) setSidebarOpen(storedSidebar === "1");
    } catch {
      /* default folded */
    }
  }, [uid]);

  // Persist the chats after the first load — every change from then on.
  useEffect(() => {
    if (!uid || !chatsLoaded) return;
    try {
      localStorage.setItem(`${CHAT_KEY}:${uid}`, JSON.stringify(sessions.slice(0, MAX_SESSIONS)));
    } catch {
      /* storage full — the panel keeps working from memory */
    }
  }, [sessions, uid, chatsLoaded]);

  useEffect(() => {
    if (!uid || !chatsLoaded) return;
    try {
      if (activeSessionId) localStorage.setItem(`${ACTIVE_KEY}:${uid}`, activeSessionId);
      else localStorage.removeItem(`${ACTIVE_KEY}:${uid}`);
    } catch {
      /* ignore */
    }
  }, [activeSessionId, uid, chatsLoaded]);

  // Only the controller asks about the model wiring — the honest report
  // about the model is admin-only, and the endpoint 403s everyone else.
  useEffect(() => {
    if (!isAdmin) return;
    let cancelled = false;
    fetchAiStatus()
      .then((s) => {
        if (!cancelled) setAiStatus(s);
      })
      .catch(() => {
        /* the badge simply stays hidden */
      });
    return () => {
      cancelled = true;
    };
  }, [isAdmin]);

  // View-only shield for non-admin inventors. The report blurs whenever the
  // window loses focus or the tab is hidden (so task-switch screenshots
  // catch fog, not the concept), and a PrintScreen press blurs it for a
  // beat while overwriting the clipboard with a notice. Applied to the DOM
  // node so devtools can't switch it off from the page alone.
  useEffect(() => {
    if (isAdmin || !concept) return;
    const root = reportRef.current;
    if (!root) return;
    const show = () => setBlurred(true);
    const hide = () => setBlurred(false);
    const onVis = () => (document.hidden ? show() : hide());
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "PrintScreen" || e.code === "PrintScreen") {
        setBlurred(true);
        try {
          void navigator.clipboard.writeText(
            "AI Brainstorm reports on Invenity are view-only — screenshots are not allowed.",
          );
        } catch {
          /* clipboard may be blocked; the blur deterrent still fired */
        }
        window.setTimeout(() => setBlurred(false), 1400);
      }
    };
    window.addEventListener("blur", show);
    window.addEventListener("focus", hide);
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("keyup", onKey);
    return () => {
      window.removeEventListener("blur", show);
      window.removeEventListener("focus", hide);
      window.removeEventListener("keyup", onKey);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [isAdmin, concept]);

  // Keep the newest bubble in view as the conversation grows.
  useEffect(() => {
    const el = chatScrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [chatTurns, chatBusy, chatError]);

  // Open to every signed-in inventor (the endpoint 401s guests too, so this
  // is convenience, not the enforcement). Only the honest report about the
  // model — engine/ai_error, the wiring hints — stays controller-only.
  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="text-accent h-6 w-6 animate-spin" />
      </div>
    );
  }
  if (!user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4">
        <div className="bg-gradient-mesh pointer-events-none absolute inset-0" />
        <Card className="glass-strong elegant-shadow relative w-full max-w-md border-accent/30 p-8 text-center">
          <div className="flex justify-center">
            <Logo showText={false} size="lg" />
          </div>
          <h1 className="gradient-text mt-4 text-2xl font-bold">Sign in to brainstorm</h1>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
            Talk with the AI about what you want to invent — free talk first, and when the idea
            feels ready, shape it into a full concept report or post it as an idea. Sign in and
            start talking.
          </p>
          <Button asChild className="mt-6 rounded-full bg-gradient-primary">
            <Link to="/auth">Sign in</Link>
          </Button>
        </Card>
      </div>
    );
  }

  /* ---- chat operations (the main place) ---- */

  const startSession = (boundConcept: BrainstormConcept | null) => {
    const now = new Date().toISOString();
    const session: BrainstormChatSession = {
      id: newSessionId(),
      title: boundConcept ? boundConcept.headline : "Free talk",
      concept: boundConcept,
      turns: [],
      createdAt: now,
      updatedAt: now,
    };
    setSessions((prev) => [session, ...prev].slice(0, MAX_SESSIONS));
    setActiveSessionId(session.id);
    setChatError(null);
    setChatInput("");
  };

  const patchSession = (id: string, patch: Partial<BrainstormChatSession>) => {
    setSessions((prev) =>
      prev.map((s) =>
        s.id === id ? { ...s, ...patch, updatedAt: new Date().toISOString() } : s,
      ),
    );
  };

  const openSession = (id: string) => {
    if (chatBusy) return; // don't yank the transcript mid-flight
    const target = sessions.find((s) => s.id === id);
    if (!target || target.id === activeSessionId) return;
    setActiveSessionId(target.id);
    setConcept(target.concept);
    setChatError(null);
  };

  const deleteSession = (id: string) => {
    if (chatBusy) return;
    const target = sessions.find((s) => s.id === id);
    if (!target) return;
    if (!window.confirm(`Delete "${target.title}" and its conversation? This can't be undone.`)) return;
    const remaining = sessions.filter((s) => s.id !== id);
    setSessions(remaining);
    if (id !== activeSessionId) return;
    const newest = [...remaining].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0] ?? null;
    if (newest) {
      setActiveSessionId(newest.id);
      setConcept(newest.concept);
    } else {
      setActiveSessionId(null);
    }
  };

  /** Collapse / expand the previous-chats list — remembered per user. */
  const toggleHistory = () => {
    setHistoryOpen((v) => {
      try {
        localStorage.setItem(`${HIST_KEY}:${uid ?? ""}`, v ? "0" : "1");
      } catch {
        /* remembering is best-effort */
      }
      return !v;
    });
  };

  /** Fold / unfold the ChatGPT-style left sidebar — remembered per user. */
  const toggleSidebar = () => {
    setSidebarOpen((v) => {
      try {
        localStorage.setItem(`${SIDEBAR_KEY}:${uid ?? ""}`, v ? "0" : "1");
      } catch {
        /* remembering is best-effort */
      }
      return !v;
    });
  };

  /* One conversational turn. If the previous call failed, the unanswered
   * user message is still the last turn — re-sending the history as-is IS
   * the retry, so no duplicate gets appended. The concept grounding comes
   * from the open session (null = free talk, the endpoint accepts both). */
  const sendChat = async (prefill?: string) => {
    if (chatBusy || !activeSession) return;
    const text = (prefill ?? chatInput).trim();
    const turns = [...activeSession.turns];
    const patch: Partial<BrainstormChatSession> = { turns };
    if (text) {
      turns.push({ role: "user", content: text.slice(0, 2000) });
      patch.turns = turns;
      // A free-talk session takes its title from the first thing you ask.
      if (!activeSession.concept && activeSession.turns.length === 0) {
        patch.title = text.slice(0, 60);
      }
      patchSession(activeSession.id, patch);
      setChatInput("");
    }
    // Nothing to send: no new text, and the last turn is not an unanswered
    // user message waiting for a reply.
    if (!turns.length || turns[turns.length - 1].role !== "user") return;
    setChatBusy(true);
    setChatError(null);
    try {
      const res = await brainstormChat(activeSession.concept, turns);
      patchSession(activeSession.id, {
        turns: [...turns, { role: "assistant", content: res.reply }],
      });
    } catch (err) {
      setChatError(err instanceof Error ? err.message : "The assistant could not answer just now.");
    } finally {
      setChatBusy(false);
    }
  };
  const canSend =
    !chatBusy &&
    activeSession !== null &&
    (chatInput.trim().length > 0 ||
      (chatTurns.length > 0 && chatTurns[chatTurns.length - 1].role === "user"));

  // The "after talking" offers appear once the conversation is a real
  // exchange — at least one message each way.
  const talkedEnough =
    chatTurns.some((t) => t.role === "user") && chatTurns.some((t) => t.role === "assistant");

  /** "Make it structured": the conversation becomes the full concept
   * report. The inventor's own words seed the structured engine (which
   * answers with the real model when it can, and with the deterministic
   * built-in engine when it can't — so this works even on days the AI key
   * is down). The report binds to THIS chat session and renders below it;
   * the chat keeps going, now grounded in the report. */
  const structureFromChat = async () => {
    if (loading || chatBusy || !activeSession) return;
    const userWords = activeSession.turns
      .filter((t) => t.role === "user")
      .map((t) => t.content.trim().slice(0, 500))
      .join("\n")
      .slice(0, 2400);
    const idea = userWords || activeSession.title;
    if (idea.trim().length < 10) {
      toast.error("Talk a little more first — the idea needs your own words.");
      return;
    }
    setLoading(true);
    try {
      const result = await brainstormIdea(idea);
      setConcept(result.concept);
      setEngine(result.engine);
      setAiError(result.ai_error ?? null);
      patchSession(activeSession.id, { concept: result.concept });
      requestAnimationFrame(() => {
        reportRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
      toast.success("Structured concept ready — it's right below your chat.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "The brainstorm engine did not respond.");
    } finally {
      setLoading(false);
    }
  };

  /** "Post as idea" from the chat. With a report open, the same handover
   * as the report's own buttons: admins hand the concept straight over;
   * non-admins retype in their own words first. From pure free talk,
   * admins get a draft assembled from the conversation; non-admins still
   * retype — the view-only stance has no exceptions on the posting path. */
  const postFromChat = () => {
    if (!activeSession || chatBusy) return;
    if (activeSession.concept) {
      if (isAdmin) postAsIdeaAdmin();
      else openRetype();
      return;
    }
    if (isAdmin) {
      const userWords = activeSession.turns
        .filter((t) => t.role === "user")
        .map((t) => t.content.trim().slice(0, 600))
        .join("\n\n")
        .slice(0, 2400);
      const aiWords = activeSession.turns
        .filter((t) => t.role === "assistant")
        .map((t) => t.content.trim().slice(0, 600))
        .slice(-2)
        .join("\n\n")
        .slice(0, 1200);
      const description = [
        userWords || activeSession.title,
        aiWords ? `\n\nRefined with the AI co-creator:\n${aiWords}` : "",
      ]
        .join("")
        .slice(0, 3000);
      const draft = {
        title: activeSession.title.slice(0, 120),
        description,
        category: "other",
        technical_details: "",
        ai_brainstormed: true,
      };
      try {
        sessionStorage.setItem("invenity:brainstorm-draft", JSON.stringify(draft));
        navigate("/post");
      } catch {
        toast.error("Could not hand the draft over — try again.");
      }
    } else {
      openRetype();
    }
  };

  /** Admin handover: the whole concept prefills the post form directly,
   * the controller only adds pictures/details, and the published idea
   * carries the "AI brainstormed" badge automatically. */
  const postAsIdeaAdmin = () => {
    if (!concept) return;
    const howItWorks = concept.how_it_works.map((s, i) => `${i + 1}. ${s}`).join("\n");
    const draft = {
      title: concept.headline.slice(0, 120),
      description: [
        concept.pitch,
        "",
        `Problem: ${concept.problem}`,
        `Solution: ${concept.solution}`,
        "",
        "How it works:",
        howItWorks,
      ].join("\n").slice(0, 3000),
      category: concept.category,
      technical_details: [
        "Key features:",
        ...concept.key_features.map((s) => `- ${s}`),
        "",
        "Suggested components:",
        ...concept.components.map((s) => `- ${s}`),
        "",
        "Challenges to solve:",
        ...concept.challenges.map((s) => `- ${s}`),
        "",
        "Next steps:",
        ...concept.next_steps.map((s, i) => `${i + 1}. ${s}`),
      ].join("\n").slice(0, 3000),
      ai_brainstormed: true,
    };
    try {
      sessionStorage.setItem("invenity:brainstorm-draft", JSON.stringify(draft));
      navigate("/post");
    } catch {
      toast.error("Could not hand the draft over — try again.");
    }
  };

  /** Non-admin gate before posting: the report is view-only (no copy, no
   * screenshot), so publishing asks the inventor to retype the concept in
   * their own words. Their words become the description; the technical
   * breakdown stays on this page. Works without a report too (free talk):
   * their own words are the guard either way. */
  const openRetype = () => {
    setRetypeText("");
    setRetypeError(null);
    setRetypeOpen(true);
  };

  const confirmRetype = () => {
    const words = retypeText.trim();
    if (words.length < 30) {
      setRetypeError("Retype the idea in your own words — at least 30 characters.");
      return;
    }
    const draft = {
      title: (concept?.headline ?? activeSession?.title ?? "My invention").slice(0, 120),
      description: words.slice(0, 3000),
      category: concept?.category ?? "other",
      technical_details: "",
      ai_brainstormed: true,
    };
    try {
      sessionStorage.setItem("invenity:brainstorm-draft", JSON.stringify(draft));
      setRetypeOpen(false);
      navigate("/post");
    } catch {
      toast.error("Could not hand the draft over — try again.");
    }
  };

  const copy = async () => {
    if (!concept) return;
    const text = [
      concept.headline,
      "",
      `Pitch: ${concept.pitch}`,
      `Problem: ${concept.problem}`,
      `Solution: ${concept.solution}`,
      "",
      "How it works:",
      ...concept.how_it_works.map((s, i) => `${i + 1}. ${s}`),
      "",
      "Key features:",
      ...concept.key_features.map((s) => `- ${s}`),
      "",
      "Suggested components:",
      ...concept.components.map((s) => `- ${s}`),
      "",
      "Challenges:",
      ...concept.challenges.map((s) => `- ${s}`),
      "",
      "Next steps:",
      ...concept.next_steps.map((s, i) => `${i + 1}. ${s}`),
    ].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Concept copied — paste it into your invention draft.");
    } catch {
      toast.error("Could not access the clipboard.");
    }
  };

  // Non-admin guards: selection, clipboard and the context menu stay off
  // over the report and the chat so neither can be carried away.
  const guard = (e: React.SyntheticEvent) => {
    if (!isAdmin) e.preventDefault();
  };
  const watermarkOwner = user.username || user.displayName || "invenity";

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Navbar />
      <main className="relative flex-1 px-4 py-8 md:px-6 md:py-12">
        <div className="bg-gradient-mesh pointer-events-none absolute inset-0 opacity-40" />
        {/* Wide stage: the chat + its ChatGPT-style sidebar share the width;
            the header cards and the report stay centered at their own width. */}
        <div className="relative mx-auto w-full max-w-6xl space-y-8">
          <Card className="glass-strong mx-auto flex max-w-3xl items-center gap-3 border-accent/30 p-4">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-accent/40 bg-accent/10">
              <Brain className="text-accent h-5 w-5" />
            </div>
            <div className="flex-1">
              <h2 className="gold-text font-semibold">AI Brainstorm</h2>
              <p className="text-xs text-muted-foreground">Free talk first — structure it when you're ready</p>
            </div>
            {/* Whether a real model is wired in is part of the honest report
                about the model — controller eyes only. */}
            {isAdmin && aiStatus && (
              <Badge
                variant="outline"
                className={aiStatus.configured
                  ? "border-accent/50 bg-accent/10 text-accent"
                  : "border-border/60 text-muted-foreground"}
                title={aiStatus.configured ? aiStatus.model : undefined}
              >
                {aiStatus.configured ? "Model connected" : "Built-in engine"}
              </Badge>
            )}
          </Card>

          {/* Server wiring hints are for the controller (admin) only —
              inventors just use the engine, whatever is under the hood. */}
          {isAdmin && aiStatus && !aiStatus.configured && (
            <Card className="mx-auto max-w-3xl border-border/60 p-3 text-xs text-muted-foreground">
              The built-in engine shapes ideas offline. To plug in a real model, set{" "}
              <code className="rounded bg-secondary/60 px-1 py-0.5 text-[11px]">GEMINI_API_KEY</code> or{" "}
              <code className="rounded bg-secondary/60 px-1 py-0.5 text-[11px]">HF_TOKEN</code> in Vercel →
              Settings → Environment Variables and redeploy — the wiring is documented in{" "}
              <span className="font-medium text-foreground">AI-SETUP.md</span> in the repo.
            </Card>
          )}

          {/* The honest model-status report — controller eyes only. Regular
              inventors get the draft either way, without the plumbing talk. */}
          {isAdmin && aiStatus?.configured && concept && !loading && engine === "template" && (
            <Card className="mx-auto max-w-3xl border-warning/40 bg-warning/5 p-3 text-xs text-warning">
              <span className="font-semibold">Honest report:</span> the key is connected
              ({aiStatus.model}), but the model call failed just now
              {aiError ? <> — <span className="opacity-80">{aiError}</span></> : null}. This draft came
              from the built-in engine instead. Try again; if it keeps failing, the key is likely
              rejected or missing the "Make calls to Inference Providers" permission — renew{" "}
              <span className="font-medium">GEMINI_API_KEY / HF_TOKEN</span> in Vercel and redeploy.
            </Card>
          )}

          {/* THE MAIN PLACE. A real chats place: new chat, collapsible
              previous chats, the open conversation. Free talk when nothing
              is open, grounded in the report once there is one. Non-admins
              get the same view-only guards as the report (no copy, no
              screenshot); the conversation prints nothing and blurs with
              the shield. */}
          <div
            className={cn(
              "flex min-w-0 items-stretch gap-4",
              !isAdmin && blurred && "pointer-events-none blur-md",
            )}
            onCopy={guard}
            onCut={guard}
            onContextMenu={guard}
          >
            {/* The ChatGPT-style left rail: every chat one tap away, folding
                to a thin strip when hidden. Desktop only — the phone keeps
                the in-card collapsible list. */}
            <aside
              className={cn(
                "hidden shrink-0 lg:block",
                sidebarOpen ? "w-64" : "w-[3.25rem]",
              )}
            >
              {sidebarOpen ? (
                <Card className="glass-strong flex h-full flex-col overflow-hidden p-0">
                  <div className="flex shrink-0 items-center gap-2 border-b border-border/60 bg-gradient-hero p-3">
                    <MessageSquare className="text-accent h-4 w-4 shrink-0" />
                    <p className="gold-text min-w-0 flex-1 text-[10px] font-bold uppercase tracking-[0.18em]">
                      Your chats
                    </p>
                    <button
                      type="button"
                      onClick={toggleSidebar}
                      aria-label="Hide the chat list"
                      className="shrink-0 rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-secondary/60 hover:text-accent"
                    >
                      <PanelLeftClose className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="shrink-0 p-3">
                    <Button
                      onClick={() => startSession(concept)}
                      size="sm"
                      aria-label="New chat"
                      className="w-full rounded-full bg-gradient-primary"
                      disabled={chatBusy}
                    >
                      <Plus className="mr-1 h-3.5 w-3.5" /> New chat
                    </Button>
                  </div>
                  <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto px-3 pb-3">
                    {sortedSessions.map((s) => (
                      <div
                        key={s.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => openSession(s.id)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            openSession(s.id);
                          }
                        }}
                        className={cn(
                          "group flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-left transition-colors",
                          s.id === activeSessionId
                            ? "border-accent/50 bg-accent/10"
                            : "border-border/50 bg-card/50 hover:border-accent/30 hover:bg-secondary/60",
                        )}
                      >
                        <div className="min-w-0 flex-1">
                          <p className={cn(
                            "truncate text-xs font-medium",
                            s.id === activeSessionId ? "text-accent" : "text-foreground",
                          )}>
                            {s.title}
                          </p>
                          <p className="text-[10px] text-muted-foreground">
                            {new Date(s.updatedAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                            {" · "}
                            {s.turns.length} {s.turns.length === 1 ? "message" : "messages"}
                            {s.concept ? "" : " · free talk"}
                          </p>
                        </div>
                        <button
                          type="button"
                          aria-label={`Delete ${s.title}`}
                          className="shrink-0 rounded-md p-1 text-muted-foreground opacity-50 transition-opacity hover:bg-destructive/10 hover:text-destructive hover:opacity-100"
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteSession(s.id);
                          }}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </Card>
              ) : (
                <div className="flex flex-col items-center gap-2 rounded-2xl border border-border/60 bg-card/50 py-3">
                  <button
                    type="button"
                    onClick={toggleSidebar}
                    aria-label="Show the chat list"
                    className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-secondary/60 hover:text-accent"
                  >
                    <PanelLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => startSession(concept)}
                    aria-label="New chat"
                    disabled={chatBusy}
                    className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-secondary/60 hover:text-accent disabled:opacity-50"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              )}
            </aside>

            <div className="min-w-0 flex-1">
            <Card className="glass-strong flex flex-col overflow-hidden p-0">
              <div className="shrink-0 border-b border-border/60 bg-gradient-hero p-4">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={toggleSidebar}
                    aria-label="Toggle the chat list"
                    className="hidden shrink-0 rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-secondary/60 hover:text-accent lg:block"
                  >
                    <PanelLeft className="h-4 w-4" />
                  </button>
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-accent/40 bg-accent/10">
                    <MessageSquare className="text-accent h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="gold-text font-semibold">AI chats</h3>
                    <p className="truncate text-xs text-muted-foreground">
                      {activeSession?.concept
                        ? "Grounded in your report below"
                        : "Free talk — make it structured when it feels ready"}
                    </p>
                  </div>
                  <Button
                    onClick={() => startSession(concept)}
                    size="sm"
                    aria-label="New chat"
                    className="h-8 shrink-0 rounded-full bg-gradient-primary px-3"
                    disabled={chatBusy}
                  >
                    <Plus className="mr-1 h-3.5 w-3.5" /> New chat
                  </Button>
                </div>
              </div>

              {/* Previous chats — collapsible (the phone's version of the
                  sidebar; desktop uses the left rail). Tap one to reopen it,
                  report included. The header row carries the toggle; the
                  folded state is remembered per user. */}
              {sortedSessions.length > 0 && (
                <div className="shrink-0 border-b border-border/60 bg-secondary/30 lg:hidden">
                  <button
                    type="button"
                    onClick={toggleHistory}
                    aria-expanded={historyOpen}
                    className="flex w-full items-center gap-2 px-3 py-2.5 text-left"
                  >
                    <ChevronDown
                      className={cn(
                        "h-3.5 w-3.5 shrink-0 text-accent transition-transform",
                        !historyOpen && "-rotate-90",
                      )}
                    />
                    <span className="gold-text text-[10px] font-bold uppercase tracking-[0.18em]">
                      Previous chats
                    </span>
                    <span className="text-[10px] text-muted-foreground">
                      ({sortedSessions.length})
                    </span>
                  </button>
                  {historyOpen && (
                    <div className="max-h-44 space-y-1.5 overflow-y-auto px-3 pb-3 pr-1">
                      {sortedSessions.map((s) => (
                        <div
                          key={s.id}
                          role="button"
                          tabIndex={0}
                          onClick={() => openSession(s.id)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              openSession(s.id);
                            }
                          }}
                          className={cn(
                            "group flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-left transition-colors",
                            s.id === activeSessionId
                              ? "border-accent/50 bg-accent/10"
                              : "border-border/50 bg-card/50 hover:border-accent/30 hover:bg-secondary/60",
                          )}
                        >
                          <div className="min-w-0 flex-1">
                            <p className={cn(
                              "truncate text-xs font-medium",
                              s.id === activeSessionId ? "text-accent" : "text-foreground",
                            )}>
                              {s.title}
                            </p>
                            <p className="text-[10px] text-muted-foreground">
                              {new Date(s.updatedAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                              {" · "}
                              {s.turns.length} {s.turns.length === 1 ? "message" : "messages"}
                              {s.concept ? "" : " · free talk"}
                            </p>
                          </div>
                          <button
                            type="button"
                            aria-label={`Delete ${s.title}`}
                            className="shrink-0 rounded-md p-1 text-muted-foreground opacity-50 transition-opacity hover:bg-destructive/10 hover:text-destructive hover:opacity-100"
                            onClick={(e) => {
                              e.stopPropagation();
                              deleteSession(s.id);
                            }}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* The open conversation. */}
              <div
                ref={chatScrollRef}
                className="h-[46vh] min-h-[18rem] space-y-3 overflow-y-auto p-4 lg:h-[54vh]"
              >
                {chatTurns.length === 0 && !chatBusy && !chatError && (
                  <div className="rounded-2xl border border-border/60 bg-secondary/40 p-4 text-sm leading-relaxed text-muted-foreground">
                    {activeSession?.concept
                      ? <>Ask anything about your report below — "make the pitch punchier", "swap the battery for a supercapacitor", "what would a first prototype cost?". Pick a quick question under the chat, or type your own.</>
                      : <>Free talk with your AI co-creator — no forms, no structure. Say what you want to invent and shape it together. When it feels ready, tap "Make it structured" or "Post as idea" under the conversation.</>}
                  </div>
                )}
                {chatTurns.map((t, i) => (
                  <div key={i} className={cn("flex", t.role === "user" ? "justify-end" : "justify-start")}>
                    <div
                      className={cn(
                        "max-w-[85%] whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-sm leading-relaxed",
                        t.role === "user"
                          ? "bg-gradient-primary text-primary-foreground"
                          : "border border-border/60 bg-secondary/40 text-foreground",
                      )}
                    >
                      {t.content}
                    </div>
                  </div>
                ))}
                {chatBusy && (
                  <div className="flex justify-start">
                    <div className="flex items-center gap-2 rounded-2xl border border-border/60 bg-secondary/40 px-4 py-2.5 text-sm text-muted-foreground">
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" /> Thinking…
                    </div>
                  </div>
                )}
                {chatError && (
                  <div className="rounded-2xl border border-border/60 bg-secondary/40 p-3 text-xs leading-relaxed text-muted-foreground">
                    <p>{chatError}</p>
                    <button
                      type="button"
                      onClick={() => void sendChat()}
                      disabled={chatBusy}
                      className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-accent/40 px-3 py-1 text-[11px] font-medium text-accent transition-colors hover:border-accent hover:bg-accent/10"
                    >
                      <RotateCcw className="h-3 w-3" /> Try again
                    </button>
                  </div>
                )}
              </div>

              {/* After talking: two taps that make it real — the full
                  structured report below, or straight to posting as an
                  idea. They appear once the conversation is a real
                  exchange. */}
              {talkedEnough && !chatBusy && (
                <div className="shrink-0 px-4 pb-1 pt-1">
                  <p className="gold-text mb-1.5 text-[10px] font-bold uppercase tracking-[0.18em]">
                    Make it real
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void structureFromChat()}
                      disabled={loading || chatBusy}
                      className="inline-flex items-center gap-1.5 rounded-full bg-gradient-primary px-3.5 py-1.5 text-[11px] font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
                    >
                      <FileText className="h-3.5 w-3.5" /> Make it structured
                    </button>
                    <button
                      type="button"
                      onClick={postFromChat}
                      disabled={loading || chatBusy}
                      className="inline-flex items-center gap-1.5 rounded-full border border-accent/40 px-3.5 py-1.5 text-[11px] font-semibold text-accent transition-colors hover:border-accent hover:bg-accent/10 disabled:opacity-50"
                    >
                      <Lightbulb className="h-3.5 w-3.5" /> Post as idea
                    </button>
                  </div>
                </div>
              )}

              {/* Recommendation quick-prompts: the fast lane from concept
                  to company / first web app. */}
              {activeSession && !chatBusy && (
                <div className="flex shrink-0 flex-wrap gap-1.5 px-4 pb-2 pt-1">
                  {(activeSession.concept ? CONCEPT_CHIPS : FREE_CHIPS).map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => void sendChat(chip)}
                      className="rounded-full border border-border/60 bg-card/60 px-3 py-1 text-[11px] text-muted-foreground transition-colors hover:border-accent/50 hover:text-accent"
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              )}

              <form
                onSubmit={(e) => { e.preventDefault(); void sendChat(); }}
                className="flex shrink-0 gap-2 border-t border-border/60 p-4"
              >
                <Input
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder={activeSession?.concept
                    ? "Ask about parts, costs, the prototype plan…"
                    : "Say what you want to invent — talk it out…"}
                  className="rounded-2xl border-accent/25 bg-card/70"
                  disabled={chatBusy}
                  maxLength={2000}
                />
                <Button
                  type="submit"
                  size="icon"
                  aria-label="Send"
                  className="shrink-0 rounded-2xl bg-gradient-primary"
                  disabled={!canSend}
                >
                  {chatBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                </Button>
              </form>
            </Card>
            </div>
          </div>

          {loading && (
            <Card className="glass-strong mx-auto flex max-w-3xl items-center justify-center gap-3 p-10 text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin text-accent" />
              <span className="text-sm">Shaping your concept — problem, mechanism, components…</span>
            </Card>
          )}

          {concept && !loading && (
            <div
              ref={reportRef}
              className={cn(
                "ai-protected relative mx-auto max-w-3xl",
                !isAdmin && "select-none",
                !isAdmin && blurred && "ai-blurred",
              )}
              onCopy={guard}
              onCut={guard}
              onContextMenu={guard}
            >
              <div className="ai-report-body">
                <Card className="glass-strong card-lift overflow-hidden p-0">
                  <div className="border-b border-border/60 bg-gradient-hero p-6 md:p-8">
                    <div className="flex flex-wrap items-center gap-3">
                      <Badge variant="outline" className="border-accent/40 text-accent">
                        {CATEGORY_LABEL[concept.category] ?? concept.category}
                      </Badge>
                      <Badge variant="outline" className="border-border/60 text-muted-foreground">Brainstorm draft</Badge>
                      {/* Which engine produced this is part of the honest
                          report about the model — admin only. */}
                      {engine && (
                        <Badge
                          variant="outline"
                          className={engine === "ai" ? "border-accent/40 text-accent" : "border-border/60 text-muted-foreground"}
                        >
                          {engine === "ai" ? "AI engine" : "Built-in engine"}
                        </Badge>
                      )}
                      <Badge variant="outline" className="border-accent/30 text-accent/80">
                        Posts with the "AI brainstormed" badge
                      </Badge>
                    </div>
                    <h2 className="gradient-text mt-3 text-2xl font-bold md:text-3xl">{concept.headline}</h2>
                    <p className="mt-3 leading-relaxed text-muted-foreground">{concept.pitch}</p>
                  </div>

                  <div className="space-y-4 p-6 md:p-8">
                    <Section title="The problem">
                      <p className="leading-relaxed text-muted-foreground">{concept.problem}</p>
                    </Section>
                    <Section title="The solution">
                      <p className="leading-relaxed text-muted-foreground">{concept.solution}</p>
                    </Section>
                    <Section title="How it works">
                      <ol className="space-y-2">
                        {concept.how_it_works.map((s, i) => (
                          <li key={i} className="flex gap-2 text-sm leading-relaxed text-muted-foreground">
                            <span className="gold-text font-bold">{i + 1}.</span> {s}
                          </li>
                        ))}
                      </ol>
                    </Section>
                    <Section title="Key features">
                      <ul className="space-y-2">
                        {concept.key_features.map((s, i) => (
                          <li key={i} className="flex gap-2 text-sm leading-relaxed text-muted-foreground">
                            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-accent" /> {s}
                          </li>
                        ))}
                      </ul>
                    </Section>
                    <Section title="Suggested components">
                      <ul className="space-y-1.5">
                        {concept.components.map((s, i) => (
                          <li key={i} className="flex gap-2 text-sm text-muted-foreground">
                            <Wrench className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent/70" /> {s}
                          </li>
                        ))}
                      </ul>
                    </Section>
                    <Section title="Challenges to solve">
                      <ul className="space-y-1.5">
                        {concept.challenges.map((s, i) => (
                          <li key={i} className="flex gap-2 text-sm leading-relaxed text-muted-foreground">
                            <CircleDot className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" /> {s}
                          </li>
                        ))}
                      </ul>
                    </Section>
                    <Section title="Your next steps">
                      <ol className="space-y-2">
                        {concept.next_steps.map((s, i) => (
                          <li key={i} className="flex gap-2 text-sm leading-relaxed text-muted-foreground">
                            <span className="gold-text font-bold">{i + 1}.</span> {s}
                          </li>
                        ))}
                      </ol>
                    </Section>

                    {/* The road from concept to company — deterministic,
                        so the recommendation is there even on days the
                        model is not. Each step names a web-app-shaped
                        first move that costs nothing but time. */}
                    <Section title="From idea to company — the web-app route">
                      <div className="grid gap-3 md:grid-cols-2">
                        {companyRoute(concept).map((step) => (
                          <div key={step.title} className="rounded-2xl border border-border/60 bg-secondary/40 p-4">
                            <div className="flex items-center gap-2">
                              <step.icon className="h-4 w-4 shrink-0 text-accent" />
                              <h4 className="text-sm font-semibold">{step.title}</h4>
                            </div>
                            <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{step.body}</p>
                          </div>
                        ))}
                      </div>
                    </Section>

                    <div className="flex flex-wrap gap-3 border-t border-border/40 pt-5">
                      <Button
                        onClick={isAdmin ? postAsIdeaAdmin : openRetype}
                        className="btn-shine rounded-full bg-gradient-primary"
                      >
                        <Lightbulb className="mr-2 h-4 w-4" /> Post it as an idea
                      </Button>
                      {/* Carrying the text out of the page is the
                          controller's privilege; inventors retype instead. */}
                      {isAdmin && (
                        <Button onClick={copy} variant="outline" className="rounded-full border-accent/40 hover:border-accent hover:text-accent">
                          <Copy className="mr-2 h-4 w-4" /> Copy the concept
                        </Button>
                      )}
                      <Button
                        variant="outline"
                        className="rounded-full"
                        onClick={() => {
                          setConcept(null); setAiError(null); setEngine(null);
                          setChatError(null); setChatInput("");
                          startSession(null);
                        }}
                      >
                        <RotateCcw className="mr-2 h-4 w-4" /> Brainstorm another
                      </Button>
                    </div>
                  </div>
                </Card>
              </div>

              {/* View-only chrome for non-admins: watermark + shield note.
                  Both sit outside the blurred body, so even a task-switch
                  screenshot shows whose report this is. */}
              {!isAdmin && <AiWatermark owner={watermarkOwner} />}
              {!isAdmin && (
                <div className="ai-shield-overlay">
                  <div className="ai-shield-card">
                    <ShieldCheck className="text-accent h-4 w-4" />
                    View-only report — click back into the window to continue
                  </div>
                </div>
              )}
              {!isAdmin && (
                <p className="ai-print-note">
                  The AI Brainstorm report is view-only and can't be printed, copied or screenshotted.
                </p>
              )}
            </div>
          )}
        </div>
      </main>
      <Footer />

      {/* Non-admin "post it as an idea" gate: the AI co-creation is
          view-only (no copying, no screenshots), so publishing asks for it
          in the inventor's own words — with or without a report open. */}
      {retypeOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm"
          onClick={() => setRetypeOpen(false)}
        >
          <Card
            className="glass-strong elegant-shadow relative w-full max-w-lg border-accent/30 p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-1 flex items-center gap-2">
              <PenLine className="text-accent h-5 w-5" />
              <h3 className="gradient-text text-xl font-bold">Make it yours</h3>
            </div>
            <p className="mb-4 text-sm leading-relaxed text-muted-foreground">
              The AI co-creation is view-only — no copying, no screenshots. To post it as an idea,
              put it in your own words below. Your words, your invention.
            </p>
            <Textarea
              value={retypeText}
              onChange={(e) => { setRetypeText(e.target.value); setRetypeError(null); }}
              onPaste={(e) => e.preventDefault()}
              placeholder="Retype your idea — the pitch, the problem, the solution — in your own words…"
              rows={7}
              maxLength={3000}
              autoFocus
            />
            <div className="mt-1 flex items-center justify-between text-xs text-muted-foreground">
              <span>Paste is disabled here — your own words only.</span>
              <span>{retypeText.trim().length}/3000 — minimum 30</span>
            </div>
            {retypeError && (
              <p className="mt-2 text-xs font-medium text-destructive">{retypeError}</p>
            )}
            <div className="mt-5 flex justify-end gap-3">
              <Button variant="outline" className="rounded-full" onClick={() => setRetypeOpen(false)}>
                Cancel
              </Button>
              <Button onClick={confirmRetype} className="btn-shine rounded-full bg-gradient-primary">
                <Lock className="mr-2 h-4 w-4" /> Post my words
              </Button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
