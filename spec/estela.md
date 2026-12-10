# Estela protocol

Estela helps people paid in crypto become financially ready for a visa. Funds are
time-locked in a **vault** so they gain the holding period that visas, banks and
lenders ask for, and an **Estela Pass** is minted on-chain only when the vault
meets the published financial rule of a destination. Anyone can verify a Pass
against the chain.

Estela shows public requirements with their official sources. It is not immigration
advice and it never holds user funds.

## Actors

| Actor | Role |
|---|---|
| Holder | Owns a vault, saves into it (directly or through Fuel) and mints Passes. |
| Payer | A client paying the holder through a payment link (Fuel). |
| Admin | Owns the Settings instances: protocol pause flag and destination rules. |
| Verifier | Anyone checking a Pass (accountant, landlord, agency). Read-only. |

## Assets

| Asset | Description |
|---|---|
| `tUSD` | Test stablecoin used on devnet and preprod. Minted by a demo faucet policy capped per transaction. On mainnet this would be an existing stablecoin. |
| Vault funds | `tUSD` (and the min-ADA) locked at the vault script address. |
| Estela Pass | One token per Pass, minted by `pass_policy`. Its datum (CIP-68 reference output) records destination, amount, lock start and lock end. |
| Settings tokens | contracts-library Settings authenticity tokens: one global instance (`pause_protocol`) and one instance per destination rule. |

## Settings (contracts-library, `settings_typed`)

The library validator accepts any value of shape `Constr(0, [value])` and changes it
through a delayed propose/apply flow, so rule changes are time-locked and visible
before they apply.

- **Global instance**: `ProtocolSettings { pause_protocol: Bool }` (already generated).
  While `True`, no Pass can be minted. This is the emergency stop.
- **Destination instances**, one per route, token name = destination id
  (e.g. `au-working-holiday`):

```aiken
pub type DestinationRule {
  rule: Rule,
}

pub type Rule {
  min_amount: Int,          // in tUSD base units
  seasoning_ms: Int,        // minimum time funds must stay locked
  asset_policy: PolicyId,   // accepted asset (tUSD)
  asset_name: AssetName,
}
```

Demo rules on preprod use minutes instead of days for `seasoning_ms`.

## Validators

### Deposits: `vault` (spend) + `deposit_policy` (mint)

Each deposit is its **own UTxO** at the vault address. There is no top-up: adding
money to an old UTxO would let fresh funds inherit an old `lock_start`.

Datum:

```aiken
pub type DepositDatum {
  owner: VerificationKeyHash,
  destination: ByteArray,   // destination id, matches a Settings token name
  lock_start: Int,          // POSIX ms, when the holding period starts
  lock_end: Int,            // POSIX ms, funds cannot leave before this
}
```

`deposit_policy` (parameterized by the vault script hash) mints exactly one
deposit token into each new deposit output. Anyone may create a deposit (a payer
through Fuel, or the owner). It succeeds only if:

1. The token goes to an output at the vault script address with an inline `DepositDatum`.
2. `lock_start >= validity_range.upper`: a deposit can never be backdated.
3. `lock_end > lock_start`.
4. The output holds only ADA, the deposit token and the accepted asset.

`vault` spend redeemer:

- `Withdraw`: only when `validity_range.lower >= lock_end`, signed by the owner,
  and the deposit token is burned in the same transaction.

Rules: fail closed; a deposit without the authentic deposit token is ignored by
`pass_policy` and can be reclaimed by nobody but cannot fake anything.

### `pass_policy` (mint)

Parameters: vault script hash, Settings policy id, global settings token name.

Mints exactly one Pass token (plus its CIP-68 reference token) when **all** hold:

1. The global Settings (reference input) has `pause_protocol == False`.
2. One or more deposits are referenced (reference inputs, not spent), each at the
   vault script, each carrying the authentic deposit token, all with the same
   owner and destination.
3. The transaction is signed by that owner.
4. The destination Settings instance (reference input, authenticated by its token)
   matches the deposits' destination.
5. Only **seasoned** deposits count: `validity_range.lower - lock_start >= rule.seasoning_ms`
   and `lock_end >= validity_range.upper` (still locked). Their summed amount of the
   rule asset is `>= rule.min_amount`.
6. The Pass reference datum records destination, counted amount, the oldest
   `lock_start` counted and the mint time.

Burn: always allowed for the holder (revoking their own Pass).

### `tusd_faucet` (mint, demo only)

Mints at most a fixed cap per transaction to the signer. Clearly labeled as test
asset; never deployed to mainnet.

## Fuel (off-chain)

A payment link builds the payer's transaction with two outputs: a **new deposit**
(`fuel_bps` of the amount, minted through `deposit_policy` with the holder as owner
and `lock_start` at or after the transaction) and the rest to the holder's wallet.
No extra validator: Fuel reuses `deposit_policy`, so its deposits are seasoned
honestly from the moment they are paid.

## Invariants

- Funds in a deposit can only leave to their owner, and never before `lock_end`.
- No deposit can be backdated: `lock_start` is never earlier than the transaction that created it.
- Fresh money never inherits an older holding period (no top-ups).
- A Pass exists only if, at mint time, the seasoned deposits met the destination rule.
- A paused protocol mints no Passes.
- Rule changes go through the Settings delay; they cannot be applied instantly.

## Threats covered by tests

See [`threat-model.md`](threat-model.md).
