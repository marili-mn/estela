"use client";

import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from "react";

// Light, dark or whatever the device prefers. The choice is applied before the first paint by
// THEME_SCRIPT (see app/layout.tsx), so the page never flashes the wrong colors.

export type ThemeChoice = "system" | "light" | "dark";
const STORAGE = "estela:theme";

/** Runs in <head> before React: sets data-theme from the saved choice, if any. */
export const THEME_SCRIPT = `try{var t=localStorage.getItem("${STORAGE}");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`;

type Theme = { theme: ThemeChoice; setTheme: (t: ThemeChoice) => void };
const Ctx = createContext<Theme | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeChoice>("system");

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE);
      if (saved === "light" || saved === "dark") setThemeState(saved);
    } catch {
      // keep following the device
    }
  }, []);

  const setTheme = useCallback((next: ThemeChoice) => {
    setThemeState(next);
    const root = document.documentElement;
    if (next === "system") delete root.dataset.theme;
    else root.dataset.theme = next;
    try {
      if (next === "system") localStorage.removeItem(STORAGE);
      else localStorage.setItem(STORAGE, next);
    } catch {
      // the choice lasts for this visit only
    }
  }, []);

  return <Ctx.Provider value={{ theme, setTheme }}>{children}</Ctx.Provider>;
}

export function useTheme(): Theme {
  const value = useContext(Ctx);
  if (value === null) throw new Error("useTheme must be used inside <ThemeProvider>");
  return value;
}
