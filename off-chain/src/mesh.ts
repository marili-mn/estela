// The few MeshJS pieces a frontend needs, re-exported from here so the app bundles one
// single copy of Mesh (the one this library was built against). No Node-only code.
// `checkSignature` verifies a CIP-30 signData signature (wallet sign-in) on the server.
// `MeshWallet` is the in-app wallet, unlocked from the recovery words in vault.ts.
export { BlockfrostProvider, BrowserWallet, checkSignature, deserializeAddress, MeshWallet } from "@meshsdk/core";
export type { Asset, BuiltTx, DataSignature, TxWallet, UTxO } from "@meshsdk/core";
