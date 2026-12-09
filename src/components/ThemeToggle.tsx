import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTheme } from "@/components/theme-provider";

/**
 * The light/dark switch. Dark (midnight) is the home mood and the default;
 * flipping it lights the whole site up in warm ivory. The bulb emblem in
 * the hero toggles the same way, for anyone who finds the switch first.
 *
 * Hover note: ghost buttons get `hover:bg-accent` from the variant - pair
 * it with a TRANSLUCENT background here, never a solid one, or the gold
 * icon sits on a solid gold square and the switch looks broken.
 */
export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const isDark = resolvedTheme === "dark";

  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
      title={isDark ? "Light the lamp (light mode)" : "Back to midnight (dark mode)"}
      data-cursor={isDark ? "Lights on" : "Lights off"}
      onClick={() => setTheme(isDark ? "light" : "dark")}
      className="text-foreground/75 transition-smooth hover:bg-accent/15 hover:text-accent"
    >
      {isDark ? <Moon className="h-5 w-5" /> : <Sun className="h-5 w-5" />}
    </Button>
  );
}
