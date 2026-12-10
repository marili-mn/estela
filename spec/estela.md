# Estela protocol

Estela helps people paid in crypto become financially ready for a visa. Funds are
time-locked in a **vault** so they gain the holding period that visas, banks and
lenders ask for, and an **Estela Pass** is minted on-chain only when the vault
meets the published financial rule of a route. Anyone can verify a Pass against
the chain.

Estela shows public requirements with their official sources. It is not immigration
advice and it never holds user funds.

Source of truth for the code: `on-chain/validators/` (`vault.ak`, `pass.ak`,
`faucet.ak`) and `on-chain/lib/estela/`. This document and the code change together.

## Actors

| Actor | Role |
|---|---|
| Holder | Owns deposits, saves into them (directly or through Fuel) and mints Passes. |
| Payer | A client paying the holder through a payment link (Fuel). |
| Admin | Owns the Settings instance: pause flag and the list of routes. |
| Verifier | Anyone checking a Pass (accountant, landlord, agency). Read-only. |

## Assets

| Asset | Description |
|---|---|
| `tUSD` | Test stablecoin for devnet and preprod, minted by `faucet` (capped per transaction). On mainnet an existing stablecoin would be used. |
| Deposit token | `vault` policy, name `deposit`, one per deposit UTxO. Proves a vault UTxO was created through the rules below. |
| Estela Pass | CIP-68 pair minted by `pass`: reference token (label 100) locked forever at the `pass` address, user token (label 222) in the holder's wallet. Both names end with 28 bytes taken from a seed UTxO the minting transaction spends (27 bytes of its tx id plus its index), so every Pass name can be minted only once. |
| Settings token | contracts-library `settings_typed` authenticity token. One Settings instance holds the whole configuration. |

## Settings (contracts-library, `settings_typed`)

One Settings instance holds the configuration of the protocol. The library validator
accepts any value of shape `Constr(0, [value])` and changes it through a delayed
propose/apply flow, so changes to rules are time-locked and visible before they apply.

```aiken
pub type EstelaSettings { config: EstelaConfig }

pub type EstelaConfig {
  pause: Bool,        // emergency stop for new Passes
  routes: List<Route>,
}

pub type Route {
  id: ByteArray,        // e.g. "au-work-holiday-462"
  min_amount: Int,      // base units of the route asset
  seasoning_ms: Int,    // minimum time a deposit must have been locked
  asset_policy: PolicyId,
  asset_name: AssetName,
}
```

Demo routes on preprod use minutes instead of days for `seasoning_ms`.

## Validators

### `vault(accepted_policy, accepted_name)`: mint + spend, one script hash

Each deposit is its **own UTxO** at the vault address. There is no top-up: adding
money to an old UTxO would let fresh funds inherit an old `lock_start`.

```aiken
pub type DepositDatum {
  owner: VerificationKeyHash,
  route_id: ByteArray,
  lock_start: Int,   // POSIX ms, never earlier than the transaction that created it
  lock_end: Int,     // POSIX ms, funds cannot leave before this
}
```

**mint `Create`**: anyone may create a deposit (the owner, or a payer through Fuel).
Exactly one `deposit` token is minted and it must sit in exactly one output at the
vault address, with an inline `DepositDatum`, no reference script, and holding only
ADA, that one deposit token and the accepted asset. Also `lock_start >= validity.upper`
(cannot be backdated; unbounded ranges fail) and `lock_end > lock_start`.

**mint `Burn`**: the deposit token can only be burned (negative quantity).

**spend**: the owner signs, `validity.lower >= lock_end`, and the deposit token of
**every** vault input in the transaction is burned in the same transaction (one burn
per input, so one burn cannot release two deposits).

### `pass(vault_hash, settings_policy, settings_token_name)`: mint + spend

**mint `Issue { owner, route_id, seed }`** succeeds only when all hold:

1. The Settings reference input (authenticated by its token) has `pause == False`
   and contains a route with `id == route_id`.
2. `owner` signs the transaction and the transaction spends the `seed` UTxO.
3. Among the **reference inputs**, only deposits that sit at the vault address, carry
   the authentic deposit token, belong to `owner`, match `route_id`, have been locked
   long enough (`validity.lower - lock_start >= seasoning_ms`) and are still locked
   (`lock_end >= validity.upper`) count. Their summed amount of the route asset is
   `>= min_amount`.
4. Exactly two tokens are minted (reference and user) and the reference output at the
   `pass` address carries an inline CIP-68 datum equal to the one the policy computes:
   name, version, route id, owner, counted amount, oldest `lock_start`, `issued_at`.

**mint `Revoke`**: holders may burn (negative quantities only).

**spend**: always fails, so the Pass data can never change.

### `faucet(cap)`: mint only, demo asset

Mints `tUSD` up to `cap` per transaction. Burning is allowed. Never deployed to mainnet.

## Fuel (off-chain)

A payment link builds the payer's transaction with two outputs: a **new deposit**
(`fuel_bps` of the amount, created through `vault` mint with the holder as owner and
`lock_start` at or after the transaction) and the rest to the holder's wallet. No extra
validator: Fuel reuses the vault, so its deposits are seasoned honestly from the moment
they are paid.

## Invariants

- Funds in a deposit leave only to their owner, and never before `lock_end`.
- No deposit can be backdated and fresh money never inherits an older holding period.
- A Pass exists only if, at mint time, seasoned deposits met the route rule.
- A paused protocol mints no Passes; withdrawals are never paused.
- Rule changes go through the Settings delay; they cannot be applied instantly.

## Threats covered by tests

See [`threat-model.md`](threat-model.md).
