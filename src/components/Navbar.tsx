import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Menu, X, LogOut, User, Shield, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LogoConstellation } from "./LogoConstellation";
import { ThemeToggle } from "./ThemeToggle";
import { useAuth } from "@/hooks/useAuth";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { NotificationsBell } from "./NotificationsBell";
import { toast } from "sonner";

/** Share the site outside the app: native share sheet when the device has
 * one (phones), clipboard fallback on desktop. */
async function inviteFriends() {
  const url = "https://invenity.vercel.app/";
  const text = "Join me on INVENITY — the network where inventors share ideas, demos and real builds.";
  const nav: Navigator | undefined = typeof navigator !== "undefined" ? navigator : undefined;
  try {
    if (nav && "share" in nav) {
      await nav.share({ title: "INVENITY", text, url });
      return;
    }
    if (!nav?.clipboard?.writeText) {
      throw new Error("Clipboard access is unavailable");
    }
    await nav.clipboard.writeText(`${text} ${url}`);
    toast.success("Invite link copied — paste it anywhere to bring inventors in.");
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") return; // dismissed sheet
    toast.error("Could not open the invite sheet — copy " + url + " manually.");
  }
}

const navLinks = [
  { label: "Home", path: "/" },
  { label: "Browse", path: "/browse" },
  { label: "Network", path: "/network" },
  { label: "Invention Arena", path: "/spark-arena" },
  { label: "AI Brainstorm", path: "/ai-brainstorm" },
];

export function Navbar() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const { user, isAdmin, signOut } = useAuth();

  // The AI Brainstorm is open to every signed-in inventor again — the link
  // shows for everyone; guests hitting the page get the sign-in panel.
  const visibleLinks = navLinks;

  // Auto-close mobile menu on route change
  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  // Glass intensifies as you scroll — the bar feels alive
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const isActive = (path: string) =>
    path === "/" ? location.pathname === "/" : location.pathname.startsWith(path);

  // Hide top navigation links inside the Network section — SideRail/BottomNav cover that.
  const inNetwork = location.pathname.startsWith("/network");

  return (
    <header
      className={`sticky top-0 z-50 w-full border-b transition-all duration-500 ${
        scrolled
          ? "border-accent/20 bg-background/85 backdrop-blur-2xl shadow-[0_8px_40px_-16px_hsl(0_0%_0%/0.6)]"
          : "border-border/40 bg-background/60 backdrop-blur-xl"
      }`}
    >
      {/* faint gold hairline on top */}
      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-accent/40 to-transparent" />
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 md:px-6">
        <LogoConstellation />

        <nav className="hidden items-center gap-1 md:flex">
          {!inNetwork && visibleLinks.map((link) => (
            <Link
              key={link.path}
              to={link.path}
              className={`rounded-full px-3.5 py-2 text-sm font-medium transition-smooth ${
                isActive(link.path)
                  ? "bg-gradient-primary text-white shadow-[0_6px_20px_-6px_hsl(var(--primary)/0.6)]"
                  : "text-foreground/70 hover:bg-secondary hover:text-foreground"
              }`}
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          {user && <NotificationsBell />}
          <Button
            variant="ghost"
            size="sm"
            className="hidden rounded-full text-accent hover:bg-accent/10 hover:text-accent lg:inline-flex"
            onClick={() => void inviteFriends()}
            data-cursor="Invite inventors"
          >
            <UserPlus className="mr-1.5 h-4 w-4" /> Invite
          </Button>
          <ThemeToggle />
          {user ? (
            <>
              <Button asChild size="sm" className="hidden rounded-full md:inline-flex">
                <Link to="/post">
                  Post Idea
                </Link>
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" className="rounded-full">
                    <Avatar className="h-8 w-8 ring-2 ring-accent/50 transition-smooth hover:ring-accent">
                      {user.avatar_url && <AvatarImage src={user.avatar_url} alt={(user.displayName || user.email)} />}
                      <AvatarFallback className="bg-primary/15 text-xs font-bold text-primary">
                        {(user.displayName || user.email || "?").charAt(0).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56 z-[60] glass-strong">
                  <DropdownMenuItem asChild>
                    <Link to="/network/profile" className="cursor-pointer">
                      <User className="mr-2 h-4 w-4" /> My Profile
                    </Link>
                  </DropdownMenuItem>
                  {isAdmin && (
                    <DropdownMenuItem asChild>
                      <Link to="/admin" className="cursor-pointer">
                        <Shield className="mr-2 h-4 w-4" /> Admin
                      </Link>
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={signOut} className="cursor-pointer">
                    <LogOut className="mr-2 h-4 w-4" /> Sign out
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          ) : (
            <Button asChild size="sm" className="btn-shine rounded-full glow-shadow">
              <Link to="/auth">Sign In</Link>
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon"
            className="md:hidden"
            onClick={() => setMobileOpen(!mobileOpen)}
            aria-label="Menu"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </Button>
        </div>
      </div>

      {/* One tap to your profile: a small account chip right under the bar,
          on every page (the network section has its own rails, and the
          profile page itself doesn't need a button to itself). Hidden while
          the mobile menu is open so it never overlaps it. */}
      {user && !inNetwork && !mobileOpen && location.pathname !== "/network/profile" && (
        <Link
          to="/network/profile"
          aria-label="Your account — go to your profile"
          className="absolute right-3 top-full z-40 mt-2 flex items-center gap-1.5 rounded-full border border-accent/30 bg-background/85 py-1 pl-1.5 pr-1.5 shadow-[0_10px_30px_-12px_hsl(0_0%_0%/0.6)] backdrop-blur-xl transition-smooth hover:border-accent/60 sm:pr-3"
        >
          <Avatar className="h-7 w-7 ring-1 ring-accent/50">
            {user.avatar_url && <AvatarImage src={user.avatar_url} alt={(user.displayName || user.email)} />}
            <AvatarFallback className="bg-primary/15 text-[10px] font-bold text-primary">
              {(user.displayName || user.email || "?").charAt(0).toUpperCase()}
            </AvatarFallback>
          </Avatar>
          <span className="hidden pr-1 text-xs font-semibold sm:inline">Account</span>
        </Link>
      )}

      {mobileOpen && !inNetwork && (
        <div className="border-t border-accent/15 bg-background/95 backdrop-blur-2xl md:hidden animate-fade-in">
          <nav className="flex flex-col gap-1 p-4">
            {visibleLinks.map((link) => (
              <Link
                key={link.path}
                to={link.path}
                className={`rounded-xl px-4 py-3 text-sm font-medium transition-smooth ${
                  isActive(link.path)
                    ? "bg-gradient-primary text-white"
                    : "hover:bg-secondary"
                }`}
              >
                {link.label}
              </Link>
            ))}
            {user ? (
              <Link
                to="/post"
                className="rounded-xl bg-gradient-gold px-4 py-3 text-sm font-semibold text-[hsl(228_60%_6%)]"
              >
                + Post Idea
              </Link>
            ) : (
              <Link
                to="/auth"
                className="rounded-xl bg-gradient-primary px-4 py-3 text-sm font-semibold text-white"
              >
                Sign In
              </Link>
            )}
            <button
              type="button"
              onClick={() => void inviteFriends()}
              className="flex items-center gap-2 rounded-xl border border-accent/40 px-4 py-3 text-sm font-semibold text-accent"
            >
              <UserPlus className="h-4 w-4" /> Invite a friend to INVENITY
            </button>
          </nav>
        </div>
      )}
    </header>
  );
}

export default Navbar;
