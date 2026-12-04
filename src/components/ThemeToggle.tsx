import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTheme } from "@/components/theme-provider";

/**
 * The light/dark switch. Dark (midnight) is the home mood and the default;
 * flipping it lights the whole site up in warm ivory. The bulb emblem in
 * the hero toggles the same way, for anyone who finds the switch first.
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
      className="text-foreground/75 transition-smooth hover:text-accent"
    >
      {isDark ? <Moon className="h-5 w-5" /> : <Sun className="h-5 w-5" />}
    </Button>
  );
}
