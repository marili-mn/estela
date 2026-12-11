# Architecture

## Components

```
frontend/  Next.js (App Router), mobile first, CIP-30 wallet (Lace)
  ├─ pages: Wallet · Fuel · Route · Pass · /verify/[id] (public)
  └─ server routes: provider proxy (key stays server-side) · verification
        │ imports
off-chain/ TypeScript library, hexagonal
  ├─ domain/   pure TS: money (bigint), rules (Strategy per requirement type),
  │            readiness, fuel split, pass eligibility
  ├─ ports/    ChainReader · TxSubmitter · WalletPort · RulesRepo · Clock
  ├─ adapters/ demeter · yaci · cip30 · meshWallet (tests) · jsonRules
  └─ tx/       MeshJS builders: vault, fuel, mintPass, faucet, settings
        │ reads blueprint/plutus.json
on-chain/  Aiken: vault · pass_policy · tusd_faucet (+ contracts-library Settings)
data/      destination rules with official sources (JSON + schema)
devnet/    Yaci DevKit for e2e tests
```

The cardano-init interface contract is kept: components meet only through
`blueprint/plutus.json` and the root `.env`.

## Decisions

| ID | Decision | Why |
|---|---|---|
| ADR-1 | Destination rules live in contracts-library Settings (`settings_typed`), one instance per destination, plus the global pause instance | Library accepts any `Constr(0,[value])`; delayed propose/apply gives time-locked rule changes; scores on the Tools criterion |
| ADR-2 | Custom `vault` + `deposit_policy` instead of library vesting; one UTxO per deposit, no top-ups | Each deposit carries its own honest `lock_start` (cannot be backdated or inherited); it is the new functionality being judged |
| ADR-3 | Own `tUSD` test asset with a capped demo faucet | Deterministic demo with one wallet, no third-party dependency; mainnet would use an existing stablecoin |
| ADR-4 | Next.js with server routes | One app for UI and the provider proxy; `just frontend` stays one command; deployable to AWS Amplify |
| ADR-5 | Hexagonal off-chain domain | Same domain runs in devnet tests, preprod and the browser; adapters swap providers and wallets |
| ADR-6 | Demo routes: Australia Working Holiday, UK Student, Portugal D8 | All three have high-confidence official sources |
| ADR-7 | Toolchain only inside the `estela` Docker project | Reproducible, isolated from other projects, matches the Linux harness |

## Design tokens (mobile first)

Inspired by card-centric fintech apps, with its own identity:

| Token | Value | Use |
|---|---|---|
| `--bg` | `#0B1020` night sky | App background |
| `--surface` | `#141B33` | Cards |
| `--trail` | `#F4F6FB` | Primary text, contrail lines |
| `--accent` | `#FFB020` runway amber | Primary actions, progress |
| `--cleared` | `#2BD576` | Only the "Cleared" state |
| `--danger` | `#FF5A5F` | Errors |
| `--font-display` | Space Grotesk | Headings, numbers |
| `--font-mono` | JetBrains Mono | Amounts, codes, Pass fields |

Shapes: chamfered card corners via `clip-path`; the Pass is a boarding pass with side
notches and a perforated divider. Focus rings are drawn inside the shape so
`clip-path` never hides them. Touch targets at least 44px, bottom dock navigation,
bottom sheets for actions, safe-area insets, `prefers-reduced-motion` respected.
