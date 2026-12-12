# Threat model

> **Scope:** the `vault`, `pass` and `faucet` validators, the off-chain transaction builders, the
> frontend's server routes and public pages, the development image and the CI pipeline.
> **Method:** STRIDE per component, checked against the OWASP Top 10:2025 and the OWASP Smart
> Contract Top 10. **Rule:** every on-chain threat has at least one failing test (a transaction that
> must be rejected), and a mutation check proves each of those tests can fail.

## Contents

1. [Assets and actors](#1-assets-and-actors)
2. [Trust boundaries](#2-trust-boundaries)
3. [STRIDE by component](#3-stride-by-component)
4. [On-chain threats](#4-on-chain-threats)
5. [Off-chain and web threats](#5-off-chain-and-web-threats)
6. [OWASP mapping](#6-owasp-mapping)
7. [Security review of 11 Dec 2026](#7-security-review-of-11-dec-2026)
8. [Residual risks](#8-residual-risks)
9. [Emergency stop and mutation check](#9-emergency-stop-and-mutation-check)

---

## 1. Assets and actors

| Asset | Why it matters |
|---|---|
| Funds in the vault | The person's savings. Only they may take them out, and only after `lock_end`. |
| Estela Pass | A public claim that savings met a rule. It must never be issued for less than the rule asks. |
| Income proof | A public record of payments received. It must never show money that was not a payment. |
| Settings UTxO | The route rules and the pause flag. Only the admin key may change them. |
| Provider key (Demeter) | Pays for every chain read. A leak or a drained quota takes the app down. |
| Session secret | Signs sessions. A leak lets anyone sign in as anyone. |

| Actor | Trust |
|---|---|
| Holder (the person saving) | Trusted for their own wallet only. |
| Payer (a client paying through a link) | Untrusted input: the link is crafted by someone else. |
| Verifier (consulate, bank, anyone with a link) | Untrusted, unauthenticated reader. |
| Admin (Settings key) | Trusted to publish correct rules; cannot touch anyone's funds. |
| Anyone on the internet | Untrusted. Can call every public route and submit any transaction. |

## 2. Trust boundaries

```mermaid
flowchart LR
  subgraph Browser["Browser (untrusted)"]
    UI["Estela UI"]
    W["CIP-30 wallet<br/>(holds the keys)"]
  end
  subgraph Server["Next.js server (trusted)"]
    AUTH["/api/auth/*<br/>challenge · verify · session"]
    PROXY["/api/chain/*<br/>allow-listed proxy"]
    PUB["/verify · /income<br/>public pages"]
  end
  subgraph Chain["Cardano (source of truth)"]
    V["vault"]
    P["pass"]
    S["Settings"]
  end
  BF["Provider (Demeter)<br/>key in hostname"]

  UI -- "signData" --> W
  UI -- "cookie session" --> AUTH
  UI -- "signed-in only" --> PROXY
  PROXY -- "key never leaves" --> BF
  PUB -- "rate-limited, cached" --> BF
  W -- "signed transactions" --> Chain
  BF --- Chain
```

Every crossing is checked on the trusted side: the wallet signs on the browser, but the server checks
the signature; the browser builds transactions, but the validators decide.

## 3. STRIDE by component

| Component | **S**poofing | **T**ampering | **R**epudiation | **I**nformation disclosure | **D**enial of service | **E**levation of privilege |
|---|---|---|---|---|---|---|
| **vault** | Owner signature on every withdrawal (T2) | Datum checked at mint; no backdating (T3); no extra tokens (T6, T15) | Every deposit and withdrawal is a public transaction | Amounts are public by design (stated in the UI) | Dust at the vault address cannot block a deposit: each deposit is its own UTxO | No top-ups (T4); one burn per input (T14) |
| **pass** | Owner signature; only the owner's deposits count (T8) | Reference datum recomputed at mint and unspendable (T16) | The Pass records `issued_at` and the counted amount | — | Pause stops issue only, never withdrawals | Rules only from the authentic Settings token (T7); amount and seasoning checks (T8b, T9) |
| **Settings** | Admin key hash in the deployment | Settings validator (contracts-library) | Every change is a transaction | — | — | Admin can change rules and pause, never move funds |
| **Sign-in** | CIP-30 signature with the address's **payment key** (W10) | HMAC-SHA256 cookies, compared in constant time | Failed sign-ins logged (W14) | Cookies are httpOnly; nothing secret in the body | Rate limit and body cap (W12) | Typed tokens: a challenge never passes as a session (W11) |
| **Chain proxy** | Signed-in wallets only | Allow-list of paths and query values (W2) | Refusals logged | Key only on the server; errors never echoed (W1) | Per-wallet and per-client rate limits | Only read endpoints and `tx/submit` |
| **Public pages** | — | Every figure recomputed from the chain (W3) | — | Only public chain data | Rate limit and 60 s cache (W13) | — |
| **Payment links** | Full receiving address shown before signing (W4) | Every parameter validated; vault owner derived from the address | — | — | — | The wallet signs only what the review showed |
| **CI and image** | Actions pinned to commit SHAs | Lockfiles with `npm ci`; checksum on downloads; base image by digest (W16) | Git history | gitleaks on every push (W7) | — | Containers never run as root (W15) |

## 4. On-chain threats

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
| T16 | Pass data altered after issue | Reference output sits at a script whose spend always fails; datum is recomputed and compared at mint | `pass_tampered_datum_fails`, `pass_reference_is_unspendable` |
| T17 | Same Pass name minted twice | Names derive from a seed UTxO that must be spent | `pass_without_seed_input_fails` |

## 5. Off-chain and web threats

| # | Threat | Mitigation | Evidence |
|---|---|---|---|
| W1 | Provider key leaked to the browser | Key only in server routes; client calls the proxy; errors never echoed | `server/chain.ts`, proxy route |
| W2 | Proxy abused as an open relay | Path and query allow-list, signed-in only, per-wallet and per-client limits | `allowlist.test.ts` |
| W3 | Fake verification result | Verification recomputed server-side from chain data, never from client input | `app/verify/[id]/page.tsx` |
| W4 | User signs something unexpected | Readable summary before every signature; full receiving address on payment links | `TxSheet.tsx`, `pay/page.tsx` |
| W5 | Broken rules data yields a false "Cleared" | Rules JSON validated with a schema at load; the on-chain rule is the source of truth | `destinations.test.ts` |
| W6 | XSS / clickjacking | CSP, `frame-ancestors 'none'`, `X-Frame-Options`, COOP/CORP, no raw HTML from data; proxy answers are always JSON | `next.config.mjs` |
| W7 | Secrets committed | gitleaks on every push over the full history; only `.env.example` templates are committed | `ci.yml`, `.gitleaks.toml` |
| W8 | Vulnerable dependencies | Exact pins, lockfiles installed with `npm ci`, osv-scanner, Dependabot for both packages | `ci.yml`, `dependabot.yml` |
| W9 | Money rounding errors | All amounts are `bigint` base units | `domain.test.ts` |
| W10 | Sign-in with a stake key for someone else's payment key | The signature must also hold for the payment key's enterprise address | `auth.test.ts` |
| W11 | A challenge cookie replayed as a session | Every sealed token carries its kind; a session also needs a valid address | `session.test.ts` |
| W12 | Sign-in endpoints hammered | 20 challenges and 10 checks per minute per client; 8 KB body cap | `api/auth/*` |
| W13 | Public pages used to drain the provider quota | 30 reads per minute per client and a 60 s cache per address or Pass | `server/public-read.ts` |
| W14 | Attacks go unnoticed | Failed sign-ins and refusals logged as JSON lines, with no secrets | `securityLog` |
| W15 | Container escape or root-owned files | Image and compose never run as root; the host user's uid is used | `Dockerfile.dev`, `compose.yaml` |
| W16 | Tampered build inputs | Base image pinned by digest, `just` checked against its published SHA-256, actions pinned by SHA; the Amplify adapter is an exact dev dependency locked with its tree, and the cloud build runs only that installed copy | `Dockerfile.dev`, `ci.yml`, `amplify.jsonc` |
| W17 | Test money shown as income | Transactions that mint tUSD are not payments; the proof says "other addresses", not "other people" | `income.test.ts` |
| W18 | Money sent where it cannot come back (a typo, another network, a smart contract) | The recipient is checked before any transaction is built: bech32 checksum, same network, and a payment key (script addresses are refused, since money sent there without a datum can be locked for good). ADA transfers below 1 ADA are refused. The review step shows the full address and that a transfer cannot be undone, and the wallet shows it again | `recipient.test.ts`, devnet end-to-end test |
| W20 | Recovery words of an in-app account read from the device | The words are sealed with the person's password: PBKDF2-HMAC-SHA256 with 600,000 iterations and a random salt, then AES-256-GCM with a random IV and format-bound additional data. They are never sent to the server, which only ever sees signatures; a wrong password or a changed byte fails the GCM tag; the words are shown once, with a warning; copying them is optional and says to clear the clipboard afterwards | `vault.test.ts` |
| W21 | Starter funds abused or the funder key exposed | A dedicated funder wallet, separate from the Settings admin key: it can only spend its own test ADA. Grants only on a non-mainnet network, only to the signed-in session's address, only when it holds under 5 test ADA; the request body cannot choose the recipient. Asks are limited before any chain read; grants have per-address and per-client caps in each server instance, and a daily ceiling of 60 counted on chain from the funder's own transactions, which every instance shares | `starter.test.ts`, devnet end-to-end test (`sendAdaSplit`) |
| W22 | A dollar figure that looks wrong because the rate moved, or that cannot be checked later | Every converted figure states its rate's date and source, and a Pass's public page lists what was checked: the rule in force at issue (read from the issuing transaction's Settings reference input, not today's), the period counted, and the official requirement with the exact rates used. Rates older than 7 days are flagged. On-chain rules are in dollars and never depend on a rate | `fx.test.ts`, `estela.test.ts` (`readRuleAtIssue`) |
| W19 | A provider key that is malformed or for the wrong network | Both provider keys are format-checked before use; a blockfrost.io id for another network is refused; errors name the variable, never its value; the blockfrost.io id travels in a header, never in a URL | `provider.test.ts`, `chain.test.ts` |

## 6. OWASP mapping

### OWASP Top 10:2025 (web)

| Category | How Estela answers it |
|---|---|
| A01 Broken Access Control | Proxy requires a session; typed tokens (W11); the chain enforces every money rule |
| A02 Security Misconfiguration | Security headers and CSP, `poweredByHeader: false`, no default secret in production (`SESSION_SECRET` required) |
| A03 Software Supply Chain Failures | SHA-pinned actions, digest-pinned image, checksum-verified downloads, `npm ci`, osv-scanner, Dependabot, install scripts not run by default |
| A04 Cryptographic Failures | HMAC-SHA256 with a 32+ character secret, constant-time compare, `__Host-` cookies over HTTPS in production |
| A05 Injection | No SQL or shell; provider paths built only from allow-listed, character-checked segments; React escapes all text |
| A06 Insecure Design | Threat model first, fail-closed validators, stateless server, non-custodial by design |
| A07 Authentication Failures | Signed one-time challenge bound to the host, payment-key check (W10), rate limits (W12), 12 h sessions |
| A08 Software or Data Integrity Failures | Rules data schema-validated (W5); Pass data immutable on chain (T16); income recomputed from the chain (W17) |
| A09 Security Logging and Alerting Failures | Structured security events (W14); CI fails on any finding |
| A10 Mishandling of Exceptional Conditions | Every provider error becomes a plain message; validators fail closed on missing data or infinite ranges |

### OWASP Smart Contract Top 10 (on-chain)

| Category | How Estela answers it |
|---|---|
| SC01 Access Control | Owner signature on withdraw and Pass issue (T2, T8); admin limited to Settings |
| SC02 Price Oracle Manipulation | No price oracle: rules are fixed amounts of a named asset |
| SC03 Logic Errors | Failure test per rule and a mutation check that breaks each rule on purpose |
| SC04 Lack of Input Validation | Datums decoded with `expect` into typed records; only allowed assets (T6, T15) |
| SC05 Reentrancy | Not applicable to eUTxO: a transaction sees a fixed set of inputs; double satisfaction is covered (T14) |
| SC06 Unchecked External Calls | No calls: Settings is a reference input checked by its token (T7) |
| SC07 Flash Loan Attacks | Funds count only after a holding period and while still locked (T4, T8b) |
| SC08 Integer Overflow | Aiken integers are unbounded; off-chain amounts are `bigint` (W9) |
| SC09 Insecure Randomness | No randomness: Pass names derive from a spent seed UTxO (T17) |
| SC10 Denial of Service | Each deposit is its own UTxO; withdrawals are never paused |

## 7. Security review of 11 Dec 2026

A manual review of every server route, public page, validator, the CI pipeline and the image,
before the first merge to `main`. All findings are fixed and covered by a test or a CI check.

| Id | Finding | Severity | Fix |
|---|---|---|---|
| H1 | A sign-in challenge (free to anyone) was accepted as a session cookie, opening the provider proxy without a wallet | Medium | Typed tokens and address check (W11) |
| H2 | A stake-key signature was accepted for a base address built on someone else's payment key | Low | Payment-key check (W10) |
| H3 | `/income` and `/verify` had no limit: one visit costs up to 42 provider calls | Medium | Rate limit and cache (W13) |
| H4 | Test money minted straight to a person counted as income, and the page claimed "other people" | Medium | Mint detection and accurate wording (W17) |
| H5 | Sign-in routes had no rate limit or body cap | Low | W12 |
| H6 | The development image and CI ran as root | Low | W15 |
| H7 | Base image by tag only, `just` downloaded without a checksum, `npm install` instead of `npm ci`, frontend missing from Dependabot | Low | W16, W8 |
| H8 | The root `.env` was committed (empty, generated by cardano-init) | Info | Removed and ignored; templates only (W7) |
| H9 | gitleaks flagged the public `authKeyHash` in the deployment record | False positive | Narrow allow-list for `deployments/*.json` |
| H11 | CodeQL: a polynomial regular expression trimmed zeros in `formatUnits`; amount text from payment links had no length limit | Low | Linear loop instead of the regex; amounts capped at 40 characters (`domain.test.ts`) |
| H10 | A Pass transaction referenced every counted deposit: many small Fuel shares could push it past the size or execution limits (eUTxO class "unbounded inputs") | Low | At most 30 deposits, largest first (`MAX_PASS_DEPOSITS`, `domain.test.ts`) |
| H12 | Final pre-freeze review: starter-fund caps lived in one server instance's memory, so on a host with several instances fresh accounts could empty the funder | Low | Daily ceiling counted on chain from the funder's transactions (W21, `starter.test.ts`) |
| H13 | The starter route read the chain before any limit: one session could spend provider reads without bound | Low | Asks limited per account and per network address before the read (W21, `starter.test.ts`) |
| H14 | The cloud build fetched the Amplify adapter's dependencies at build time, outside any lockfile, in a build that holds the secrets | Low | Exact dev dependency (1.1.0, no known advisories in its tree) locked in the frontend lockfile; the build runs only the installed copy (W16) |

### Validators against the eUTxO vulnerability classes

The three validators were checked one by one against the 33 eUTxO exploit classes of the
`review-contract` checklist (cardano-dev-skills), which draws on the Cardano Developer Portal
vulnerability reference, MLabs, Vacuumlabs and Plutonomicon.

| Class | Result |
|---|---|
| Double satisfaction | Pass: owner signature and one burn per vault input, counted by payment credential (T14) |
| Datum hijacking, mangled addresses | Pass: deposits and Pass references sit at the exact script address; full-address equality |
| Infinite minting, other token name | Pass: the whole per-policy mint is destructured; Pass names come from a spent seed (T11, T17) |
| Token dust (unbounded value) | Pass: deposits hold only ADA, the deposit token and tUSD (T6) |
| Reference input confusion, UTxO authentication | Pass: Settings by its NFT, deposits by their token (T5, T7) |
| Time range manipulation, deadlines | Pass: the holder-unfavourable bound everywhere; infinite bounds fail (T1, T3, T12) |
| Multipurpose purpose confusion | Pass: each handler checks its own rules; the fallback fails |
| Unconstrained signed quantity | Pass: amounts come from values, never from a datum |
| Unbounded inputs | Fixed off-chain (H10) |
| Locked value | By design: a Pass reference output is unspendable (T16); value sent to the vault without a deposit token cannot be withdrawn |

### Methods used

- **STRIDE** per component (section 3) and the **OWASP Top 10:2025** and **Smart Contract Top 10**
  (section 6).
- **OWASP SCSVS / SCSTG** as the scope checklist for the contracts, and **CIP-52** audit practice:
  adversarial tests independent of the project's own transaction builder (failure tests per threat
  and the mutation check).
- A line-by-line manual review of every server route and page, the CI workflow and the image.

## 8. Residual risks

| Risk | Why it stays | Owner action |
|---|---|---|
| `script-src 'unsafe-inline'` in the CSP | Next.js hydration and the theme script are inline; nonces need middleware on every page | Move to a nonce-based CSP before mainnet |
| Rate limits and caches live in memory | Each server instance counts on its own | Use a shared store (or the CDN's limits) when running more than one instance |
| `TRUSTED_PROXY_HOPS` must match the deployment | A wrong value lets a client forge its address for the limits | Set it to the number of proxies in front of the app |
| Admin key controls the rules | Contracts-library Settings is admin-governed | Keep the key offline; move to a multisig before mainnet |
| contracts-library is pre-release | Estela depends on its Settings validator | Pin versions; re-audit on every bump |
| Income proof shows addresses, not identities | A chain cannot tell a client from a second wallet of the same person | Stated on the page; read with invoices or a contract |
| A Pass's `issued_at` is the validity lower bound | A wide range can only date the Pass earlier, which makes its claim weaker, never stronger | Cap the validity-range width in `pass` at the next redeploy |
| Failure tests are example-based | They cover each rule at chosen points, not every input | Add Aiken property tests (fuzzing) for the time and amount rules |
| A backup file is the sealed vault | Whoever gets the file can try passwords offline | PBKDF2-SHA256 600,000 iterations and a 10-character minimum; the file is opened only after the password checks and the words give the address it names, and a file over 16 KB or of another format is refused |
| Copied recovery words sit in the clipboard | Other apps on the device can read the clipboard | The copy button is optional and tells the person to clear the clipboard; writing the words on paper stays the advice |
| In-app account keys live in the browser | Script running on the origin (an XSS, a malicious extension) could read the sealed vault and capture the password as it is typed; a weak password can be guessed offline from a stolen vault | A nonce-based CSP, passkeys (WebAuthn PRF) instead of a password, and hardware wallets for larger amounts before mainnet |
| Starter-fund caps live in memory | Each server instance counts on its own, so many instances could each grant their daily share | The balance check stops repeat grants to one address; the funder holds test ADA only; turn it off by deleting the secret |
| No third-party audit | Hackathon scope | Audit before any mainnet deployment |

## 9. Emergency stop and mutation check

**Emergency stop.** The Settings `pause` flag stops Pass minting. Withdrawals are never paused:
users can always recover their funds after `lock_end`.

**Mutation check.** A passing test suite is not enough: a failure test can pass for the wrong
reason. `on-chain/scripts/mutation-check.sh` (`just -f on-chain/Justfile mutation`, also run in CI)
breaks each validator rule on purpose and fails if no test notices.
