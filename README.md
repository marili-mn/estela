<div align="center">

# ✈️ Estela

**Every coin leaves a trail.**

Paid in crypto? Estela turns it into the proof of funds and income that your bank and your visa ask for, verifiable by anyone on Cardano.

[![ci](https://github.com/marili-mn/estela/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/marili-mn/estela/actions/workflows/ci.yml)
![network](https://img.shields.io/badge/Cardano-preprod-0033ad)
![aiken](https://img.shields.io/badge/on--chain-Aiken-7c3aed)
![mesh](https://img.shields.io/badge/off--chain-MeshJS-0ea5e9)
![next](https://img.shields.io/badge/app-Next.js%2016-111827)
![security](https://img.shields.io/badge/security-STRIDE%20%C2%B7%20OWASP-16a34a)

**Live demo (preprod): [estela.amplify.app](https://estela.amplify.app)** · create an account with a password, or use Lace · Pitch: [estela-pitch.pdf](estela-pitch.pdf)

<sub>Built for the Cardano DevX Hackathon 2026 · Solo builder: Nahuel Marcilli ([@marili-mn](https://github.com/marili-mn))</sub>

</div>

---

## The problem

Freelancers in Latin America are more and more often paid in stablecoins, through apps that are not
banks. When they apply for a work, study or nomad visa, the consulate asks for **bank statements**:
proof of savings held for months, and proof of a steady income. A crypto balance shows neither in a
form a bank or a consulate can read, so the people who most need to move are the ones who cannot
prove they are ready.

## What Estela does

| | |
|---|---|
| 🧭 **Visa routes with official sources** | 50 work, study, working-holiday and nomad routes in 31 countries (Germany's Opportunity Card, Portugal D8, Korea, Malaysia DE Rantau and more), each with what it asks for and the official page it comes from, plus a note on what a tourist visit needs. |
| ⛽ **Fuel** | Every payment you receive can send a share straight into savings for your destination, in the same transaction. |
| 🔒 **A vault where savings age** | Each deposit is locked until a date you choose and builds its own holding period, the "seasoning" that banks and consulates look for. Only you can withdraw, and only after the lock ends. |
| 🎫 **Estela Pass** | A CIP-68 certificate that the chain mints **only** when your seasoned savings meet the destination's rule. Anyone can verify it from a link or a QR code. |
| 🔑 **An account without a seed-phrase wallet** | Create an Estela account with just a password: the app makes your wallet on your device, encrypted with that password, and shows 24 recovery words once. A Cardano wallet extension such as Lace works too. |
| 💸 **Send and receive** | Receive from any Cardano wallet or exchange with your address or a QR code; send tUSD or ADA to another wallet after a review that shows the full address. |
| 📈 **Income proof** | A public page that reads, from the chain, every payment you received from other addresses, month by month: evidence to bring to a bank as source of funds. |

Estela never holds your money or your keys, and it is not immigration advice: it shows public
requirements with their sources.

## How it works

```mermaid
flowchart LR
  C["Client pays<br/>through a link"] -->|"Fuel split"| W["Your wallet"]
  C -->|"share"| V["Vault<br/>(time-locked)"]
  V -->|"seasoning"| P{"Rule met?"}
  S["Settings<br/>route rules"] -. "reference input" .-> P
  P -->|"yes"| PASS["Estela Pass<br/>(CIP-68)"]
  PASS --> VER["Public verification<br/>/verify/&lt;id&gt;"]
  W --> INC["Income proof<br/>/income/&lt;address&gt;"]
```

## Preprod deployment

All validators are live on **preprod**. The route rules live in a contracts-library Settings instance.

| Item | Value |
|---|---|
| Vault (deposit policy and address) | `61b907ce274a04fe0f09d8ba82a8d943c09ceccacaf53f226c14de35`<br/>`addr_test1wpsmjp7wya9qfls0p8vt4q4gm9pup88vet9020ezds2dudg9q89cp` |
| Pass (policy and reference address) | `5ace52ad334714d19150faedf7b73cef48bbdebc3d0ee1c5a310d81c`<br/>`addr_test1wpdvu54dxdr3f5v32rawmaah8nh53w77hs7sacw95vgds8qqez7xg` |
| tUSD faucet (demo asset policy) | `7bb291faf6a207de90df3b1eee07873d22e0000c11ab747d8b50e70c` |
| Settings (policy and address) | `1399f265daf9950607030ea45e0ae60d30b97bcfe171f143eb4f1f1f`<br/>`addr_test1wqfenun9mtue2ps8qv82ghs2ucxnpwtmelshru2rad8378cesvf4c` |
| Settings seed UTxO | `ae5bdae58036b34b141beb1ac0d2a60a4e7bd6f0a4aa27032e7dc665591e4a84#0` |
| Routes with an on-chain rule | `au-work-holiday-462`, `gb-student`, `pt-digital-nomad`, `de-opportunity-card`, `kr-working-holiday` |

The same values are in [`deployments/preprod.json`](deployments/preprod.json); the addresses are
derived from it by `deriveScripts` in the off-chain library.

Each on-chain rule is the route's official requirement converted to US dollars at the reference
rate in [`data/fx-rates.json`](data/fx-rates.json) (European Central Bank, 11 Dec 2026), rounded up
to the next hundred, in tUSD. For the demo, the holding periods are minutes instead of days.

## Quick start

Everything runs in an isolated Docker project (`estela`), as your own user, never as root.

```bash
# 1. Keys (gitignored): a preprod provider key (Demeter or blockfrost.io) and a throwaway
#    test mnemonic
cp off-chain/.env.example off-chain/.env.local

# 2. Build and test everything: validators, off-chain, frontend, devnet end-to-end
docker compose build dev
docker compose run --rm dev just build
docker compose run --rm dev just test

# 3. Run the app on http://localhost:3417 (sign in with a CIP-30 wallet such as Lace, on preprod)
docker compose up web
```

<details>
<summary>Without Docker</summary>

You need Node 26, [`just`](https://just.systems) and [Aiken](https://aiken-lang.org) v1.1.24.

```bash
just build      # on-chain first (it writes the blueprint), then off-chain
just test       # validators, off-chain, frontend, devnet end-to-end
just frontend   # build and serve the app on http://localhost:3000
```

</details>

<details>
<summary>Drive the protocol from the command line</summary>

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

</details>

## Deploy

The live demo runs on the new AWS Amplify, on the free Basic plan. [`amplify.jsonc`](amplify.jsonc)
holds the build; the provider key and `SESSION_SECRET` are Amplify secrets, never files.

```bash
just build    # compiles the validators: the cloud build reuses this tested blueprint
git archive --format=zip -o estela-src.zip HEAD   # tracked files only: no .env, no keys
# add blueprint/plutus.json to the zip, then upload it in the Amplify console
```

## Security

Security runs through every stage, from design to CI and operations. The details are in
[**SECURITY.md**](SECURITY.md), the [**threat model**](spec/threat-model.md) and
[**security operations**](spec/security-operations.md) (access matrix, vulnerability management,
incident response runbook, MITRE ATT&CK mapping).

- **Threat model first.** STRIDE per component, mapped to the OWASP Top 10:2025 and the OWASP Smart
  Contract Top 10. Every on-chain threat has a test that must fail.
- **Mutation check.** CI breaks each validator rule on purpose and fails if no test notices.
- **Pipeline.** gitleaks, osv-scanner, CodeQL and Trivy on every push; actions pinned by SHA;
  dependencies pinned and installed with `npm ci`; base image pinned by digest; non-root containers.
- **App.** Wallet sign-in bound to the payment key, typed HMAC session cookies, an allow-listed
  provider proxy, rate limits, strict security headers, and public proofs recomputed from the chain.

## Project structure

```
estela/
├── on-chain/      Aiken validators: vault, pass, faucet (+ tests and mutation check)
├── off-chain/     MeshJS library and CLI: transactions, Settings, income, sign-in check
├── frontend/      Next.js app: mobile first, also tablet and desktop; EN/ES/PT, light and dark
├── data/          Visa routes with official sources (schema-validated)
├── deployments/   Public deployment records (preprod)
├── devnet/        Yaci DevKit: local chain for end-to-end tests
├── spec/          Protocol specification, architecture and threat model
├── docker/        Development image (non-root)
└── blueprint/     CIP-57 blueprint, written by the on-chain build
```

<details>
<summary>How the components fit together (cardano-init)</summary>

The project was generated by [`cardano-init`](https://github.com/input-output-hk/cardano-init) with
`--contracts-library`. Components talk only through two seams:

- **`blueprint/plutus.json`** is written by the on-chain build and read by the off-chain library.
- **`.env`** carries the connection details. A local devnet writes `INDEXER_URL` during its `dev`;
  when it is blank, the off-chain code and the app use a hosted Blockfrost API: Demeter
  (`DEMETER_API_KEY`) or blockfrost.io (`BLOCKFROST_PROJECT_ID`). Only `.env.example` templates
  are committed.

`build`, `test` and `clean` are the only aggregated targets. Long-running modes live per component:
`just -f <dir>/Justfile --list` shows them.

The network is set by `CARDANO_NETWORK` (default `preprod`). The Settings validator ships precompiled
in `@contracts-library/meshjs`, so it is not in the blueprint. The contracts-library is pre-release
and unaudited: versions are pinned and bumped together.

</details>

## Team

- **Nahuel Marcilli** ([@marili-mn](https://github.com/marili-mn)): product, smart contracts, app and security.

## Credits and pre-existing work

Everything in this repository was written during the hackathon, except the parts below.

| Part | Where it comes from |
|---|---|
| Project scaffold (first commit) | Generated by [`cardano-init`](https://github.com/input-output-hk/cardano-init) with `--contracts-library`: layout, Justfiles, devnet wiring and `AGENTS.md`. Its gift-card example was replaced by Estela's validators |
| Settings validator | [contracts-library](https://github.com/input-output-hk/contracts-library), used precompiled through `@contracts-library/meshjs` and read on-chain with `input-output-hk/contracts-library-aiken` |
| Developer tool files | `CLAUDE.md` (written by the cardano-dev-skills `cardano-context` command) and `frontend/AGENTS.md` (written by `next dev`) |
| Libraries | On-chain: [Aiken stdlib](https://github.com/aiken-lang/stdlib). Off-chain: [MeshJS](https://meshjs.dev), [zod](https://zod.dev), dotenv. App: [Next.js](https://nextjs.org), React, [qrcode](https://github.com/soldair/node-qrcode). Tests: vitest, fast-check. Versions are pinned in the lockfiles |
| Flag images | [flag-icons](https://github.com/lipis/flag-icons) (MIT), license in [`frontend/public/flags/LICENSE`](frontend/public/flags/LICENSE) |
| Fonts | Space Grotesk and JetBrains Mono (SIL Open Font License), through [Fontsource](https://fontsource.org) |
| Visa rules | Compiled from official government pages; every route in [`data/destinations.json`](data/destinations.json) links its source |
