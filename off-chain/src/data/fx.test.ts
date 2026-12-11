import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { parseDestinations } from "./destinations.js";
import { fxSourceFor, parseFxRates, toUsd } from "./fx.js";

const fx = parseFxRates(JSON.parse(readFileSync("../data/fx-rates.json", "utf8")));
const destinations = parseDestinations(JSON.parse(readFileSync("../data/destinations.json", "utf8")));

describe("data/fx-rates.json", () => {
  it("has a rate for every currency a visa requirement uses", () => {
    const missing = destinations
      .map((d) => d.requirement.currency)
      .filter((c): c is string => c !== null && toUsd(1, c, fx) === null);
    expect([...new Set(missing)]).toEqual([]);
  });

  it("converts through the euro rates and the per-dollar rates", () => {
    expect(toUsd(100, "USD", fx)).toBe(100);
    expect(toUsd(1_000, "EUR", fx)).toBeCloseTo(1_000 * fx.perEur.USD!, 6);
    // A currency on the ECB list goes EUR → USD: 0.83505 GBP = 1 EUR = 1.082 USD.
    expect(toUsd(fx.perEur.GBP!, "GBP", fx)).toBeCloseTo(fx.perEur.USD!, 6);
    expect(toUsd(36_000, "PAB", fx)).toBe(36_000);
    expect(toUsd(fx.perUsd.COP!, "COP", fx)).toBeCloseTo(1, 9);
  });

  it("returns null for a currency it has no rate for", () => {
    expect(toUsd(1, "XYZ", fx)).toBeNull();
    expect(fxSourceFor("XYZ", fx)).toBeNull();
  });

  it("names the publisher of every rate it uses", () => {
    expect(fxSourceFor("EUR", fx)?.publisher).toBe("European Central Bank");
    expect(fxSourceFor("GBP", fx)?.publisher).toBe("European Central Bank");
    expect(fxSourceFor("COP", fx)?.publisher).toMatch(/Banco de la República/);
  });
});

describe("parseFxRates", () => {
  const good = JSON.parse(readFileSync("../data/fx-rates.json", "utf8"));

  it("refuses a rate with no named source", () => {
    expect(() => parseFxRates({ ...good, perUsd: { ...good.perUsd, ARS: 1450 } })).toThrow(/ARS has no source/);
  });

  it("refuses zero or negative rates", () => {
    expect(() => parseFxRates({ ...good, perEur: { ...good.perEur, GBP: 0 } })).toThrow();
    expect(() => parseFxRates({ ...good, perEur: { ...good.perEur, GBP: -1 } })).toThrow();
  });

  it("refuses a table without the dollar rate", () => {
    const { USD: _usd, ...rest } = good.perEur;
    expect(() => parseFxRates({ ...good, perEur: rest })).toThrow(/USD/);
  });
});
