import { Component, type ErrorInfo, type ReactNode } from "react";
import { Button } from "@/components/ui/button";

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

/**
 * Root crash net. A render crash used to unmount the whole app and leave a
 * blank white page; now the rest of the screen survives with an honest
 * recovery card. Router links are intentionally avoided here — the boundary
 * may catch router-context errors, so recovery uses plain navigation.
 */
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Keep the evidence in the console for bug reports.
    console.error("Invenity render crash:", error, info.componentStack);
  }

  private reset = () => {
    this.setState({ error: null });
  };

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    return (
      <div className="fixed inset-0 z-[200] flex items-center justify-center bg-background p-4">
        <div className="glass-strong elegant-shadow w-full max-w-md rounded-2xl border border-border/60 p-8 text-center">
          <svg viewBox="0 0 48 64" className="mx-auto mb-4 h-14 w-auto opacity-90" aria-hidden="true">
            <defs>
              <linearGradient id="eb-gold" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#FFE9A8" /><stop offset="45%" stopColor="#F5C542" /><stop offset="100%" stopColor="#C9962A" />
              </linearGradient>
            </defs>
            <path d="M24 6 C33.4 6 41 13.6 41 23 C41 29.2 37.6 33.4 34.4 36.8 C32.6 38.7 31.5 40.3 31.5 42 L16.5 42 C16.5 40.3 15.4 38.7 13.6 36.8 C10.4 33.4 7 29.2 7 23 C7 13.6 14.6 6 24 6 Z" fill="none" stroke="url(#eb-gold)" strokeWidth="2.2" strokeLinejoin="round" />
            <g stroke="url(#eb-gold)" strokeWidth="1.8" strokeLinecap="round">
              <line x1="15.5" y1="45.5" x2="32.5" y2="45.5" /><line x1="16.5" y1="49" x2="31.5" y2="49" /><line x1="18" y1="52.5" x2="30" y2="52.5" />
            </g>
            <path d="M21.5 55.5 L26.5 55.5 L25.2 59 L22.8 59 Z" fill="url(#eb-gold)" />
          </svg>
          <h1 className="text-xl font-bold gradient-text">This screen hit a snag</h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            Something on this page crashed — the rest of Invenity is untouched. Reload the
            screen, or head back to the home page and continue where you left off.
          </p>
          {error.message && (
            <p className="mt-3 break-words rounded-lg border border-border/50 bg-secondary/40 px-3 py-2 text-left text-[11px] leading-relaxed text-muted-foreground">
              {error.message}
            </p>
          )}
          <div className="mt-5 flex justify-center gap-3">
            <Button variant="outline" size="sm" className="rounded-full" onClick={this.reset}>
              Try again
            </Button>
            <Button size="sm" className="rounded-full" onClick={() => window.location.assign("/")}>
              Go to the home page
            </Button>
          </div>
        </div>
      </div>
    );
  }
}
