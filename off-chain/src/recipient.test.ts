import { pubKeyAddress, scriptAddress, serializeAddressObj } from "@meshsdk/core";
import { describe, expect, it } from "vitest";

import { recipientProblem } from "./recipient.js";

const KEY = "a".repeat(56);
const STAKE = "b".repeat(56);
const SCRIPT = "c".repeat(56);

const wallet = (networkId: 0 | 1, stake?: string) => serializeAddressObj(pubKeyAddress(KEY, stake), networkId);
const contract = (networkId: 0 | 1) => serializeAddressObj(scriptAddress(SCRIPT), networkId);

describe("recipientProblem", () => {
  it("accepts a wallet address on the same network, with or without a stake key", () => {
    expect(recipientProblem(wallet(0, STAKE), 0)).toBeNull();
    expect(recipientProblem(wallet(0), 0)).toBeNull();
    expect(recipientProblem(wallet(1, STAKE), 1)).toBeNull();
  });

  it("ignores spaces around a pasted address", () => {
    expect(recipientProblem(`  ${wallet(0, STAKE)}\n`, 0)).toBeNull();
  });

  it("refuses an address from the other network", () => {
    expect(recipientProblem(wallet(1, STAKE), 0)).toBe("network");
    expect(recipientProblem(wallet(0, STAKE), 1)).toBe("network");
  });

  it("refuses a smart contract address, where money could be locked for good", () => {
    expect(recipientProblem(contract(0), 0)).toBe("script");
  });

  it("refuses a typo that breaks the checksum", () => {
    const address = wallet(0, STAKE);
    const last = address.at(-1) === "q" ? "p" : "q";
    expect(recipientProblem(address.slice(0, -1) + last, 0)).toBe("format");
  });

  it.each([
    ["empty", ""],
    ["not an address", "hello"],
    ["a stake address", "stake_test1uqehkck0lajq8gr28t9uxnuvgcqrc6070x3k9r8048z8y5gssrtvn"],
    ["a prefix only", "addr_test1"],
    ["far too long", `addr_test1${"q".repeat(300)}`],
  ])("refuses %s", (_, text) => {
    expect(recipientProblem(text, 0)).toBe("format");
  });
});
