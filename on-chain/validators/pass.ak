//// Estela Pass: a CIP-68 token minted only when seasoned deposits in the vault
//// meet the financial rule of a route stored in the contracts-library Settings.
//// The reference token (label 100) goes to this script's own address, whose
//// `spend` handler always fails, so the Pass data can never change. The user
//// token (label 222) goes to the holder. See spec/estela.md.

use aiken/collection/dict
use aiken/collection/list
use aiken/crypto.{VerificationKeyHash}
use aiken/math
use aiken/primitive/bytearray
use cardano/address
use cardano/assets.{AssetName, PolicyId, quantity_of}
use cardano/transaction.{InlineDatum, Input, OutputReference, Transaction}
use estela/settings
use estela/time
use estela/types.{DepositDatum, PassDatum, PassExtra, Route, deposit_token}

/// CIP-68 label 100 (reference token) and 222 (user token).
pub const label_reference: ByteArray = #"000643b0"

pub const label_user: ByteArray = #"000de140"

pub type PassAction {
  Issue { owner: VerificationKeyHash, route_id: ByteArray }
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
      Issue { owner, route_id } -> {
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
        // Both token names derive from the transaction id, so a Pass id is unique.
        let suffix = bytearray.take(self.id, 20)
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
