import { createContext, useContext, useEffect, useState } from "react";

type Theme = "dark" | "light" | "system";

type ThemeProviderState = {
  theme: Theme;
  resolvedTheme: "dark" | "light";
  setTheme: (theme: Theme) => void;
};

const ThemeProviderContext = createContext<ThemeProviderState | undefined>(undefined);

export function ThemeProvider({
  children,
  defaultTheme = "system",
  storageKey = "invenity-theme",
  forcedTheme,
}: {
  children: React.ReactNode;
  defaultTheme?: Theme;
  storageKey?: string;
  /** When set, this theme is applied no matter what - localStorage,
   * OS preference and toggle clicks can no longer change it. Invenity
   * lives in midnight mode permanently (per site owner). */
  forcedTheme?: Theme;
}) {
  const [theme, setThemeState] = useState<Theme>(() => {
    if (forcedTheme) return forcedTheme;
    if (typeof window === "undefined") return defaultTheme;
    try {
      const stored = localStorage.getItem(storageKey);
      if (stored === "dark" || stored === "light" || stored === "system") return stored;
    } catch {
      // Storage can be unavailable in private or restricted browsing contexts.
    }
    return defaultTheme;
  });

  const [resolvedTheme, setResolvedTheme] = useState<"dark" | "light">(
    forcedTheme === "light" ? "light" : "dark",
  );

  useEffect(() => {
    const root = window.document.documentElement;
    const apply = (mode: "dark" | "light") => {
      root.classList.remove("light", "dark");
      root.classList.add(mode);
      setResolvedTheme(mode);
    };

    if (forcedTheme) {
      apply(forcedTheme === "light" ? "light" : "dark");
      return;
    }

    if (theme === "system") {
      const mq = window.matchMedia("(prefers-color-scheme: dark)");
      apply(mq.matches ? "dark" : "light");
      const listener = (e: MediaQueryListEvent) => apply(e.matches ? "dark" : "light");
      mq.addEventListener("change", listener);
      return () => mq.removeEventListener("change", listener);
    }
    apply(theme);
  }, [theme, forcedTheme]);

  const setTheme = (t: Theme) => {
    try {
      localStorage.setItem(storageKey, t);
    } catch {
      // The in-memory theme still works when storage is unavailable.
    }
    setThemeState(t);
  };

  return (
    <ThemeProviderContext.Provider value={{ theme, resolvedTheme, setTheme }}>
      {children}
    </ThemeProviderContext.Provider>
  );
}

export const useTheme = () => {
  const ctx = useContext(ThemeProviderContext);
  if (!ctx) throw new Error("useTheme must be used within ThemeProvider");
  return ctx;
};
