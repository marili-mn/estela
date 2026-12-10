//// Shared data types of the Estela protocol. See spec/estela.md.

use aiken/crypto.{VerificationKeyHash}
use cardano/assets.{AssetName, PolicyId}

/// Name of the token that marks a deposit as authentic. Minted under the
/// vault's own policy.
pub const deposit_token: AssetName = "deposit"

/// Datum of a deposit sitting at the vault address. Every deposit is its own
/// UTxO with its own holding period: there is no top-up.
pub type DepositDatum {
  owner: VerificationKeyHash,
  /// Route id, matches a `Route.id` in the Settings.
  route_id: ByteArray,
  /// POSIX ms. Never earlier than the transaction that created the deposit.
  lock_start: Int,
  /// POSIX ms. Funds cannot leave before this.
  lock_end: Int,
}

/// Financial rule of one route (destination and visa type).
pub type Route {
  id: ByteArray,
  /// Minimum amount in base units of the route asset.
  min_amount: Int,
  /// Minimum time a deposit must have been locked, in ms.
  seasoning_ms: Int,
  asset_policy: PolicyId,
  asset_name: AssetName,
}

/// The configuration stored in the Settings UTxO.
pub type EstelaConfig {
  /// Emergency stop: while True no Pass can be minted. Withdrawals are never paused.
  pause: Bool,
  routes: List<Route>,
}

/// The Settings value. A single-field record encodes as `Constr(0, [_])`, the
/// shape the contracts-library `settings_typed` validator requires.
pub type EstelaSettings {
  config: EstelaConfig,
}

/// Data attached to a Pass (the `extra` field of its CIP-68 datum).
pub type PassExtra {
  route_id: ByteArray,
  owner: VerificationKeyHash,
  /// Seasoned amount counted at mint time, in base units of the route asset.
  amount: Int,
  /// Earliest `lock_start` among the counted deposits.
  oldest_start: Int,
  /// Lower bound of the validity range of the minting transaction.
  issued_at: Int,
}

/// CIP-68 datum kept at the (unspendable) Pass reference output.
pub type PassDatum {
  metadata: Pairs<ByteArray, ByteArray>,
  version: Int,
  extra: PassExtra,
}
