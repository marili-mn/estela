//// tUSD faucet: a capped test-asset minting policy for devnet and preprod demos.
//// Never deploy it to mainnet, where an existing stablecoin is used instead.

use aiken/collection/dict
use cardano/assets.{PolicyId}
use cardano/transaction.{Transaction}
use estela/fixtures.{token, tusd_policy, tx_between}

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

// --------------------------------- TESTS --------------------------------------

fn mint_tx(name: ByteArray, quantity: Int) -> Transaction {
  Transaction { ..tx_between(0, 1), mint: token(tusd_policy, name, quantity) }
}

test faucet_mint_within_cap_ok() {
  faucet.mint(1000, Void, tusd_policy, mint_tx(faucet_token, 1000))
}

// T13: the faucet cannot be drained in one transaction.
test faucet_over_cap_fails() fail {
  faucet.mint(1000, Void, tusd_policy, mint_tx(faucet_token, 1001))
}

test faucet_other_token_fails() fail {
  faucet.mint(1000, Void, tusd_policy, mint_tx("other", 10))
}

test faucet_burn_ok() {
  faucet.mint(1000, Void, tusd_policy, mint_tx(faucet_token, -50))
}
