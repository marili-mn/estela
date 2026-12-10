//// Test fixtures shared by the validator tests. Not used on-chain.

use aiken/interval
use cardano/address
use cardano/assets.{Assets, add, from_asset, from_lovelace}
use cardano/transaction.{
  InlineDatum, Input, NoDatum, Output, OutputReference, Transaction, placeholder,
}
use contracts_library/settings/types.{SettingsDatum} as settings_types
use estela/types.{
  DepositDatum, EstelaConfig, EstelaSettings, Route, deposit_token,
}

pub const owner: ByteArray =
  #"a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1"

pub const stranger: ByteArray =
  #"b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2"

pub const vault_hash: ByteArray =
  #"c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3"

pub const pass_hash: ByteArray =
  #"d4d4d4d4d4d4d4d4d4d4d4d4d4d4d4d4d4d4d4d4d4d4d4d4d4d4d4d4"

pub const tusd_policy: ByteArray =
  #"e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5"

pub const settings_policy: ByteArray =
  #"f6f6f6f6f6f6f6f6f6f6f6f6f6f6f6f6f6f6f6f6f6f6f6f6f6f6f6f6"

pub const tusd_name: ByteArray = "tUSD"

pub const settings_name: ByteArray = "settings"

pub const route_id: ByteArray = "au-working-holiday"

pub const tx_id: ByteArray =
  #"0102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f20"

/// The demo route: at least 1000 base units held for at least 100 ms.
pub fn route() -> Route {
  Route {
    id: route_id,
    min_amount: 1000,
    seasoning_ms: 100,
    asset_policy: tusd_policy,
    asset_name: tusd_name,
  }
}

pub fn ref(index: Int) -> OutputReference {
  OutputReference { transaction_id: tx_id, output_index: index }
}

pub fn deposit_datum(who: ByteArray, start: Int, end: Int) -> DepositDatum {
  DepositDatum { owner: who, route_id, lock_start: start, lock_end: end }
}

/// ADA + the deposit token + `amount` of tUSD.
pub fn deposit_value(amount: Int) -> Assets {
  from_lovelace(2_000_000)
    |> add(vault_hash, deposit_token, 1)
    |> add(tusd_policy, tusd_name, amount)
}

pub fn deposit_output(datum: DepositDatum, funds: Assets) -> Output {
  Output {
    address: address.from_script(vault_hash),
    value: funds,
    datum: InlineDatum(datum),
    reference_script: None,
  }
}

pub fn deposit_input(index: Int, datum: DepositDatum, funds: Assets) -> Input {
  Input { output_reference: ref(index), output: deposit_output(datum, funds) }
}

/// A UTxO at the vault address that does NOT carry the authentic deposit token.
pub fn fake_deposit_input(index: Int, datum: DepositDatum, amount: Int) -> Input {
  Input {
    output_reference: ref(index),
    output: deposit_output(
      datum,
      from_lovelace(2_000_000) |> add(tusd_policy, tusd_name, amount),
    ),
  }
}

/// The Settings UTxO as a reference input, holding `routes`.
pub fn settings_input(
  name: ByteArray,
  pause: Bool,
  routes: List<Route>,
) -> Input {
  let current: Data = EstelaSettings { config: EstelaConfig { pause, routes } }
  Input {
    output_reference: ref(9),
    output: Output {
      address: address.from_script(settings_policy),
      value: from_lovelace(2_000_000) |> add(settings_policy, name, 1),
      datum: InlineDatum(
        SettingsDatum { current, next: None, next_apply: None },
      ),
      reference_script: None,
    },
  }
}

pub fn plain_output(who: ByteArray, funds: Assets) -> Output {
  Output {
    address: address.from_verification_key(who),
    value: funds,
    datum: NoDatum,
    reference_script: None,
  }
}

pub fn token(policy: ByteArray, name: ByteArray, quantity: Int) -> Assets {
  from_asset(policy, name, quantity)
}

/// A bare transaction valid between `lower` and `upper` (both inclusive).
pub fn tx_between(lower: Int, upper: Int) -> Transaction {
  Transaction {
    ..placeholder,
    id: tx_id,
    validity_range: interval.between(lower, upper),
  }
}
