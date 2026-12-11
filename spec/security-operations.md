# Security operations

How Estela is run safely once it is live: who can do what, how vulnerabilities are handled, what
to do in an incident, and how the attacks a public app faces map to its controls. It complements
the design-time [threat model](threat-model.md).

## Contents

1. [Access matrix](#1-access-matrix)
2. [Vulnerability management](#2-vulnerability-management)
3. [Incident response](#3-incident-response)
4. [MITRE ATT&CK mapping](#4-mitre-attck-mapping)

---

## 1. Access matrix

Least privilege and separation of duties: each identity can do one job, lives in one place, and can
be revoked without touching the others. No identity can both change the route rules and move
user funds; nobody can move user funds at all.

| Identity | Can | Cannot | Lives in | Protection | Revoke or rotate |
|---|---|---|---|---|---|
| Visitor | Read public pages (`/verify`, `/income`), config | Use the provider proxy | Browser | Rate limits per client, 60 s cache | - |
| Signed-in account | Use the provider proxy for its own wallet; ask once for starter funds | Act for another address; choose where starter funds go | Session cookie (12 h) | HMAC-sealed typed token, `__Host-`, `HttpOnly`, `Secure`, `SameSite=strict` | Sign out; rotate `SESSION_SECRET` to end every session |
| In-app account key | Sign the person's own transactions | Leave the device | Browser storage, sealed | PBKDF2-SHA256 600,000 + AES-256-GCM, password of 10+ characters | The 24 recovery words; remove from the device in Settings |
| Settings admin key | Propose and apply route rules, pause new Passes | Withdraw or move anyone's deposits (the vault does not accept it) | Offline, `off-chain/.env.local` on the maintainer's machine | Never on a server, never in CI | Move Settings to a new key or a multisig (roadmap) |
| Demo funder key | Spend its own test ADA to new accounts | Touch rules, deposits or Passes | Amplify secret `DEMO_FUNDER_MNEMONIC` | Test network only, session required, per-address, per-client and daily caps | Delete the secret (starter funds stop); move the remaining test ADA |
| Provider keys | Read the chain and submit transactions | Sign anything | Amplify secrets `DEMETER_API_KEY` / `BLOCKFROST_PROJECT_ID` | Server-side only, format-checked, never logged | Rotate in the provider console, then update the secret and redeploy |
| CI (GitHub Actions) | Build, test, scan | Deploy, read secrets of the app | GitHub | Actions pinned by SHA, read-only token | Repository settings |
| AWS account owner | Everything in the AWS account | - | AWS | Free plan (cannot be billed), MFA on the account | AWS console |
| Amplify compute role | Serve the app | Other AWS resources (none are attached) | AWS IAM, created by Amplify | Managed by Amplify | Amplify console |

Account lifecycle: accounts are created by the person (no sign-up data is stored), changed only by
their own key, and ended by removing them from the device. Permissions above are reviewed at every
release and whenever a secret is added.

## 2. Vulnerability management

A continuous, risk-based loop: find, rate, fix, verify.

**Find.** On every push and pull request: dependency advisories from the OSV database
(osv-scanner, CVE and GHSA ids), static analysis (CodeQL), container and configuration scan
(Trivy), secret scanning (gitleaks), and the validators' failure tests plus the mutation check.
Dependabot proposes patch and minor updates against `develop` every week.

**Rate.** Risk = likelihood × impact. Severity starts from the advisory's CVSS score and is then
adjusted for exposure:

| Where the code runs | Exposure | Adjustment |
|---|---|---|
| Validators on chain | Anyone, forever (a deployed script cannot be patched) | Raise one level |
| Server code (routes, proxy) | Internet-facing | As rated |
| Browser code | Each visitor's own session | As rated |
| Development and test tools | Maintainer's machine and CI only | Lower one level |

**Fix within.**

| Severity | Fix within | Example |
|---|---|---|
| Critical | 48 hours | Remote code execution in a server dependency |
| High | 7 days | Authentication bypass, key exposure |
| Medium | 30 days | Denial of service behind a rate limit |
| Low | Next release | Informational, development-only |

**Verify.** The fix lands with a test or a scan that fails without it, CI must be green, and the
finding is recorded in the threat model (section 7) with the commit that closed it.

## 3. Incident response

Following the NIST SP 800-61 lifecycle. The app holds no user funds and no personal data, so the
assets at stake are the keys in the access matrix, the integrity of the route rules and Passes, and
the availability of the demo.

**Preparation.** Security events are logged as JSON lines without secrets (`securityLog`: refused
sign-ins, proxy refusals, starter-fund refusals). Amplify keeps build and runtime logs and metrics;
the previous deployment is kept for instant rollback. This runbook names every containment switch.

**Detection and analysis.** Signals to watch:

| Signal | Where | Could mean |
|---|---|---|
| Bursts of `proxy_refused` or 429s | Amplify runtime logs | Scanning (T1595) or abuse of the proxy |
| Many `auth_denied` events | Amplify runtime logs | Forged or replayed sign-ins |
| Provider usage spike | Demeter console | A leaked provider key, or a client loop |
| Funder balance dropping fast | Chain explorer | Starter funds abused despite the caps |
| A Pass or rule that does not match the deployment record | `/verify`, `just -f off-chain/Justfile dev` | Rule tampering (admin key) |
| A red security job in CI | GitHub Actions | A new advisory or a leaked secret |

**Containment.** Each switch is independent:

| Switch | Effect | How |
|---|---|---|
| Pause new Passes | Stops minting; withdrawals keep working | `just -f off-chain/Justfile pause` |
| End every session | Everyone must sign in again | Replace `SESSION_SECRET` in Amplify, redeploy |
| Stop starter funds | No more test ADA is sent | Delete `DEMO_FUNDER_MNEMONIC` in Amplify, redeploy |
| Cut the provider | The app stops reading the chain | Rotate the key in the provider console |
| Roll back | The previous build serves traffic | Amplify, Deployments, Instant rollback |

**Eradication and recovery.** Fix the cause with a test that reproduces it, rotate every key that
could have been exposed, redeploy from a green commit, then lift the switches in reverse order and
watch the same signals for a day.

**Lessons learned.** Within a week: a short write-up (timeline, cause, what worked, what was
missing), a new row in the threat model, and a test or CI check that would have caught it earlier.

## 4. MITRE ATT&CK mapping

The techniques a public web app with a blockchain back end most often faces, and the control that
answers each one.

| Tactic | Technique | Estela's control |
|---|---|---|
| Reconnaissance | T1595 Active Scanning | The provider proxy only forwards an allow-list of paths; rate limits per wallet and per client; strict CSP and security headers |
| Initial Access | T1190 Exploit Public-Facing Application | Input validation on every route (schemas, size caps, address checks); CodeQL; no server-side state to corrupt; the chain is re-read on every public check |
| Initial Access | T1195 Supply Chain Compromise | Lockfiles and `npm ci`; versions pinned, majors never auto-updated; base image pinned by digest; downloads checked against SHA-256; actions pinned by SHA |
| Credential Access | T1110 Brute Force | Sign-in is a wallet signature over a one-time challenge, rate-limited; there is no server-side password to guess; a stolen vault costs 600,000 PBKDF2 rounds per guess |
| Credential Access | T1552 Unsecured Credentials | Keys only in Amplify secrets or gitignored files; gitleaks on every push; errors name a variable, never its value |
| Credential Access | T1539 Steal Web Session Cookie | `HttpOnly`, `Secure`, `SameSite=strict`, `__Host-` cookies; strict CSP against script injection |
| Defense Evasion | T1078 Valid Accounts | Session tokens are typed and HMAC-sealed: a challenge token can never pass as a session; sessions expire in 12 hours |
| Impact | T1565 Data Manipulation | Passes and income proofs are recomputed from the chain on every view; route rules change only through Settings with the admin key |
| Impact | T1498 / T1499 Denial of Service | CloudFront in front; rate limits and caches; on the Basic plan Amplify pauses instead of billing, so an attack cannot create costs |
