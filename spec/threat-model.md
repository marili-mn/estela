# Threat model

Scope: `vault`, `pass_policy`, `tusd_faucet`, the off-chain transaction builders and
the frontend's server routes. Every threat below must have at least one failing
test (a transaction that must be rejected) in `on-chain/` or `off-chain/`.

## On-chain

| # | Threat | Mitigation | Test |
|---|---|---|---|
| T1 | Withdraw before `lock_end` | `Withdraw` requires validity lower bound `>= lock_end` | `vault_withdraw_early_fails` |
| T2 | Someone else withdraws | Owner signature required on every redeemer | `vault_withdraw_by_stranger_fails` |
| T3 | Backdated deposit (`lock_start` in the past) | `deposit_policy` requires `lock_start >= validity.upper` | `deposit_backdated_fails` |
| T4 | Fresh funds inherit an old holding period | No top-ups: every deposit is a new UTxO with its own `lock_start` | `pass_counts_only_seasoned_deposits` |
| T5 | Fake deposit without the deposit token | `pass_policy` counts only deposits carrying the authentic token | `pass_fake_deposit_fails` |
| T6 | Dust or extra tokens in a deposit | `deposit_policy` allows only ADA, the deposit token and the accepted asset | `deposit_extra_token_fails` |
| T7 | Pass minted with fake rules | Destination Settings authenticated by its token | `pass_fake_settings_fails` |
| T8 | Pass minted against someone else's deposits | Deposit owner must sign; all counted deposits share one owner | `pass_foreign_deposit_fails` |
| T8b | Pass minted before the holding period | `lower - lock_start >= seasoning_ms` per counted deposit | `pass_too_early_fails` |
| T8c | Withdraw without burning the deposit token | `Withdraw` requires burning the token in the same transaction | `vault_withdraw_keeps_token_fails` |
| T9 | Pass minted with too little in the vault | Amount check against `min_amount` of the rule asset | `pass_low_amount_fails` |
| T10 | Pass minted while paused | Global `pause_protocol` must be `False` | `pass_when_paused_fails` |
| T11 | Mint more than one Pass in one go | Exactly one user token and one reference token | `pass_mints_extra_fails` |
| T12 | Validity range manipulation | Use the bound that is unfavorable to the holder; reject infinite bounds | `pass_unbounded_range_fails` |
| T13 | Faucet drained | Per-transaction cap | `faucet_over_cap_fails` |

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

The global Settings `pause_protocol` flag stops Pass minting. Withdrawals are never
paused: users can always recover their funds after `lock_end`.
