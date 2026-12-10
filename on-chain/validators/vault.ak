//// Vault: holds time-locked deposits. One validator, two purposes sharing one
//// script hash: `mint` creates an authentic deposit token inside a new deposit
//// output, `spend` lets the owner withdraw after `lock_end`. See spec/estela.md.

use aiken/collection/dict
use aiken/collection/list
use aiken/interval
use cardano/address.{Script}
use cardano/assets.{
  AssetName, Assets, PolicyId, ada_policy_id, flatten, quantity_of, zero,
}
use cardano/transaction.{
  InlineDatum, Output, OutputReference, Transaction, find_input,
}
use estela/fixtures.{
  deposit_datum, deposit_input, deposit_output, deposit_value, owner, ref,
  stranger, token, tusd_name, tusd_policy, tx_between, vault_hash,
}
use estela/time
use estela/types.{DepositDatum, deposit_token}

pub type VaultMint {
  Create
  Burn
}

/// A deposit output may hold only ADA, exactly one deposit token and the
/// accepted asset. Anything else (dust, foreign tokens) could be used to block
/// or confuse the vault.
fn only_allowed_assets(
  output: Output,
  policy_id: PolicyId,
  accepted_policy: PolicyId,
  accepted_name: AssetName,
) -> Bool {
  list.all(
    flatten(output.value),
    fn(asset) {
      let (policy, name, quantity) = asset
      policy == ada_policy_id || policy == policy_id && name == deposit_token && quantity == 1 || policy == accepted_policy && name == accepted_name
    },
  )
}

validator vault(accepted_policy: PolicyId, accepted_name: AssetName) {
  mint(redeemer: VaultMint, policy_id: PolicyId, self: Transaction) {
    expect [Pair(name, quantity)] = self.mint
      |> assets.tokens(policy_id)
      |> dict.to_pairs()
    when redeemer is {
      Create -> {
        // Exactly one deposit token, placed in exactly one output at the vault.
        expect name == deposit_token && quantity == 1
        expect [deposit] = list.filter(
          self.outputs,
          fn(output) {
            output.address == address.from_script(policy_id) && quantity_of(
              output.value,
              policy_id,
              deposit_token,
            ) > 0
          },
        )
        expect InlineDatum(raw) = deposit.datum
        expect datum: DepositDatum = raw
        // A deposit can never be backdated: its clock starts at or after the
        // latest moment this transaction can be included.
        and {
          datum.lock_start >= time.upper(self.validity_range),
          datum.lock_end > datum.lock_start,
          deposit.reference_script == None,
          only_allowed_assets(
            deposit,
            policy_id,
            accepted_policy,
            accepted_name,
          ),
        }
      }
      // Burning is only possible for tokens that sit in the vault, which can
      // only be spent through the `spend` handler below.
      Burn -> name == deposit_token && quantity < 0
    }
  }

  spend(
    datum: Option<DepositDatum>,
    _redeemer: Data,
    own_ref: OutputReference,
    self: Transaction,
  ) {
    expect Some(deposit) = datum
    expect Some(own_input) = find_input(self.inputs, own_ref)
    expect Script(hash) = own_input.output.address.payment_credential
    // Every vault input being spent must have its deposit token burned in this
    // same transaction: this prevents one burn from satisfying two inputs.
    let vault_inputs = list.count(
      self.inputs,
      fn(input) { input.output.address.payment_credential == Script(hash) },
    )
    and {
      list.has(self.extra_signatories, deposit.owner),
      time.lower(self.validity_range) >= deposit.lock_end,
      quantity_of(self.mint, hash, deposit_token) == -vault_inputs,
    }
  }

  else(_) {
    fail
  }
}

// --------------------------------- TESTS --------------------------------------

fn create_tx(datum: DepositDatum, funds: Assets, upper: Int) -> Transaction {
  Transaction {
    ..tx_between(0, upper),
    mint: token(vault_hash, deposit_token, 1),
    outputs: [deposit_output(datum, funds)],
  }
}

fn create(datum: DepositDatum, funds: Assets, upper: Int) -> Bool {
  vault.mint(
    tusd_policy,
    tusd_name,
    Create,
    vault_hash,
    create_tx(datum, funds, upper),
  )
}

fn withdraw_tx(
  datum: DepositDatum,
  signer: ByteArray,
  lower: Int,
  burned: Int,
) -> Transaction {
  Transaction {
    ..tx_between(lower, lower + 100),
    inputs: [deposit_input(0, datum, deposit_value(500))],
    extra_signatories: [signer],
    mint: if burned == 0 {
      zero
    } else {
      token(vault_hash, deposit_token, burned)
    },
  }
}

fn withdraw(datum: DepositDatum, tx: Transaction) -> Bool {
  vault.spend(tusd_policy, tusd_name, Some(datum), Void, ref(0), tx)
}

test create_ok() {
  create(deposit_datum(owner, 1000, 2000), deposit_value(500), 900)
}

// T3: a deposit cannot be backdated.
test deposit_backdated_fails() fail {
  create(deposit_datum(owner, 500, 2000), deposit_value(500), 900)
}

test deposit_end_before_start_fails() fail {
  create(deposit_datum(owner, 1000, 1000), deposit_value(500), 900)
}

// T6: no foreign tokens or dust in a deposit.
test deposit_extra_token_fails() fail {
  let dusty = deposit_value(500) |> assets.add(stranger, "dust", 1)
  create(deposit_datum(owner, 1000, 2000), dusty, 900)
}

// An unbounded validity range cannot prove the deposit is not backdated.
test deposit_unbounded_range_fails() fail {
  let datum = deposit_datum(owner, 1000, 2000)
  let tx = Transaction {
    ..create_tx(datum, deposit_value(500), 900),
    validity_range: interval.everything,
  }
  vault.mint(tusd_policy, tusd_name, Create, vault_hash, tx)
}

test withdraw_ok() {
  let datum = deposit_datum(owner, 1000, 2000)
  withdraw(datum, withdraw_tx(datum, owner, 2000, -1))
}

// T1: no withdrawal before lock_end.
test vault_withdraw_early_fails() fail {
  let datum = deposit_datum(owner, 1000, 2000)
  withdraw(datum, withdraw_tx(datum, owner, 1500, -1))
}

// T2: only the owner can withdraw.
test vault_withdraw_by_stranger_fails() fail {
  let datum = deposit_datum(owner, 1000, 2000)
  withdraw(datum, withdraw_tx(datum, stranger, 2000, -1))
}

// T8c: the deposit token must be burned with the withdrawal.
test vault_withdraw_keeps_token_fails() fail {
  let datum = deposit_datum(owner, 1000, 2000)
  withdraw(datum, withdraw_tx(datum, owner, 2000, 0))
}

// Double satisfaction: one burn cannot release two vault inputs.
test vault_two_inputs_one_burn_fails() fail {
  let datum = deposit_datum(owner, 1000, 2000)
  let tx = Transaction {
    ..withdraw_tx(datum, owner, 2000, -1),
    inputs: [
      deposit_input(0, datum, deposit_value(500)),
      deposit_input(1, datum, deposit_value(500)),
    ],
  }
  withdraw(datum, tx)
}

test vault_two_inputs_two_burns_ok() {
  let datum = deposit_datum(owner, 1000, 2000)
  let tx = Transaction {
    ..withdraw_tx(datum, owner, 2000, -2),
    inputs: [
      deposit_input(0, datum, deposit_value(500)),
      deposit_input(1, datum, deposit_value(500)),
    ],
  }
  withdraw(datum, tx)
}

test burn_ok() {
  let tx = Transaction {
    ..tx_between(0, 1),
    mint: token(vault_hash, deposit_token, -1),
  }
  vault.mint(tusd_policy, tusd_name, Burn, vault_hash, tx)
}

test mint_with_burn_redeemer_fails() fail {
  vault.mint(
    tusd_policy,
    tusd_name,
    Burn,
    vault_hash,
    create_tx(deposit_datum(owner, 1000, 2000), deposit_value(500), 900),
  )
}

// A deposit must not carry a reference script (it could hide a large payload
// and inflate the cost of spending the vault).
test deposit_reference_script_fails() fail {
  let datum = deposit_datum(owner, 1000, 2000)
  let tx = Transaction {
    ..create_tx(datum, deposit_value(500), 900),
    outputs: [
      Output {
        ..deposit_output(datum, deposit_value(500)),
        reference_script: Some(vault_hash),
      },
    ],
  }
  vault.mint(tusd_policy, tusd_name, Create, vault_hash, tx)
}
