import { useEffect, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import {
  Brain, CheckCircle2, CircleDot, Copy, Lightbulb, Loader2, RotateCcw,
  ArrowRight, Wrench,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { Logo } from "@/components/Logo";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { brainstormIdea, fetchAiStatus, type BrainstormConcept } from "@/lib/api";
import { toast } from "sonner";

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

export default function AIBrainstorm() {
  const navigate = useNavigate();
  const { isAdmin, loading: authLoading } = useAuth();
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [concept, setConcept] = useState<BrainstormConcept | null>(null);
  const [engine, setEngine] = useState<"ai" | "template">("template");
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiStatus, setAiStatus] = useState<{ configured: boolean; provider: string; model: string } | null>(null);

  useEffect(() => {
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
  }, []);

  // Admin-only gate: the AI Brainstorm report is the controller's tool.
  // Deliberately placed AFTER every hook so React's hook order stays stable.
  // While the session is being checked we show a quiet spinner (no flash of
  // the denial), and anyone else gets a clean "admins only" panel — the
  // endpoint itself 403s too, so this is convenience, not the enforcement.
  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="text-accent h-6 w-6 animate-spin" />
      </div>
    );
  }
  if (!isAdmin) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4">
        <div className="bg-gradient-mesh pointer-events-none absolute inset-0" />
        <Card className="glass-strong elegant-shadow relative w-full max-w-md border-accent/30 p-8 text-center">
          <div className="flex justify-center">
            <Logo showText={false} size="lg" />
          </div>
          <h1 className="gradient-text mt-4 text-2xl font-bold">Admins only</h1>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
            The AI Brainstorm is the site controller's workshop — it shapes raw ideas
            into full concept reports and is not part of the public inventor experience.
            Everything else stays open: browse inventions, post yours, and meet the network.
          </p>
          <Button asChild className="mt-6 rounded-full bg-gradient-primary">
            <Link to="/">Back to the home page</Link>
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
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "The brainstorm engine did not respond.");
    } finally {
      setLoading(false);
    }
  };

  /** Hand the whole concept to the post form: it prefills everything,
   * the inventor only adds pictures/details, and the published idea
n   * carries the "AI brainstormed" badge automatically. */
  const postAsIdea = () => {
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
            {aiStatus && (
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
            <Card className="glass-strong card-lift mt-10 overflow-hidden p-0">
              <div className="border-b border-border/60 bg-gradient-hero p-6 md:p-8">
                <div className="flex flex-wrap items-center gap-3">
                  <Badge variant="outline" className="border-accent/40 text-accent">
                    {CATEGORY_LABEL[concept.category] ?? concept.category}
                  </Badge>
                  <Badge variant="outline" className="border-border/60 text-muted-foreground">Brainstorm draft</Badge>
                  <Badge
                    variant="outline"
                    className={engine === "ai" ? "border-accent/40 text-accent" : "border-border/60 text-muted-foreground"}
                  >
                    {engine === "ai" ? "AI engine" : "Built-in engine"}
                  </Badge>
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
                  <Button onClick={postAsIdea} className="btn-shine rounded-full bg-gradient-primary">
                    <Lightbulb className="mr-2 h-4 w-4" /> Post it as an idea
                  </Button>
                  <Button onClick={copy} variant="outline" className="rounded-full border-accent/40 hover:border-accent hover:text-accent">
                    <Copy className="mr-2 h-4 w-4" /> Copy the concept
                  </Button>
                  <Button
                    variant="outline"
                    className="rounded-full"
                    onClick={() => { setConcept(null); setInput(""); setAiError(null); }}
                  >
                    <RotateCcw className="mr-2 h-4 w-4" /> Brainstorm another
                  </Button>
                </div>
              </div>
            </Card>
          )}
        </div>
      </main>
      <Footer />
    </div>
  );
}
