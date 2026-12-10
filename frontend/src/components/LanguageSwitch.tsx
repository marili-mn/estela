"use client";

import { LANGS, useI18n } from "@/lib/i18n";

/** EN / ES / PT, as a compact segmented control. */
export function LanguageSwitch({ compact = false }: { compact?: boolean }) {
  const { lang, setLang } = useI18n();
  return (
    <div className={compact ? "segmented compact" : "segmented"} role="group" aria-label="Language">
      {LANGS.map((l) => (
        <button key={l.id} aria-pressed={lang === l.id} onClick={() => setLang(l.id)} lang={l.id}>
          {compact ? l.id.toUpperCase() : l.label}
        </button>
      ))}
    </div>
  );
}
