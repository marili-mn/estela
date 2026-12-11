import { afterEach, describe, expect, it, vi } from "vitest";

import { grantStarter, starterEnabled } from "./starter";

const ADDRESS = `addr_test1${"q".repeat(98)}`;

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

  it("are never sent on mainnet, whatever is configured", async () => {
    vi.stubEnv("CARDANO_NETWORK", "mainnet");
    vi.stubEnv("DEMO_FUNDER_MNEMONIC", Array(24).fill("abandon").join(" "));
    expect(starterEnabled()).toBe(false);
    expect(await grantStarter(ADDRESS, "client")).toEqual({ status: "unavailable" });
  });
});
