import { mConStr0, mConStr1, serializeData, TxBuilder } from "@meshsdk/core";
import { describe, expect, it } from "vitest";

import { LANGUAGE_VERSION } from "./blueprint.js";
import { encodeSettings } from "./codec.js";
import { deriveScripts, readPassFacts, readRuleAtIssue, tusdPolicyId } from "./estela.js";
import type { Route } from "./domain/types.js";

const settings = {
  policyId: "ab".repeat(28),
  tokenName: "73657474696e6773",
  address: "addr_test1wz0000000000000000000000000000000000000000000000000000",
};

describe("deriveScripts", () => {
  it("is deterministic and wires the scripts together", () => {
    const a = deriveScripts(settings, 0);
    const b = deriveScripts(settings, 0);
    expect(a).toEqual(b);
    expect(a.tusdUnit.startsWith(a.faucet.policyId)).toBe(true);
    expect(a.depositUnit.startsWith(a.vault.policyId)).toBe(true);
    expect(tusdPolicyId()).toBe(a.faucet.policyId);
  });

  it("binds the Pass to the Settings it was derived from", () => {
    const other = deriveScripts({ ...settings, policyId: "cd".repeat(28) }, 0);
    const base = deriveScripts(settings, 0);
    expect(other.pass.policyId).not.toBe(base.pass.policyId);
    // The vault and the faucet do not depend on Settings.
    expect(other.vault.policyId).toBe(base.vault.policyId);
  });

  it("gives test-network and mainnet different addresses for the same script", () => {
    const test = deriveScripts(settings, 0);
    const main = deriveScripts(settings, 1);
    expect(test.vault.address.startsWith("addr_test1")).toBe(true);
    expect(main.vault.address.startsWith("addr1")).toBe(true);
    expect(test.vault.policyId).toBe(main.vault.policyId);
  });

  it("derives the same addresses the transaction builder uses", () => {
    const scripts = deriveScripts(settings, 0);
    const builder = new TxBuilder({ network: "preprod", provider: {} as never });
    expect(scripts.vault.address).toBe(builder.scriptAddress({ code: scripts.vault.code, version: LANGUAGE_VERSION }));
    expect(scripts.pass.address).toBe(builder.scriptAddress({ code: scripts.pass.code, version: LANGUAGE_VERSION }));
  });
});

describe("readPassFacts", () => {
  const scripts = deriveScripts(settings, 0);
  const never = { fetchAddressUTxOs: async () => { throw new Error("must not be called"); } } as never;

  it("refuses anything that is not a 28-byte hex id without touching the chain", async () => {
    for (const id of ["", "zz", "ab".repeat(27), "AB".repeat(28), "ab".repeat(28) + "00", "../etc"]) {
      expect(await readPassFacts(never, scripts, id), id).toBeNull();
    }
  });

  it("returns null when the chain has no such Pass", async () => {
    const empty = { fetchAddressUTxOs: async () => [] } as never;
    expect(await readPassFacts(empty, scripts, "ab".repeat(28))).toBeNull();
  });

  it("only looks for the reference token of this deployment's Pass policy", async () => {
    let seen: { address: string; unit: string | undefined } | null = null;
    const spy = {
      fetchAddressUTxOs: async (address: string, unit?: string) => {
        seen = { address, unit };
        return [];
      },
    } as never;
    await readPassFacts(spy, scripts, "ab".repeat(28));
    expect(seen).toEqual({
      address: scripts.pass.address,
      unit: scripts.pass.policyId + "000643b0" + "ab".repeat(28),
    });
  });
});

describe("readRuleAtIssue", () => {
  const route: Route = { id: "kr-working-holiday", minAmount: 3_000_000_000n, seasoningMs: 120_000n, assetPolicy: tusdPolicyId(), assetName: "74555344" };
  const datum = serializeData(mConStr0([encodeSettings({ paused: false, routes: [route] }), mConStr1([]), mConStr1([])]));
  const nft = settings.policyId + settings.tokenName;
  const txHash = "cd".repeat(32);
  const providerWith = (inputs: unknown[]) => ({ get: async (path: string) => (path === `txs/${txHash}/utxos` ? { inputs } : {}) }) as never;

  it("reads the rule from the Settings the issuing transaction referenced", async () => {
    const provider = providerWith([
      { reference: false, inline_datum: null, amount: [{ unit: "lovelace" }] },
      { reference: true, inline_datum: datum, amount: [{ unit: "lovelace" }, { unit: nft }] },
    ]);
    expect(await readRuleAtIssue(provider, settings, txHash, route.id)).toEqual(route);
    expect(await readRuleAtIssue(provider, settings, txHash, "gb-student")).toBeNull();
  });

  it("ignores a spent input or one without the Settings token", async () => {
    const provider = providerWith([
      { reference: false, inline_datum: datum, amount: [{ unit: nft }] },
      { reference: true, inline_datum: datum, amount: [{ unit: "lovelace" }] },
    ]);
    expect(await readRuleAtIssue(provider, settings, txHash, route.id)).toBeNull();
  });

  it("refuses anything that is not a transaction hash without touching the chain", async () => {
    const never = { get: async () => { throw new Error("must not be called"); } } as never;
    expect(await readRuleAtIssue(never, settings, "../etc", route.id)).toBeNull();
  });
});
