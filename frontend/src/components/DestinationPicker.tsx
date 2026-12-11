"use client";

import type { Destination } from "estela-off-chain";
import { useMemo, useState } from "react";

import { useI18n } from "@/lib/i18n";

import { Flag } from "./Flag";
import { SearchIcon } from "./Icons";
import { Sheet } from "./Sheet";

/** Choose where you are going: countries with their flags, then the visa that fits the trip. */
export function DestinationPicker({
  destinations,
  passReady,
  current,
  onPick,
  onClose,
}: {
  destinations: Destination[];
  passReady: readonly string[];
  current: string | null;
  onPick: (id: string) => void;
  onClose: () => void;
}) {
  const { t, f } = useI18n();
  const [query, setQuery] = useState("");

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const byCountry = new Map<string, Destination[]>();
    for (const d of destinations) {
      // Search matches the country in the interface language and in English.
      const name = f.country(d.iso2, d.country);
      if (q && !`${name} ${d.country} ${d.visa.name} ${d.visa.officialName} ${d.visa.category}`.toLowerCase().includes(q)) continue;
      byCountry.set(name, [...(byCountry.get(name) ?? []), d]);
    }
    // Countries with a Pass-ready route first, then alphabetical.
    return [...byCountry.entries()].sort(([a, da], [b, db]) => {
      const ra = da.some((d) => passReady.includes(d.id)) ? 0 : 1;
      const rb = db.some((d) => passReady.includes(d.id)) ? 0 : 1;
      return ra - rb || a.localeCompare(b);
    });
  }, [destinations, passReady, query, f]);

  return (
    <Sheet title={t("picker.title")} onClose={onClose}>
      <label className="search">
        <SearchIcon />
        <input className="input" placeholder={t("picker.search")} value={query} onChange={(e) => setQuery(e.target.value)} aria-label={t("picker.search")} />
      </label>
      <div className="picker">
        {groups.length === 0 && <p className="muted">{t("picker.none", { q: query })}</p>}
        {groups.map(([country, items]) => (
          <section key={country} className="picker-country">
            <h3>
              <Flag iso2={items[0]!.iso2} size={18} />
              {country}
            </h3>
            {items.map((d) => (
              <button
                key={d.id}
                className="picker-item"
                aria-pressed={d.id === current}
                onClick={() => {
                  onPick(d.id);
                  onClose();
                }}
              >
                <span>{d.visa.name}</span>
                {passReady.includes(d.id) ? <span className="tag ok">{t("picker.ready")}</span> : <span className="tag">{t("picker.plan")}</span>}
              </button>
            ))}
          </section>
        ))}
      </div>
      <p className="hint">{t("picker.note")}</p>
    </Sheet>
  );
}
