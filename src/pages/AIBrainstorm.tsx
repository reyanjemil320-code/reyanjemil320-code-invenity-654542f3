import { useEffect, useRef, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import {
  Brain, CheckCircle2, CircleDot, Copy, Lightbulb, Loader2, Lock, MessageSquare,
  PenLine, RotateCcw, ArrowRight, Send, ShieldCheck, Wrench,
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

const examples = [
  "I want to invent a device that helps elderly people remember medications",
  "I have an idea for a sustainable packaging solution",
  "I'm thinking about a smart home gadget for energy efficiency",
  "I want to create a tool that helps kids learn to code physically",
];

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
  const [input, setInput] = useState("");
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
  // Conversation mode under the report: the report is one shot, this keeps
  // the talk going. The history lives ONLY here in the page — every turn
  // sends the whole local list to the server, so nothing is stored there.
  const [chatTurns, setChatTurns] = useState<BrainstormChatTurn[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [chatBusy, setChatBusy] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);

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
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("keyup", onKey);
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
            The AI Brainstorm turns a raw idea into a full concept report — problem,
            solution, how it works, components, and your next steps. Sign in and shape yours.
          </p>
          <Button asChild className="mt-6 rounded-full bg-gradient-primary">
            <Link to="/auth">Sign in</Link>
          </Button>
        </Card>
      </div>
    );
  }

  const run = async (idea: string) => {
    if (loading) return;
    const text = idea.trim();
    if (text.length < 4) {
      toast.error("Describe your idea in a few words first.");
      return;
    }
    setLoading(true);
    try {
      const result = await brainstormIdea(text);
      setConcept(result.concept);
      setEngine(result.engine);
      setAiError(result.ai_error ?? null);
      // A fresh report starts a fresh conversation.
      setChatTurns([]);
      setChatError(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "The brainstorm engine did not respond.");
    } finally {
      setLoading(false);
    }
  };

  /* One conversational turn about the report. If the previous call failed,
   * the unanswered user message is still the last turn — re-sending the
   * history as-is IS the retry, so no duplicate gets appended. */
  const sendChat = async () => {
    if (chatBusy || !concept) return;
    const text = chatInput.trim();
    const turns = [...chatTurns];
    if (text) {
      turns.push({ role: "user", content: text.slice(0, 2000) });
      setChatTurns(turns);
      setChatInput("");
    }
    // Nothing to send: no new text, and the last turn is not an unanswered
    // user message waiting for a reply.
    if (!turns.length || turns[turns.length - 1].role !== "user") return;
    setChatBusy(true);
    setChatError(null);
    try {
      const res = await brainstormChat(concept, turns);
      setChatTurns([...turns, { role: "assistant", content: res.reply }]);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : "The assistant could not answer just now.");
    } finally {
      setChatBusy(false);
    }
  };
  const canSend =
    !chatBusy &&
    (chatInput.trim().length > 0 ||
      (chatTurns.length > 0 && chatTurns[chatTurns.length - 1].role === "user"));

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
   * breakdown stays on this page. */
  const openRetype = () => {
    setRetypeText("");
    setRetypeError(null);
    setRetypeOpen(true);
  };

  const confirmRetype = () => {
    if (!concept) return;
    const words = retypeText.trim();
    if (words.length < 30) {
      setRetypeError("Retype the concept in your own words — at least 30 characters.");
      return;
    }
    const draft = {
      title: concept.headline.slice(0, 120),
      description: words.slice(0, 3000),
      category: concept.category,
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
  // over the report so the concept cannot be carried away from the page.
  const guard = (e: React.SyntheticEvent) => {
    if (!isAdmin) e.preventDefault();
  };
  const watermarkOwner = user.username || user.displayName || "invenity";

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Navbar />
      <main className="relative flex-1 px-4 py-8 md:px-6 md:py-12">
        <div className="bg-gradient-mesh pointer-events-none absolute inset-0 opacity-40" />
        <div className="relative mx-auto max-w-3xl">
          <Card className="glass-strong mb-6 flex items-center gap-3 border-accent/30 p-4">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-accent/40 bg-accent/10">
              <Brain className="text-accent h-5 w-5" />
            </div>
            <div className="flex-1">
              <h2 className="gold-text font-semibold">AI Brainstorm</h2>
              <p className="text-xs text-muted-foreground">Your AI co-creator for invention ideas</p>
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
            <Card className="mb-6 border-border/60 p-3 text-xs text-muted-foreground">
              The built-in engine shapes ideas offline. To plug in a real model, set{" "}
              <code className="rounded bg-secondary/60 px-1 py-0.5 text-[11px]">HF_TOKEN</code>{" "}
              in the server environment — the wiring is documented in{" "}
              <span className="font-medium text-foreground">AI-SETUP.md</span> in the repo.
            </Card>
          )}

          {/* The honest model-status report — controller eyes only. Regular
              inventors get the draft either way, without the plumbing talk. */}
          {isAdmin && aiStatus?.configured && concept && !loading && engine === "template" && (
            <Card className="mb-6 border-warning/40 bg-warning/5 p-3 text-xs text-warning">
              <span className="font-semibold">Honest report:</span> your HF key is connected
              ({aiStatus.model}), but the model call failed just now
              {aiError ? <> — <span className="opacity-80">{aiError}</span></> : null}. This draft came
              from the built-in engine instead. Try again; if it keeps failing, check the key's
              "Make calls to Inference Providers" permission on Hugging Face.
            </Card>
          )}

          <div className="text-center">
            <div className="mx-auto mb-6 w-fit">
              <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-3xl border border-accent/40 bg-accent/10">
                <Brain className="text-accent h-10 w-10" />
              </div>
            </div>
            <h3 className="gradient-text mb-2 text-2xl font-bold md:text-3xl">What do you want to invent?</h3>
            <p className="mx-auto mb-8 max-w-md text-muted-foreground">
              Describe your idea and the brainstorm engine will shape it into a full concept —
              problem, solution, how it works, components, and your next steps.
            </p>

            <form
              onSubmit={(e) => { e.preventDefault(); void run(input); }}
              className="mx-auto flex max-w-2xl gap-2"
            >
              <Input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Describe your invention idea…"
                className="h-12 rounded-2xl border-accent/25 bg-card/70 backdrop-blur-md"
              />
              <Button type="submit" size="lg" className="rounded-2xl bg-gradient-primary px-6" disabled={loading}>
                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
              </Button>
            </form>

            <div className="mx-auto mt-6 grid max-w-2xl gap-3 md:grid-cols-2">
              {examples.map((ex) => (
                <Card
                  key={ex}
                  className="card-lift cursor-pointer p-4 text-left"
                  onClick={() => { setInput(ex); void run(ex); }}
                >
                  <Lightbulb className="text-accent mb-2 h-4 w-4" />
                  <p className="text-sm">{ex}</p>
                </Card>
              ))}
            </div>
          </div>

          {loading && (
            <Card className="glass-strong mt-10 flex items-center justify-center gap-3 p-10 text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin text-accent" />
              <span className="text-sm">Shaping your concept — problem, mechanism, components…</span>
            </Card>
          )}

          {concept && !loading && (
            <div
              ref={reportRef}
              className={cn(
                "ai-protected relative mt-10",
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
                        onClick={() => { setConcept(null); setInput(""); setAiError(null); setEngine(null); setChatTurns([]); setChatError(null); setChatInput(""); }}
                      >
                        <RotateCcw className="mr-2 h-4 w-4" /> Brainstorm another
                      </Button>
                    </div>
                  </div>
                </Card>
              </div>

              {/* Conversation mode: keep talking about the report in plain
                  talk. It lives inside the same protected surface as the
                  report, so the view-only shield covers it too, and the
                  history stays local — every turn ships the whole list to
                  the stateless endpoint. */}
              <div className="ai-report-body mt-6">
                <Card className="glass-strong card-lift overflow-hidden p-0">
                  <div className="border-b border-border/60 bg-gradient-hero p-5">
                    <div className="flex items-center gap-3">
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-accent/40 bg-accent/10">
                        <MessageSquare className="text-accent h-4 w-4" />
                      </div>
                      <div className="flex-1">
                        <h3 className="gold-text font-semibold">Keep talking about this concept</h3>
                        <p className="text-xs text-muted-foreground">
                          The assistant knows the report above — refine the pitch, redesign parts, cost it, plan the prototype.
                        </p>
                      </div>
                    </div>
                  </div>
                  <div
                    ref={chatScrollRef}
                    className="max-h-80 space-y-3 overflow-y-auto p-5"
                  >
                    {chatTurns.length === 0 && !chatBusy && !chatError && (
                      <div className="rounded-2xl border border-border/60 bg-secondary/40 p-4 text-sm leading-relaxed text-muted-foreground">
                        Ask anything about the report — "make the pitch punchier", "swap the
                        battery for a supercapacitor", "what would a first prototype cost?".
                        The conversation stays on this page and nothing about it is stored on
                        the server.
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
                      <div className="rounded-2xl border border-destructive/40 bg-destructive/10 p-3 text-xs leading-relaxed text-destructive">
                        {chatError} — send again to retry.
                      </div>
                    )}
                  </div>
                  <form
                    onSubmit={(e) => { e.preventDefault(); void sendChat(); }}
                    className="flex gap-2 border-t border-border/60 p-4"
                  >
                    <Input
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      placeholder="Ask about parts, costs, the prototype plan…"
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

      {/* Non-admin "post it as an idea" gate: the report can't be copied or
          screenshotted, so publishing asks for the concept in the
          inventor's own words. */}
      {retypeOpen && concept && (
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
              The brainstorm report is view-only — no copying, no screenshots. To post it as an
              idea, retype it in your own words below. Your words, your invention.
            </p>
            <Textarea
              value={retypeText}
              onChange={(e) => { setRetypeText(e.target.value); setRetypeError(null); }}
              onPaste={(e) => e.preventDefault()}
              placeholder="Retype the pitch, the problem and the solution in your own words…"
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
