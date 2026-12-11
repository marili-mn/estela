import { checkSignature, deserializeAddress, type DataSignature, pubKeyAddress, serializeAddressObj } from "@meshsdk/core";

// Wallet sign-in check. Mesh's `checkSignature` accepts a signature made with either the payment
// key or the stake key of a base address. A stake key alone does not own the address: anyone can
// build a base address from someone else's payment key and their own stake key. So the signature
// must also hold for the enterprise address of the payment key, which only that key can produce.

/** True when `signature` signs `message` with the payment key behind `address`. */
export async function signedByPaymentKey(message: string, signature: DataSignature, address: string): Promise<boolean> {
  let paymentOnly: string;
  try {
    const { pubKeyHash } = deserializeAddress(address);
    if (!pubKeyHash) return false; // a script address has no key to sign with
    const networkId = address.startsWith("addr_test1") ? 0 : 1;
    paymentOnly = serializeAddressObj(pubKeyAddress(pubKeyHash), networkId);
  } catch {
    return false;
  }
  try {
    return (await checkSignature(message, signature, address)) && (await checkSignature(message, signature, paymentOnly));
  } catch {
    return false;
  }
}
