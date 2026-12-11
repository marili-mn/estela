import { z } from "zod";

// Reference exchange rates (data/fx-rates.json), used only to show a visa requirement in US
// dollars next to its official currency. They never decide a Pass: the on-chain rules are in
// tUSD. Every rate names its official source and date. No Node-only dependencies.

const currency = z.string().regex(/^[A-Z]{3}$/, "a three-letter ISO 4217 code");
const rate = z.number().positive().finite();

export const fxFileSchema = z
  .object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    note: z.string().min(1),
    sources: z
      .array(
        z.object({
          title: z.string().min(1),
          publisher: z.string().min(1),
          url: z.string().refine((u) => u.startsWith("https://"), "sources must be https"),
          covers: z.array(currency).min(1),
        }),
      )
      .min(1),
    /** European Central Bank reference rates: units of the currency for 1 EUR. */
    perEur: z.record(currency, rate),
    /** Currencies outside the ECB list: units of the currency for 1 USD. */
    perUsd: z.record(currency, rate),
  })
  .superRefine((file, ctx) => {
    if (file.perEur.USD === undefined) ctx.addIssue({ code: "custom", message: "perEur must include USD" });
    const covered = new Set(file.sources.flatMap((s) => s.covers));
    for (const code of [...Object.keys(file.perEur), ...Object.keys(file.perUsd)]) {
      if (!covered.has(code)) ctx.addIssue({ code: "custom", message: `${code} has no source` });
    }
  });

export type FxRates = z.infer<typeof fxFileSchema>;

/** Validate the contents of data/fx-rates.json. Throws a readable error if it is wrong. */
export function parseFxRates(json: unknown): FxRates {
  const result = fxFileSchema.safeParse(json);
  if (!result.success) {
    throw new Error(`data/fx-rates.json is not valid: ${result.error.issues.map((i) => i.message).join("; ")}`);
  }
  return result.data;
}

/** A rate older than this is flagged: the market can move enough to make an honest figure look wrong. */
export const MAX_FX_AGE_DAYS = 7;

/** Whole days between the table's date and `nowMs`. */
export function fxAgeDays(fx: FxRates, nowMs: number): number {
  return Math.max(0, Math.floor((nowMs - Date.parse(`${fx.date}T00:00:00Z`)) / 86_400_000));
}

/**
 * The exact rates behind a conversion of `code` to dollars, so anyone can redo the sum later
 * without the source page: "1 EUR = 1.6561 AUD = 1.082 USD", or "1 USD = 3530.93 COP".
 */
export function fxRateText(code: string, fx: FxRates): string | null {
  if (code === "USD") return null;
  const perUsd = fx.perUsd[code];
  if (perUsd !== undefined) return `1 USD = ${perUsd} ${code}`;
  const usd = fx.perEur.USD;
  if (usd === undefined) return null;
  if (code === "EUR") return `1 EUR = ${usd} USD`;
  const perEur = fx.perEur[code];
  return perEur === undefined ? null : `1 EUR = ${perEur} ${code} = ${usd} USD`;
}

/** Who publishes the rate used for `code` (the euro goes through the ECB's dollar rate). */
export function fxSourceFor(code: string, fx: FxRates): FxRates["sources"][number] | null {
  const looked = code === "EUR" ? "USD" : code;
  return fx.sources.find((s) => s.covers.includes(looked)) ?? null;
}

/** `amount` of `code` in US dollars at the table's rate, or null when it has no rate for it. */
export function toUsd(amount: number, code: string, fx: FxRates): number | null {
  if (code === "USD") return amount;
  const perUsd = fx.perUsd[code];
  if (perUsd !== undefined) return amount / perUsd;
  const usdPerEur = fx.perEur.USD;
  if (usdPerEur === undefined) return null;
  if (code === "EUR") return amount * usdPerEur;
  const perEur = fx.perEur[code];
  return perEur === undefined ? null : (amount / perEur) * usdPerEur;
}
