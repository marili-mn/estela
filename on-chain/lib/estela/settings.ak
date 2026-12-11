//// Reads the Estela configuration from the contracts-library Settings UTxO.
//// The Settings validator itself ships precompiled in `@contracts-library/meshjs`.

use cardano/assets.{AssetName, PolicyId}
use cardano/transaction.{Transaction}
use contracts_library/settings/utils.{get_settings_datum}
use estela/types.{EstelaConfig, EstelaSettings}

/// Read the config from the reference input holding the settings NFT.
/// `settings_policy` and `settings_token_name` must come from validator
/// parameters, never from a datum or redeemer. Fails if the reference input is
/// missing or malformed.
pub fn read_config(
  tx: Transaction,
  settings_policy: PolicyId,
  settings_token_name: AssetName,
) -> EstelaConfig {
  let datum = get_settings_datum(tx, settings_policy, settings_token_name)
  expect settings: EstelaSettings = datum.current
  settings.config
}
