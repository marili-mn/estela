import { afterEach, describe, expect, it, vi } from "vitest";

import { DAILY_GRANTS, grantsInLastDay, grantStarter, starterEnabled } from "./starter";

const ADDRESS = `addr_test1${"q".repeat(98)}`;
// The 24-word phrase of all-zero entropy: valid, and holds nothing anywhere.
const TEST_WORDS = [...Array(23).fill("abandon"), "art"].join(" ");

// A provider stand-in that counts chain reads; the account it reports already holds 9 test ADA.
const chain = vi.hoisted(() => ({ reads: 0 }));
vi.mock("./chain", () => ({
  networkName: () => process.env.CARDANO_NETWORK ?? "preprod",
  serverProvider: () => ({
    fetchAddressUTxOs: async () => {
      chain.reads += 1;
      return [{ output: { amount: [{ unit: "lovelace", quantity: "9000000" }] } }];
    },
  }),
}));

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("starter funds", () => {
  it("are off when no funder is configured, without touching the chain", async () => {
    vi.stubEnv("CARDANO_NETWORK", "preprod");
    vi.stubEnv("DEMO_FUNDER_MNEMONIC", "");
    expect(starterEnabled()).toBe(false);
    expect(await grantStarter(ADDRESS, "client")).toEqual({ status: "unavailable" });
  });

  it("are off when the funder words are not a valid phrase", () => {
    vi.stubEnv("CARDANO_NETWORK", "preprod");
    vi.stubEnv("DEMO_FUNDER_MNEMONIC", "not a real recovery phrase at all");
    expect(starterEnabled()).toBe(false);
  });

  it("limit asks before reading the chain, so asking cannot drain the provider quota", async () => {
    vi.stubEnv("CARDANO_NETWORK", "preprod");
    vi.stubEnv("DEMO_FUNDER_MNEMONIC", TEST_WORDS);
    const account = `addr_test1${"z".repeat(98)}`;
    for (let i = 0; i < 10; i++) expect(await grantStarter(account, "client-a")).toEqual({ status: "enough" });
    const reads = chain.reads;
    expect(await grantStarter(account, "client-a")).toEqual({ status: "limited" });
    expect(chain.reads).toBe(reads);
  });

  it("count the funder's grants of the last 24 hours from its transactions", () => {
    const now = Date.UTC(2026, 11, 11, 12);
    const at = (hoursAgo: number) => ({ block_time: (now - hoursAgo * 3_600_000) / 1000 });
    expect(grantsInLastDay([at(1), at(23.9), at(24.1), at(48), {}], now)).toBe(2);
    expect(grantsInLastDay(Array.from({ length: DAILY_GRANTS }, () => at(2)), now)).toBe(DAILY_GRANTS);
  });

  it("are never sent on mainnet, whatever is configured", async () => {
    vi.stubEnv("CARDANO_NETWORK", "mainnet");
    vi.stubEnv("DEMO_FUNDER_MNEMONIC", Array(24).fill("abandon").join(" "));
    expect(starterEnabled()).toBe(false);
    expect(await grantStarter(ADDRESS, "client")).toEqual({ status: "unavailable" });
  });
});
