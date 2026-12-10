# Estela

**Every coin leaves a trail.** Estela helps people paid in crypto get financially ready for a visa: save toward a destination, give the funds the holding period consulates and banks ask for, and prove where the money came from, verifiably on Cardano.

> Built for the Cardano DevX Hackathon 2026. Work in progress.

## Team

- Nahuel Marcilli ([@marili-mn](https://github.com/marili-mn)), solo builder

## Overview

Freelancers in Latin America increasingly get paid in stablecoins, but banks, lenders and consulates ask for evidence that crypto earners cannot easily produce: where the funds came from and how long they have been held. Estela turns that into an on-chain flow:

- **Fuel**: each incoming payment is split, and a share goes to a time-locked vault for the chosen destination.
- **Route**: a live view of how close the vault is to the destination's published financial requirement, with official sources.
- **Estela Pass**: a certificate token that can only be minted when the vault meets the destination rule stored on-chain (contracts-library Settings). Anyone can verify it.

Estela shows public requirements with their official sources. It is not immigration advice, and it never holds user funds.

## Preprod deployment

| Item | Value |
|---|---|
| Script addresses | _pending_ |
| Policy IDs | _pending_ |

## Running it

```bash
cp off-chain/.env.example off-chain/.env.local   # add your keys (gitignored)
just build
just test
just frontend                              # coming soon
```

---

The sections below come from the cardano-init scaffold.

## Architecture

```
estela/
├── Justfile                    # Task orchestration
├── AGENTS.md                   # Guidance for AI coding agents (CLAUDE.md imports it)
├── on-chain/                   # Aiken
├── off-chain/                  # MeshJS (TypeScript)
├── devnet/                     # Yaci DevKit (TypeScript)
├── blueprint/                  # CIP-57 Plutus blueprint (drop or build plutus.json here)
├── spec/                       # Protocol specification (plain Markdown)
└── README.md
```

## Quick Start

```bash
just build    # Build all components (on-chain first, so the blueprint exists)
just test     # Build the blueprint, then run every component's tests in order
just clean    # Remove build artifacts
```

## Development

`build`, `test`, and `clean` run from the top level. Some components also expose a long-running `dev` — a watch mode, a local devnet, or a REPL. Not every component has one (it's optional), so check with `just -f <dir>/Justfile --list` and run it directly, e.g. `just -f <dir>/Justfile dev`.

When a component provisions a local devnet, its `dev` writes the connection details into `.env` and the off-chain component connects to it automatically; with no local devnet it falls back to Demeter's Blockfrost-compatible API (needs `DEMETER_API_KEY`). You never wire this by hand — it follows the presence of `INDEXER_URL` in `.env`.

## On-chain: Aiken

The `on-chain/` directory contains the smart contract logic written in Aiken.

```bash
just build-on-chain
just test-on-chain
```

## Off-chain: MeshJS

The `off-chain/` directory contains the transaction building and submission logic written in TypeScript.

```bash
just build-off-chain
just test-off-chain
```

## Estela on Cardano

The protocol is specified in [`spec/estela.md`](spec/estela.md) and its threats in [`spec/threat-model.md`](spec/threat-model.md).

- `vault` holds time-locked deposits; each deposit is its own UTxO with its own holding period.
- `pass` mints the Estela Pass (CIP-68) only when seasoned deposits meet a route's rule.
- `faucet` mints demo `tUSD` for devnet and preprod.

The route rules and the emergency pause live in a **Settings** instance from IOG's [contracts-library](https://github.com/input-output-hk/contracts-library) (beta, not audited). Its validator ships precompiled in `@contracts-library/meshjs`, so it is not in `blueprint/plutus.json`. Drive everything from the off-chain component:

```bash
just -f off-chain/Justfile settings-init          # launch Settings with the demo routes
just -f off-chain/Justfile faucet 5000            # mint demo tUSD
just -f off-chain/Justfile deposit au-work-holiday-462 5000 60
just -f off-chain/Justfile dev                    # readiness per route
just -f off-chain/Justfile pass au-work-holiday-462
just -f off-chain/Justfile withdraw
just -f off-chain/Justfile pause                  # emergency stop for new Passes
just -f off-chain/Justfile unpause
```
## Devnet: Yaci DevKit

The `devnet/` directory runs a local throwaway chain via Yaci DevKit. `just test-integration` spins it up, runs an integration smoke test, and tears it down; `just -f devnet/Justfile dev` starts a persistent devnet that off-chain components connect to automatically (via `.env`).

```bash
just test-integration
```

## Network

The active network is controlled by a single variable — `CARDANO_NETWORK` in [`.env`](.env) — which every component reads at runtime. This project is generated for **preview**:

```bash
CARDANO_NETWORK=preview
```
To target a different network, edit that one line to `preview`, `preprod`, or `mainnet` and re-run your component's `just` task. Public networks also require a [Demeter](https://demeter.run) API key for that network (`DEMETER_API_KEY`). Put it in `off-chain/.env.local` (gitignored, copied from `off-chain/.env.example`), never in the root `.env`: that file is committed and must hold no secrets.
