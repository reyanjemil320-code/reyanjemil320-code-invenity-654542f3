import { Link } from "react-router-dom";
import { LogoConstellation } from "./LogoConstellation";
import { Instagram } from "lucide-react";

/* TikTok has no icon in lucide-react, so the glyph ships inline — the same
 * note shape the real app uses, drawn in one path. */
function TikTokIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
      <path d="M19.59 6.69a4.83 4.83 0 0 1-3.57-1.55A4.87 4.87 0 0 1 14.5 1.5h-3.1v12.4a2.92 2.92 0 1 1-2.92-2.92c.3 0 .6.05.87.13V7.9a6.02 6.02 0 1 0 5.05 5.94V8.7a7.9 7.9 0 0 0 4.6 1.47V7.07c-.33.02-.66.03-1 .03-.44 0-.88-.03-1.31-.1z" />
      <path d="M9.15 2.81a3.27 3.27 0 0 1-.06.62c-.01.07-.02.14-.04.21a3.26 3.26 0 0 1-.08.3 3.4 3.4 0 0 1-.1.3c-.02.05-.04.1-.06.15a3.24 3.24 0 0 1-.63.94l-.02.02a3.3 3.3 0 0 1-.47.41c-.05.04-.11.07-.16.11a3.31 3.31 0 0 1-.49.29c-.06.03-.11.05-.17.08a3.28 3.28 0 0 1-.54.2c-.04.01-.08.03-.12.04a3.28 3.28 0 0 1-.86.12v3.1a6.02 6.02 0 0 0 6.02 6.02V5.91a3.27 3.27 0 0 1-3.1-3.1z" opacity="0" />
    </svg>
  );
}

export function Footer() {
  return (
    <footer className="relative mt-auto border-t border-accent/15 bg-background">
      <div className="divider-gold" />
      <div className="mx-auto max-w-7xl px-4 py-12 md:px-6">
        <div className="grid gap-10 md:grid-cols-4">
          <div>
            <LogoConstellation />
            <p className="mt-4 max-w-xs text-sm text-muted-foreground">
              The home for inventors. Share ideas, find collaborators, and bring breakthroughs to life.
            </p>
            <p className="mt-3 text-xs italic gold-text">Invent. Connect. Inspire.</p>
          </div>
          <div>
            <h4 className="mb-3 text-sm font-semibold uppercase tracking-wider">Platform</h4>
            <ul className="space-y-2.5 text-sm text-muted-foreground">
              <li><Link to="/browse" className="link-gold hover:text-accent">Browse Inventions</Link></li>
              <li><Link to="/network" className="link-gold hover:text-accent">The Network</Link></li>
              <li><Link to="/spark-arena" className="link-gold hover:text-accent">Invention Arena</Link></li>
              {/* AI brainstorm is open to every signed-in inventor again —
                  guests hitting the page get the sign-in panel. */}
              <li><Link to="/ai-brainstorm" className="link-gold hover:text-accent">AI Brainstorm</Link></li>
            </ul>
          </div>
          <div>
            <h4 className="mb-3 text-sm font-semibold uppercase tracking-wider">Get started</h4>
            <ul className="space-y-2.5 text-sm text-muted-foreground">
              <li><Link to="/auth" className="link-gold hover:text-accent">Create account</Link></li>
              <li><Link to="/post" className="link-gold hover:text-accent">Post an idea</Link></li>
            </ul>
          </div>
          <div>
            <h4 className="mb-3 text-sm font-semibold uppercase tracking-wider">Connect</h4>
            <div className="flex gap-3">
              {[
                // Live destinations — swap the handles for the final ones once
                // those accounts are provisioned (single source of truth).
                { icon: Instagram, label: "Instagram", href: "https://www.instagram.com/invenity" },
                { icon: TikTokIcon, label: "TikTok", href: "https://www.tiktok.com/@invenity" },
              ].map(({ icon: Icon, label, href }) => (
                <a
                  key={label}
                  href={href}
                  aria-label={label}
                  {...(href.startsWith("http")
                    ? { target: "_blank", rel: "noopener noreferrer" }
                    : {})}
                  className="rounded-full border border-border/60 p-2.5 text-muted-foreground transition-smooth hover:border-accent/60 hover:text-accent hover:glow-gold"
                >
                  <Icon className="h-4 w-4" />
                </a>
              ))}
            </div>
          </div>
        </div>
        <div className="mt-10 border-t border-border/40 pt-6 text-center text-xs text-muted-foreground">
          © {new Date().getFullYear()} <span className="font-semibold gold-text">Invenity</span>. All rights reserved.
        </div>
      </div>
    </footer>
  );
}

export default Footer;
