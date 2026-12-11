import { deserializeAddress, MeshWallet, pubKeyAddress, serializeAddressObj } from "@meshsdk/core";
import { describe, expect, it } from "vitest";

import { signedByPaymentKey } from "./auth.js";

// Two throwaway wallets made on the spot; nothing touches a network.
async function wallet() {
  const w = new MeshWallet({ networkId: 0, key: { type: "mnemonic", words: MeshWallet.brew() as string[] } });
  await w.init();
  return { w, address: await w.getChangeAddress(), stake: (await w.getRewardAddresses())[0]! };
}

const message = "Sign in to Estela (test)\n\nNonce: 00";

describe("signedByPaymentKey", () => {
  it("accepts a signature made with the address's own payment key", async () => {
    const { w, address } = await wallet();
    const signature = await w.signData(message, address);
    expect(await signedByPaymentKey(message, signature, address)).toBe(true);
  });

  it("rejects a different message", async () => {
    const { w, address } = await wallet();
    const signature = await w.signData(message, address);
    expect(await signedByPaymentKey(`${message}1`, signature, address)).toBe(false);
  });

  it("rejects someone else's payment key paired with the attacker's stake key", async () => {
    const victim = await wallet();
    const attacker = await wallet();
    // A base address: the victim's payment key, the attacker's stake key.
    const mixed = serializeAddressObj(
      pubKeyAddress(deserializeAddress(victim.address).pubKeyHash, deserializeAddress(attacker.address).stakeCredentialHash),
      0,
    );
    // The attacker signs with the stake key, the only key of that address they hold.
    const signature = await attacker.w.signData(message, attacker.stake);
    expect(await signedByPaymentKey(message, signature, mixed)).toBe(false);
  });

  it("rejects malformed input instead of throwing", async () => {
    expect(await signedByPaymentKey(message, { key: "zz", signature: "zz" }, "addr_test1bad")).toBe(false);
  });
});
