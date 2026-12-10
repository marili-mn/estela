//// tUSD faucet: a capped test-asset minting policy for devnet and preprod demos.
//// Never deploy it to mainnet, where an existing stablecoin is used instead.

use aiken/collection/dict
use cardano/assets.{PolicyId}
use cardano/transaction.{Transaction}

pub const faucet_token = "tUSD"

/// `cap` is the maximum amount, in base units, that one transaction may mint.
validator faucet(cap: Int) {
  mint(_redeemer: Data, policy_id: PolicyId, self: Transaction) {
    expect [Pair(name, quantity)] = self.mint
      |> assets.tokens(policy_id)
      |> dict.to_pairs()
    // Burning is always allowed. Minting is capped per transaction.
    name == faucet_token && quantity <= cap
  }

  else(_) {
    fail
  }
}
