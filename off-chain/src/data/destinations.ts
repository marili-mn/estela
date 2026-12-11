import { z } from "zod";

// Destination rules shown by the product (data/destinations.json). Every record carries
// its official source and the date it was verified. The file is validated against this
// schema on load: a broken or hand-edited file must fail loudly, never produce a wrong
// "Cleared". This module has no Node-only dependencies, so a frontend can use it too.

const https = (value: string) => value.startsWith("https://");

export const sourceSchema = z.object({
  title: z.string().min(1),
  url: z.string().url().refine(https, "Official sources must use https"),
  publisher: z.string().min(1),
});

export const requirementTypeSchema = z.enum([
  "savings",
  "monthly_income",
  "annual_income",
  "blocked_account",
  "per_day",
  "none",
  "case_by_case",
]);

export const requirementSchema = z
  .object({
    type: requirementTypeSchema,
    /** Amount in `currency`, or null when there is no fixed amount or it is unverified. */
    amount: z.number().positive().nullable(),
    currency: z.string().regex(/^[A-Z]{3}$/).nullable(),
    period: z.enum(["total", "month", "year", "day"]).nullable(),
    /** How many months a monthly savings amount must cover, when the source caps it (default 12). */
    fundedMonths: z.number().int().min(1).max(24).optional(),
    basis: z.string(),
    seasoningDays: z.number().int().positive().nullable(),
    statementMonths: z.number().int().positive().nullable(),
    evidenceAccepted: z.array(z.string()),
    cryptoPosition: z.enum(["not_mentioned", "excluded", "accepted_with_conditions"]),
    quote: z.string(),
  })
  .refine((r) => r.amount === null || r.currency !== null, {
    message: "A requirement with an amount needs a currency",
  })
  .refine((r) => r.type !== "none" || r.amount === null, {
    message: "A route with no requirement cannot have an amount",
  });

export const destinationSchema = z
  .object({
    id: z.string().regex(/^[a-z]{2}-[a-z0-9-]+$/),
    country: z.string().min(1),
    iso2: z.string().regex(/^[A-Z]{2}$/),
    nato: z.boolean(),
    bloc: z.array(z.string()),
    visa: z.object({
      name: z.string().min(1),
      officialName: z.string(),
      category: z.string().min(1),
    }),
    argentinaNotes: z.string(),
    requirement: requirementSchema,
    sources: z.array(sourceSchema).min(1, "Every record needs an official source"),
    verifiedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    confidence: z.enum(["high", "medium", "low"]),
    unverified: z.boolean(),
    notes: z.string(),
    /** Conditions that are not money (degree, language, age, quota), each from the record's sources. */
    eligibility: z.array(z.string().min(1)).optional(),
  })
  .refine((d) => d.id.startsWith(d.iso2.toLowerCase() + "-"), {
    message: "The id must start with the lowercase country code",
  })
  .refine((d) => !d.unverified || d.requirement.amount === null, {
    message: "An unverified record must not show an amount",
  })
  .refine((d) => d.unverified === (d.confidence === "low"), {
    message: "A record is unverified exactly when its confidence is low",
  });

export const destinationsFileSchema = z
  .object({
    schemaVersion: z.literal(1),
    generatedFrom: z.string(),
    destinations: z.array(destinationSchema).min(1),
  })
  .refine((f) => new Set(f.destinations.map((d) => d.id)).size === f.destinations.length, {
    message: "Destination ids must be unique",
  });

export type Source = z.infer<typeof sourceSchema>;
export type Requirement = z.infer<typeof requirementSchema>;
export type Destination = z.infer<typeof destinationSchema>;

/** Validate the contents of data/destinations.json. Throws a readable error if it is wrong. */
export function parseDestinations(json: unknown): Destination[] {
  const result = destinationsFileSchema.safeParse(json);
  if (!result.success) {
    const problems = result.error.issues
      .slice(0, 5)
      .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
      .join("; ");
    throw new Error(`Invalid destinations data: ${problems}`);
  }
  return result.data.destinations;
}

/** Destinations whose requirement is a fixed amount, ready to be shown or turned into a route. */
export function withFixedAmount(destinations: readonly Destination[]): Destination[] {
  return destinations.filter((d) => d.requirement.amount !== null);
}

/** The destinations an Argentine passport holder needs no proof of funds for (e.g. Mercosur). */
export function withoutRequirement(destinations: readonly Destination[]): Destination[] {
  return destinations.filter((d) => d.requirement.type === "none");
}
