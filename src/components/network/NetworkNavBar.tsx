import { NavLink } from "react-router-dom";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/useAuth";

/**
 * The Network nav bar - a compact, always-visible bar that navigates the
 * whole website from inside The Network: the network's own spaces plus the
 * main-site destinations. Works on every screen size (wraps on phones).
 */

const networkSpaces = [
  { to: "/network/feed", label: "Feed" },
  { to: "/network/explore", label: "Explore" },
  { to: "/network/spark", label: "Spark" },
  { to: "/network/inbox", label: "Inbox" },
  { to: "/network/profile", label: "My profile" },
];

const siteSpaces = [
  { to: "/", label: "Home", end: true },
  { to: "/browse", label: "Browse", end: false },
  { to: "/post", label: "Post idea", end: false },
  { to: "/ai-brainstorm", label: "AI brainstorm", end: false },
];

export function NetworkNavBar() {
  const { isAdmin } = useAuth();
  // The AI Brainstorm is admin-only — hide the shortcut for everyone else.
  const visibleSiteSpaces = siteSpaces.filter((s) => s.to !== "/ai-brainstorm" || isAdmin);
  return (
    <nav
      aria-label="Network navigation"
      className="sticky top-14 z-30 border-b border-border/60 bg-background/80 backdrop-blur-xl"
    >
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-1.5 px-4 py-2 md:px-6">
        <span className="mr-1 hidden items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-muted-foreground sm:inline-flex">
          Network
        </span>
        {networkSpaces.map(({ to, label }) => (
          <NavLink
            key={to}
            to={to}
            end
            className={({ isActive }) =>
              cn(
                "inline-flex items-center rounded-lg border px-3 py-1.5 text-xs font-semibold transition-smooth",
                isActive
                  ? "border-accent/60 bg-accent/15 text-accent"
                  : "border-border/60 text-foreground/75 hover:border-accent/40 hover:text-accent",
              )
            }
          >
            {label}
          </NavLink>
        ))}

        <span className="mx-2 hidden h-4 w-px bg-border/70 sm:block" aria-hidden="true" />

        <span className="mr-1 hidden items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-muted-foreground sm:inline-flex">
          Website
        </span>
        {visibleSiteSpaces.map(({ to, label, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              cn(
                "inline-flex items-center rounded-lg border px-3 py-1.5 text-xs font-semibold transition-smooth",
                isActive
                  ? "border-primary/50 bg-primary/10 text-primary"
                  : "border-border/60 text-foreground/75 hover:border-primary/40 hover:text-primary",
              )
            }
          >
            {label}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}

export { networkSpaces, siteSpaces };
export default NetworkNavBar;
