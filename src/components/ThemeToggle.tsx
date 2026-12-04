import { Moon } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Invenity lives in midnight mode permanently (forced in App.tsx), so the
 * old light/dark dropdown became a dead control - replaced with a calm
 * static moon that simply names the mood.
 */
export function ThemeToggle() {
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label="Midnight mode"
      title="Invenity lives in midnight mode"
      data-cursor="Midnight mode"
      className="text-foreground/75 transition-smooth hover:text-accent"
    >
      <Moon className="h-5 w-5" />
    </Button>
  );
}
