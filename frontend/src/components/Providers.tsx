"use client";

import type { ReactNode } from "react";

import { I18nProvider } from "@/lib/i18n";
import { ThemeProvider } from "@/lib/theme";

/** App-wide preferences: language and appearance. Used by every page, public ones included. */
export function Providers({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider>
      <I18nProvider>{children}</I18nProvider>
    </ThemeProvider>
  );
}
