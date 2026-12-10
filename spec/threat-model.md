# Threat model

Scope: `vault`, `pass`, `faucet`, the off-chain transaction builders and
the frontend's server routes. Every threat below must have at least one failing
test (a transaction that must be rejected) in `on-chain/` or `off-chain/`.

## On-chain

| # | Threat | Mitigation | Test |
|---|---|---|---|
| T1 | Withdraw before `lock_end` | Spend requires validity lower bound `>= lock_end` | `vault_withdraw_early_fails` |
| T2 | Someone else withdraws | Owner signature required on every redeemer | `vault_withdraw_by_stranger_fails` |
| T3 | Backdated deposit (`lock_start` in the past) | `vault` mint requires `lock_start >= validity.upper` | `deposit_backdated_fails` |
| T4 | Fresh funds inherit an old holding period | No top-ups: every deposit is a new UTxO with its own `lock_start` | `pass_counts_only_seasoned_deposits` |
| T5 | Fake deposit without the deposit token | `pass` counts only deposits carrying the authentic token | `pass_fake_deposit_fails` |
| T6 | Dust or extra tokens in a deposit | `vault` mint allows only ADA, the deposit token and the accepted asset | `deposit_extra_token_fails` |
| T7 | Pass minted with fake rules | Settings read only from the UTxO holding the authentic token | `pass_fake_settings_fails` |
| T8 | Pass minted against someone else's deposits | Only deposits of the signing owner are counted | `pass_foreign_deposit_fails` |
| T8b | Pass minted before the holding period | `lower - lock_start >= seasoning_ms` per counted deposit | `pass_too_early_fails` |
| T8c | Withdraw without burning the deposit token | Spend requires burning the deposit token in the same transaction | `vault_withdraw_keeps_token_fails` |
| T9 | Pass minted with too little in the vault | Amount check against `min_amount` of the rule asset | `pass_low_amount_fails` |
| T10 | Pass minted while paused | Settings `pause` must be `False` | `pass_when_paused_fails` |
| T11 | Mint more than one Pass in one go | Exactly one user token and one reference token | `pass_mints_extra_fails` |
| T12 | Validity range manipulation | Use the bound that is unfavorable to the holder; reject infinite bounds | `pass_unbounded_range_fails` |
| T13 | Faucet drained | Per-transaction cap | `faucet_over_cap_fails` |
| T14 | Double satisfaction: one burn releases two deposits | One burn required per vault input | `vault_two_inputs_one_burn_fails` |
| T15 | Reference script hidden in a deposit | Deposit outputs must have no reference script | `deposit_reference_script_fails` |
| T17 | Same Pass name minted twice | Names derive from a seed UTxO that must be spent | `pass_without_seed_input_fails` |
| T16 | Pass data altered after issue | Reference output sits at a script whose spend always fails; datum is recomputed and compared at mint | `pass_tampered_datum_fails`, `pass_reference_is_unspendable` |

## Off-chain and frontend

| # | Threat | Mitigation |
|---|---|---|
| W1 | Provider key leaked to the browser | Key only in server routes; client calls the proxy |
| W2 | Proxy abused as an open relay | Endpoint allowlist, input validation (zod), rate limit |
| W3 | Fake verification result | Verification recomputed server-side from chain data, never from client input |
| W4 | User signs something unexpected | Human-readable summary shown before every wallet signature |
| W5 | Broken rules data yields a false "Cleared" | Rules JSON validated against a schema at load; on-chain rule is the source of truth for the Pass |
| W6 | XSS / clickjacking | Strict CSP, `frame-ancestors 'none'`, no raw HTML injection |
| W7 | Secrets committed | gitleaks in CI and pre-commit; `.env.local` ignored |
| W8 | Vulnerable dependencies | Lockfiles, `npm ci`, osv-scanner, Dependabot |
| W9 | Money rounding errors | All amounts as `bigint` base units |

## Emergency stop

The Settings `pause` flag stops Pass minting. Withdrawals are never
paused: users can always recover their funds after `lock_end`.

## Mutation check

A passing test suite is not enough: a failure test can pass for the wrong reason. `on-chain/scripts/mutation-check.sh` (`just -f on-chain/Justfile mutation`, also run in CI) breaks each validator rule on purpose and fails if no test notices.
