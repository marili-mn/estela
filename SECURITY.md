# Security

Estela is built with security in every stage of development (DevSecOps).

## How security is built in

| Stage | Practice |
|---|---|
| Design | [Threat model](spec/threat-model.md) written before the code; every threat maps to a test that must fail. |
| Code | Fail-closed validators, minimal trust assumptions, no top-ups, no unbounded time ranges. Amounts are integers (`bigint`), never floats. |
| Test | Unit and failure tests for each threat, plus a **mutation check** (`on-chain/scripts/mutation-check.sh`) that breaks each rule on purpose and verifies a test notices. |
| Commit and CI | Secret scanning (gitleaks), dependency advisories (osv-scanner), static analysis (CodeQL), container and config scanning (Trivy), actions pinned to commit SHAs, least-privilege workflow permissions, Dependabot. |
| Release | Final audit pass with static analysis and a manual review against Cardano-specific vulnerability classes before the submission is frozen. |
| Operate | Emergency stop: the `pause` flag in the Settings stops new Passes. Withdrawals are never paused. |

## Scope and limits

- The validators and `tUSD` demo asset are for devnet and preprod only. They have **not** been audited by a third party.
- The contracts-library is pre-release (v0.x) and unaudited; Estela depends on its Settings validator.
- Estela shows public requirements with their official sources and is not immigration advice. It never holds user funds.

## Reporting a vulnerability

Please open a private security advisory on the GitHub repository (Security tab, "Report a vulnerability") rather than a public issue.
