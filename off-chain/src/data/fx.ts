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
