import { NavLink, Link } from "react-router-dom";
import {
  Compass,
  Home,
  Inbox,
  Lightbulb,
  PlusCircle,
  Sparkles,
  User,
  Zap,
} from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * The Network nav bar - a compact, always-visible pill bar that navigates the
 * whole website from inside The Network: the network's own spaces plus the
 * main-site destinations. Works on every screen size (wraps on phones).
 */

const networkSpaces = [
  { to: "/network/feed", label: "Feed", icon: Home },
  { to: "/network/explore", label: "Explore", icon: Compass },
  { to: "/network/spark", label: "Spark", icon: Zap },
  { to: "/network/inbox", label: "Inbox", icon: Inbox },
  { to: "/network/profile", label: "My profile", icon: User },
];

const siteSpaces = [
  { to: "/", label: "Home", icon: Home, end: true },
  { to: "/browse", label: "Browse", icon: Lightbulb, end: false },
  { to: "/post", label: "Post idea", icon: PlusCircle, end: false },
  { to: "/ai-brainstorm", label: "AI brainstorm", icon: Sparkles, end: false },
];

export function NetworkNavBar() {
  return (
    <nav
      aria-label="Network navigation"
      className="sticky top-16 z-30 border-b border-border/60 bg-background/80 backdrop-blur-xl"
    >
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-2 px-4 py-2.5 md:px-6">
        <span className="mr-1 hidden items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-muted-foreground sm:inline-flex">
          Network
        </span>
        {networkSpaces.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end
            className={({ isActive }) =>
              cn(
                "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-smooth",
                isActive
                  ? "border-accent/60 bg-accent/15 text-accent glow-gold"
                  : "border-border/60 text-foreground/75 hover:border-accent/40 hover:text-accent",
              )
            }
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
          </NavLink>
        ))}

        <span className="mx-2 hidden h-4 w-px bg-border/70 sm:block" aria-hidden="true" />

        <span className="mr-1 hidden items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-muted-foreground sm:inline-flex">
          Website
        </span>
        {siteSpaces.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              cn(
                "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-smooth",
                isActive
                  ? "border-primary/50 bg-primary/10 text-primary"
                  : "border-border/60 text-foreground/75 hover:border-primary/40 hover:text-primary",
              )
            }
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}

export { networkSpaces, siteSpaces };
export default NetworkNavBar;
