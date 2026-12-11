# Security

[![ci](https://github.com/marili-mn/estela/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/marili-mn/estela/actions/workflows/ci.yml)
![threat model](https://img.shields.io/badge/threat%20model-STRIDE-0b1020)
![OWASP](https://img.shields.io/badge/OWASP-Top%2010%3A2025%20%C2%B7%20SC%20Top%2010-0b1020)
![containers](https://img.shields.io/badge/containers-non--root-0b1020)

Estela holds no one's money and no one's keys. The chain enforces every rule about funds; the
server only signs people in, relays allow-listed reads and recomputes public proofs from the
chain. Security is built into every stage (DevSecOps), not added at the end.

> **Full threat model:** [spec/threat-model.md](spec/threat-model.md): assets, trust boundaries,
> STRIDE per component, OWASP mapping, the review of 11 Dec 2026 and the residual risks.

## Security in every stage

| Stage | What runs | Where |
|---|---|---|
| **Design** | Threat model written before the code; STRIDE per component; every on-chain threat mapped to a test that must fail | [`spec/threat-model.md`](spec/threat-model.md) |
| **Code** | Fail-closed validators, no top-ups, no unbounded time ranges, `bigint` amounts, typed session tokens, payment-key sign-in | `on-chain/`, `off-chain/`, `frontend/src/server/` |
| **Test** | A failure test per threat, plus a **mutation check** that breaks each validator rule on purpose and fails if no test notices | `just test`, `on-chain/scripts/mutation-check.sh` |
| **Commit and CI** | gitleaks (full history), osv-scanner, CodeQL, Trivy config scan; actions pinned by SHA; least-privilege permissions | [`.github/workflows/ci.yml`](.github/workflows/ci.yml) |
| **Supply chain** | Exact versions, `npm ci` from lockfiles, base image pinned by digest, downloads checked against published SHA-256, Dependabot for every ecosystem | `docker/Dockerfile.dev`, [`.github/dependabot.yml`](.github/dependabot.yml) |
| **Runtime** | CSP and security headers, `__Host-` httpOnly cookies, rate limits, short caches, security events logged as JSON | `frontend/next.config.mjs`, `frontend/src/server/` |
| **Operate** | Emergency stop: the Settings `pause` flag stops new Passes; withdrawals are never paused | Settings UTxO |

## Running it safely

| Setting | Why |
|---|---|
| `SESSION_SECRET` (32+ random characters) | Required in production; the server refuses to start a session without it |
| `TRUSTED_PROXY_HOPS` | The number of proxies in front of the app (`1` behind a CDN, `0` when reached directly), so rate limits see the real client |
| `DEMETER_API_KEY` or `BLOCKFROST_PROJECT_ID` | Server-side only, in `off-chain/.env.local` (gitignored). Never in a `NEXT_PUBLIC_` variable. Both are format-checked, and a blockfrost.io id for another network is refused |
| `DEMO_FUNDER_MNEMONIC` | Test network only. A dedicated wallet that sends starter test ADA to new accounts; it is not the Settings admin key and is refused on mainnet |
| In-app accounts | The recovery words stay in the person's browser, sealed with PBKDF2-SHA256 (600,000 iterations) and AES-256-GCM. The server never receives them or the password |
| Containers | Run as your own uid (`ESTELA_UID`/`ESTELA_GID`, default 1000), never as root |

Only `.env.example` templates are committed. Real `.env` and `.env.local` files are ignored by git
and scanned for by gitleaks on every push.

## Scope and limits

- The validators and the `tUSD` demo asset are for devnet and preprod only. They have **not** been
  audited by a third party.
- The contracts-library is pre-release (v0.x) and unaudited; Estela depends on its Settings validator.
- Estela shows public requirements with their official sources. It is not immigration advice.
- The known residual risks, and what to do about each before mainnet, are listed in the
  [threat model](spec/threat-model.md#8-residual-risks).

## Reporting a vulnerability

Please open a **private security advisory** on the GitHub repository (*Security* tab, *Report a
vulnerability*) rather than a public issue. Include the steps to reproduce and the impact you
observed. Use only test wallets and preprod; never probe someone else's deployment.
