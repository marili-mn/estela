//// Estela Pass: a CIP-68 token minted only when seasoned deposits in the vault
//// meet the financial rule of a route stored in the contracts-library Settings.
//// The reference token (label 100) goes to this script's own address, whose
//// `spend` handler always fails, so the Pass data can never change. The user
//// token (label 222) goes to the holder. See spec/estela.md.

use aiken/collection/dict
use aiken/collection/list
use aiken/crypto.{VerificationKeyHash}
use aiken/interval
use aiken/math
use aiken/primitive/bytearray
use cardano/address
use cardano/assets.{AssetName, PolicyId, add, from_lovelace, quantity_of}
use cardano/transaction.{
  InlineDatum, Input, Output, OutputReference, Transaction,
}
use estela/fixtures.{
  deposit_datum, deposit_input, deposit_value, fake_deposit_input, owner,
  pass_hash, plain_output, ref, route, route_id, settings_input, settings_name,
  settings_policy, stranger, token, tx_between, tx_id, vault_hash,
}
use estela/settings
use estela/time
use estela/types.{DepositDatum, PassDatum, PassExtra, Route, deposit_token}

/// CIP-68 label 100 (reference token) and 222 (user token).
pub const label_reference: ByteArray = #"000643b0"

pub const label_user: ByteArray = #"000de140"

pub type PassAction {
  /// `seed` is a UTxO the transaction spends: it names the Pass and makes it unique.
  Issue {
    owner: VerificationKeyHash,
    route_id: ByteArray,
    seed: OutputReference,
  }
  Revoke
}

/// Sum the seasoned deposits of `owner` for `route` among the reference inputs,
/// and the earliest `lock_start` among them. A deposit counts only if it sits at
/// the vault with the authentic deposit token, has been locked long enough and
/// is still locked while the Pass is being issued.
fn seasoned(
  reference_inputs: List<Input>,
  vault_hash: PolicyId,
  owner: VerificationKeyHash,
  route: Route,
  lower: Int,
  upper: Int,
) -> (Int, Int) {
  list.foldl(
    reference_inputs,
    (0, upper),
    fn(input, acc) {
      let (total, oldest) = acc
      let output = input.output
      if output.address == address.from_script(vault_hash) && quantity_of(
        output.value,
        vault_hash,
        deposit_token,
      ) == 1 {
        expect InlineDatum(raw) = output.datum
        expect deposit: DepositDatum = raw
        if deposit.owner == owner && deposit.route_id == route.id && lower - deposit.lock_start >= route.seasoning_ms && deposit.lock_end >= upper {
          (
            total + quantity_of(
              output.value,
              route.asset_policy,
              route.asset_name,
            ),
            math.min(oldest, deposit.lock_start),
          )
        } else {
          acc
        }
      } else {
        acc
      }
    },
  )
}

validator pass(
  vault_hash: PolicyId,
  settings_policy: PolicyId,
  settings_token_name: AssetName,
) {
  mint(redeemer: PassAction, policy_id: PolicyId, self: Transaction) {
    let minted = self.mint |> assets.tokens(policy_id) |> dict.to_pairs()
    when redeemer is {
      Issue { owner, route_id, seed } -> {
        let config = settings.read_config(
          self,
          settings_policy,
          settings_token_name,
        )
        expect Some(route) = list.find(
          config.routes,
          fn(r) { r.id == route_id },
        )
        let lower = time.lower(self.validity_range)
        let upper = time.upper(self.validity_range)
        let (amount, oldest_start) = seasoned(
          self.reference_inputs,
          vault_hash,
          owner,
          route,
          lower,
          upper,
        )
        // Both token names derive from the seed UTxO (28 bytes: 27 of its tx id plus
        // its index). Spending the seed means a Pass name can only be minted once.
        let suffix = bytearray.concat(
          bytearray.take(seed.transaction_id, 27),
          bytearray.from_int_big_endian(seed.output_index, 1),
        )
        let reference_name = bytearray.concat(label_reference, suffix)
        let user_name = bytearray.concat(label_user, suffix)
        // Exactly one reference output at this script's own address.
        expect [reference] = list.filter(
          self.outputs,
          fn(output) { output.address == address.from_script(policy_id) },
        )
        expect InlineDatum(raw) = reference.datum
        expect datum: PassDatum = raw
        let expected = PassDatum {
          metadata: [Pair("name", "Estela Pass")],
          version: 1,
          extra: PassExtra {
            route_id,
            owner,
            amount,
            oldest_start,
            issued_at: lower,
          },
        }
        and {
          !config.pause,
          list.has(self.extra_signatories, owner),
          list.any(self.inputs, fn(input) { input.output_reference == seed }),
          amount >= route.min_amount,
          list.length(minted) == 2,
          quantity_of(self.mint, policy_id, reference_name) == 1,
          quantity_of(self.mint, policy_id, user_name) == 1,
          quantity_of(reference.value, policy_id, reference_name) == 1,
          datum == expected,
        }
      }
      // Holders may burn their own Pass; tokens are only ever in their hands.
      Revoke -> list.all(minted, fn(pair) { pair.2nd < 0 })
    }
  }

  /// The reference output is immutable: it can never be spent.
  spend(
    _datum: Option<Data>,
    _redeemer: Data,
    _own_ref: OutputReference,
    _self: Transaction,
  ) {
    False
  }

  else(_) {
    fail
  }
}

// --------------------------------- TESTS --------------------------------------
// Failure tests carry the datum the Pass WOULD record if the rule under test were
// absent, so that only that rule can reject them (checked by mutation testing).

fn seed() -> OutputReference {
  ref(7)
}

fn suffix() -> ByteArray {
  bytearray.concat(
    bytearray.take(tx_id, 27),
    bytearray.from_int_big_endian(7, 1),
  )
}

fn reference_name() -> ByteArray {
  bytearray.concat(label_reference, suffix())
}

fn user_name() -> ByteArray {
  bytearray.concat(label_user, suffix())
}

fn pass_datum(amount: Int, oldest: Int, issued_at: Int) -> PassDatum {
  PassDatum {
    metadata: [Pair("name", "Estela Pass")],
    version: 1,
    extra: PassExtra {
      route_id,
      owner,
      amount,
      oldest_start: oldest,
      issued_at,
    },
  }
}

fn good_settings() -> Input {
  settings_input(settings_name, False, [route()])
}

/// One seasoned deposit of 1500 locked from 1000 to 5000.
fn good_deposit() -> Input {
  deposit_input(0, deposit_datum(owner, 1000, 5000), deposit_value(1500))
}

fn seed_input() -> Input {
  Input {
    output_reference: seed(),
    output: plain_output(owner, from_lovelace(5_000_000)),
  }
}

fn pass_tx(
  refs: List<Input>,
  lower: Int,
  upper: Int,
  datum: PassDatum,
) -> Transaction {
  Transaction {
    ..tx_between(lower, upper),
    inputs: [seed_input()],
    reference_inputs: refs,
    extra_signatories: [owner],
    mint: token(pass_hash, reference_name(), 1)
      |> add(pass_hash, user_name(), 1),
    outputs: [
      Output {
        address: address.from_script(pass_hash),
        value: from_lovelace(2_000_000) |> add(pass_hash, reference_name(), 1),
        datum: InlineDatum(datum),
        reference_script: None,
      },
      plain_output(
        owner,
        from_lovelace(2_000_000) |> add(pass_hash, user_name(), 1),
      ),
    ],
  }
}

fn issue_for(who: ByteArray, id: ByteArray, tx: Transaction) -> Bool {
  pass.mint(
    vault_hash,
    settings_policy,
    settings_name,
    Issue { owner: who, route_id: id, seed: seed() },
    pass_hash,
    tx,
  )
}

fn issue(tx: Transaction) -> Bool {
  issue_for(owner, route_id, tx)
}

test issue_ok() {
  issue(
    pass_tx(
      [good_settings(), good_deposit()],
      1200,
      1300,
      pass_datum(1500, 1000, 1200),
    ),
  )
}

// Two seasoned deposits add up; the Pass records the oldest start.
test issue_sums_seasoned_deposits_ok() {
  let second = deposit_input(
    1,
    deposit_datum(owner, 1050, 5000),
    deposit_value(600),
  )
  let first = deposit_input(
    0,
    deposit_datum(owner, 1000, 5000),
    deposit_value(600),
  )
  issue(
    pass_tx(
      [good_settings(), first, second],
      1200,
      1300,
      pass_datum(1200, 1000, 1200),
    ),
  )
}

// T8b: deposits that have not been locked long enough do not count.
test pass_too_early_fails() fail {
  issue(
    pass_tx(
      [good_settings(), good_deposit()],
      1050,
      1060,
      pass_datum(1500, 1000, 1050),
    ),
  )
}

// T4: fresh money never inherits an older holding period. 600 seasoned + 600
// fresh is 1200 in the vault, but only the seasoned 600 counts: below the minimum.
test pass_counts_only_seasoned_deposits() fail {
  let seasoned = deposit_input(
    0,
    deposit_datum(owner, 1000, 5000),
    deposit_value(600),
  )
  let fresh = deposit_input(
    1,
    deposit_datum(owner, 1250, 5000),
    deposit_value(600),
  )
  issue(
    pass_tx(
      [good_settings(), seasoned, fresh],
      1200,
      1300,
      pass_datum(1200, 1000, 1200),
    ),
  )
}

// A deposit that is no longer locked when the Pass is issued does not count.
test pass_unlocked_deposit_fails() fail {
  let expiring = deposit_input(
    0,
    deposit_datum(owner, 1000, 1250),
    deposit_value(1500),
  )
  issue(
    pass_tx(
      [good_settings(), expiring],
      1200,
      1300,
      pass_datum(1500, 1000, 1200),
    ),
  )
}

// T9: not enough funds in the vault.
test pass_low_amount_fails() fail {
  let small = deposit_input(
    0,
    deposit_datum(owner, 1000, 5000),
    deposit_value(500),
  )
  issue(
    pass_tx([good_settings(), small], 1200, 1300, pass_datum(500, 1000, 1200)),
  )
}

// T10: the emergency stop blocks new Passes.
test pass_when_paused_fails() fail {
  issue(
    pass_tx(
      [settings_input(settings_name, True, [route()]), good_deposit()],
      1200,
      1300,
      pass_datum(1500, 1000, 1200),
    ),
  )
}

// T7: rules from a UTxO without the authentic Settings token are ignored.
test pass_fake_settings_fails() fail {
  issue(
    pass_tx(
      [settings_input("fake", False, [route()]), good_deposit()],
      1200,
      1300,
      pass_datum(1500, 1000, 1200),
    ),
  )
}

// T8: another person's deposits never count towards my Pass.
test pass_foreign_deposit_fails() fail {
  let theirs = deposit_input(
    0,
    deposit_datum(stranger, 1000, 5000),
    deposit_value(1500),
  )
  issue(
    pass_tx([good_settings(), theirs], 1200, 1300, pass_datum(1500, 1000, 1200)),
  )
}

// T5: a UTxO at the vault without the authentic deposit token does not count.
test pass_fake_deposit_fails() fail {
  let fake = fake_deposit_input(0, deposit_datum(owner, 1000, 5000), 1500)
  issue(
    pass_tx([good_settings(), fake], 1200, 1300, pass_datum(1500, 1000, 1200)),
  )
}

test pass_unknown_route_fails() fail {
  issue_for(
    owner,
    "nowhere",
    pass_tx(
      [good_settings(), good_deposit()],
      1200,
      1300,
      pass_datum(1500, 1000, 1200),
    ),
  )
}

test pass_unsigned_fails() fail {
  let tx = Transaction {
    ..pass_tx(
      [good_settings(), good_deposit()],
      1200,
      1300,
      pass_datum(1500, 1000, 1200),
    ),
    extra_signatories: [],
  }
  issue(tx)
}

// The Pass data is fixed by the policy: a tampered datum is rejected.
test pass_tampered_datum_fails() fail {
  issue(
    pass_tx(
      [good_settings(), good_deposit()],
      1200,
      1300,
      pass_datum(999_999, 1000, 1200),
    ),
  )
}

// T11: no extra tokens can be minted alongside the Pass.
test pass_mints_extra_fails() fail {
  let base = pass_tx(
    [good_settings(), good_deposit()],
    1200,
    1300,
    pass_datum(1500, 1000, 1200),
  )
  issue(Transaction { ..base, mint: base.mint |> add(pass_hash, "extra", 1) })
}

// T12: an unbounded validity range cannot prove anything about time.
test pass_unbounded_range_fails() fail {
  let base = pass_tx(
    [good_settings(), good_deposit()],
    1200,
    1300,
    pass_datum(1500, 1000, 1200),
  )
  issue(Transaction { ..base, validity_range: interval.everything })
}

test revoke_ok() {
  let tx = Transaction {
    ..tx_between(0, 1),
    mint: token(pass_hash, reference_name(), -1)
      |> add(pass_hash, user_name(), -1),
  }
  pass.mint(vault_hash, settings_policy, settings_name, Revoke, pass_hash, tx)
}

test revoke_cannot_mint_fails() fail {
  let tx = Transaction {
    ..tx_between(0, 1),
    mint: token(pass_hash, user_name(), 1),
  }
  pass.mint(vault_hash, settings_policy, settings_name, Revoke, pass_hash, tx)
}

// The reference output is immutable: it can never be spent.
test pass_reference_is_unspendable() {
  !pass.spend(
    vault_hash,
    settings_policy,
    settings_name,
    None,
    Void,
    ref(0),
    tx_between(0, 1),
  )
}

// A Pass is named after a UTxO the transaction spends: without it the name is not unique.
test pass_without_seed_input_fails() fail {
  let base = pass_tx(
    [good_settings(), good_deposit()],
    1200,
    1300,
    pass_datum(1500, 1000, 1200),
  )
  issue(Transaction { ..base, inputs: [] })
}
