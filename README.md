<p align="center">
  <a href="https://signcerely.site"><img src="docs/readme/banner.png" alt="Signcerely: Mean it once. We'll remember." width="100%" /></a>
</p>

<p align="center">
  🌐 <a href="https://signcerely.site"><b>signcerely.site</b></a>
</p>

<p align="center">
  <img alt="Stellar Soroban" src="https://img.shields.io/badge/Stellar-Soroban-1f6fd6?style=flat-square" />
  <img alt="Next.js 16" src="https://img.shields.io/badge/Next.js-16-12305c?style=flat-square" />
  <img alt="Supabase" src="https://img.shields.io/badge/Supabase-Postgres-1f9d61?style=flat-square" />
  <a href="https://github.com/kylavaloria/signcerely/actions/workflows/app.yml?query=branch%3Amain"><img alt="App checks" src="https://github.com/kylavaloria/signcerely/actions/workflows/app.yml/badge.svg?branch=main" /></a>
  <a href="https://github.com/kylavaloria/signcerely/actions/workflows/contract.yml?query=branch%3Amain"><img alt="Contract tests" src="https://github.com/kylavaloria/signcerely/actions/workflows/contract.yml/badge.svg?branch=main" /></a>
  <a href="https://github.com/kylavaloria/signcerely/actions/workflows/e2e.yml?query=branch%3Amain"><img alt="End-to-end tests" src="https://github.com/kylavaloria/signcerely/actions/workflows/e2e.yml/badge.svg?branch=main" /></a>
  <a href="https://github.com/kylavaloria/signcerely/actions/workflows/testnet-integration.yml?query=branch%3Amain"><img alt="Testnet integration" src="https://github.com/kylavaloria/signcerely/actions/workflows/testnet-integration.yml/badge.svg?branch=main" /></a>
  <img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-ffdd1f?style=flat-square" />
</p>

### ⭐ Watch the 1-minute pitch

https://github.com/user-attachments/assets/72065a49-d7d2-43a6-ab29-c9c2296fe0ea

<br />

<table>
<tr>
<td width="50%" valign="top">

### ⚠️ The problem

Agreements between freelancers, landlords, small businesses and friends are signed
over email attachments, chat screenshots, or e-signature tools that charge per
document.

When there's a dispute, there's no easy, neutral way to prove **who** signed
**which version** and **when**. The record lives on one company's servers, and a
PDF can be edited after the fact with nobody able to tell.

</td>
<td width="50%" valign="top">

### 💡 The objective

Make signing an agreement as simple as sending an email, while leaving a
permanent, public proof on Stellar that anyone can check for free.

- Send a PDF and choose who signs, and in what order
- Each person signs with their own wallet, and only the invited person can sign their spot
- Everyone gets the final signed copy
- Anyone can upload a copy and confirm it's the exact signed version, no account needed

</td>
</tr>
</table>

<br />

<h2 align="center">📂 Contents</h2>

<div align="center">
<table>
<tr>
<td width="260" valign="top">
<b>Product</b><br />
<a href="#-how-it-works">📘 How it works</a><br />
<a href="#-features">✨ Features</a><br />
<a href="#-security-and-privacy">🔒 Security and privacy</a><br /><br />
<b>Technical</b><br />
<a href="#-architecture">💠 Architecture</a><br />
<a href="#-tech-stack">💎 Tech stack</a><br />
<a href="#-repo-layout">📁 Repo layout</a><br />
<a href="#-smart-contract">🔷 Smart contract</a>
</td>
<td width="260" valign="top">
<b>Develop</b><br />
<a href="#-run-it-locally">⚡ Run it locally</a><br />
<a href="#-testing">🔹 Testing</a><br />
<a href="#-cicd">🔄 CI/CD</a><br /><br />
<b>More</b><br />
<a href="#-limitations">🚧 Limitations</a><br />
<a href="#-about-the-builder">🏆 About the builder</a><br />
<a href="#-license">📒 License</a><br />
<a href="CONTRIBUTING.md">🤝 Contributing</a><br />
<a href="SECURITY.md">🔐 Security policy</a>
</td>
</tr>
</table>
</div>

<br />

<a id="how-it-works"></a>

## 📘 How it works

The PDF never goes on-chain. Stellar keeps a small, permanent record: the
fingerprint of the original file, who signed which spot and when, and the
fingerprint of the final signed copy.

<table>
<tr>
<td width="38%" valign="top">

#### 1 · Upload

Drop in a PDF, give it a title and a one-line summary of what people are
agreeing to. Signers will see exactly this file.

</td>
<td><img src="docs/readme/step-1-upload.gif" alt="Uploading a PDF" /></td>
</tr>
<tr>
<td valign="top">

#### 2 · Choose who signs

Add the signers' names and emails, then pick **one after another** (each person
is invited when it's their turn) or **all at once**.

</td>
<td><img src="docs/readme/step-2-signers.gif" alt="Adding signers and signing order" /></td>
</tr>
<tr>
<td valign="top">

#### 3 · Place signature boxes

Click the page to put each person's box where their signature goes. The date is
added under every signature automatically.

</td>
<td><img src="docs/readme/step-3-boxes.gif" alt="Placing signature boxes on the page" /></td>
</tr>
<tr>
<td valign="top">

#### 4 · Review and send

Check everything, then approve once in your wallet. The original's fingerprint
is recorded on Stellar and the file is locked, so everyone signs the same version.

</td>
<td><img src="docs/readme/step-4-send.gif" alt="Review before sending" /></td>
</tr>
<tr>
<td valign="top">

#### 5 · Sign

Each person gets an email when it's their turn, draws or uploads their
signature, and approves it in their Varial wallet.

</td>
<td><img src="docs/readme/step-5-sign.gif" alt="Signing a document" /></td>
</tr>
<tr>
<td valign="top">

#### 6 · Everyone gets the signed copy

When the last person signs, the final PDF (every signature, date and a summary
page) is created, its fingerprint is recorded, and everyone is emailed.

</td>
<td><img src="docs/readme/step-6-signed-copy.gif" alt="Completed document" /></td>
</tr>
<tr>
<td valign="top">

#### 7 · Anyone can verify

Upload a copy on the Verify page. It's checked against Stellar right in the
browser and the file never leaves the device.

</td>
<td><img src="docs/readme/step-7-verify.gif" alt="Verifying a signed copy" /></td>
</tr>
</table>

<br />

<a id="features"></a>

## ✨ Features

<table>
<tr>
<td width="50%" valign="top">
<img src="docs/readme/dashboard.jpg" alt="Dashboard" />
<p><b>One place for everything.</b> Tabs for waiting for your signature, waiting for others, drafts, and completed and closed, with search, a "Sent by" filter and pages of 6.</p>
</td>
<td width="50%" valign="top">
<img src="docs/readme/document.jpg" alt="Document page" />
<p><b>Follow every step.</b> See who has signed, who's next, send reminders, copy an invite link, or cancel while it's still waiting.</p>
</td>
</tr>
</table>

| Feature | What it does |
|---|---|
| **Signature input** | Draw it or upload a photo, and save it for next time |
| **Email notifications** | Invites, "your turn", reminders, declines, cancellations and "everyone has signed" |
| **Signing order** | One after another, or all at once |
| **Signers** | 2 to 20 per document; you can include yourself |
| **Signature boxes** | Placed on any page, or skipped so signatures go on the summary page |
| **Decline** | Signers can decline with a reason; the sender is emailed |
| **Cancel** | Senders can cancel while a document is waiting |
| **Drafts** | Save and come back to any step |
| **Signed copy** | Every signature and date stamped on the PDF, plus a summary page with names, emails and wallets |
| **Verify** | Public page and per-document record page, no account needed |
| **Wallet sign-in** | Sign in by signing a short message in Varial; no password |

<br />

## 🔒 Security and privacy

- **Only fingerprints go on-chain.** The PDF and signature images stay in private storage.
- **Invites are personal.** Each signing spot has a one-time invite key. The link proves the invite was received, and signing also requires the account whose email the invite was sent to.
- **Documents are private.** Only the sender and the invited signers can open a document. Anyone else, signed in or not, sees only who invited whom.
- **One confirmed email per account.** An email address can be confirmed on one account only.
- **One wallet per spot.** The contract binds each spot to the wallet that signed it, and a wallet can't sign twice on the same document.

<br />

## 💠 Architecture

### System

The browser talks to the Next.js server, except for PDF uploads and downloads, which go straight to private storage through short-lived links the server creates. Only the server holds the database key and talks to the contract.

<p align="center">
  <img src="docs/readme/architecture.png" alt="Signcerely system architecture: the browser web app and Varial wallet, the Next.js server on Vercel, Supabase storage and Postgres, the Soroban signing contract on Stellar testnet, and Resend for email" width="100%" />
</p>

### Signing flow

From sending a document to anyone checking the signed copy.

```mermaid
%%{init: {"theme":"base","themeVariables":{"primaryColor":"#eef4fd","primaryTextColor":"#12305c","primaryBorderColor":"#1f6fd6","lineColor":"#2f7ae5","textColor":"#2f7ae5","edgeLabelBackground":"#ffdd1f","clusterBkg":"#f7faff","clusterBorder":"#1f6fd6","titleColor":"#12305c","actorBkg":"#1f6fd6","actorBorder":"#12305c","actorTextColor":"#ffffff","actorLineColor":"#2f7ae5","signalColor":"#2f7ae5","signalTextColor":"#2f7ae5","noteBkgColor":"#ffdd1f","noteBorderColor":"#c9a800","noteTextColor":"#12305c","sequenceNumberColor":"#ffffff"}}}%%
sequenceDiagram
  autonumber
  participant Sender
  participant App as Signcerely
  participant Chain as Signing contract
  participant Signer
  participant Anyone

  Sender->>App: Upload PDF, choose signers and order
  App->>Sender: Transaction to approve
  Sender->>App: Approved in wallet
  App->>Chain: create(PDF fingerprint, invite keys, order)
  App->>Signer: Invite email with a one-time link

  Signer->>App: Opens link, signs in, draws signature
  App->>Signer: Transaction to approve
  Signer->>App: Approved in wallet + invite proof
  App->>Chain: sign(spot, proof, signature fingerprint)
  Note over App,Chain: Contract checks the proof, the wallet,<br/>and that it's this signer's turn
  App->>Signer: Next signer is emailed (repeat)

  Note over App,Chain: Last signer: the app stamps the final PDF<br/>and its fingerprint goes on-chain too
  App->>Sender: Signed copy for everyone

  Anyone->>App: Drop a PDF on /verify (fingerprint only)
  App->>Chain: find_by_hash(fingerprint)
  Chain-->>Anyone: Who signed, in what order, and when
```

<br />

## 💎 Tech stack

<table>
<tr><td><b>Web app</b></td><td>Next.js 16 (App Router), React 19, TypeScript</td></tr>
<tr><td><b>Blockchain</b></td><td>Stellar Soroban smart contract (Rust, <code>soroban-sdk</code> 28), <code>@stellar/stellar-sdk</code></td></tr>
<tr><td><b>Wallet</b></td><td>Varial (<code>@stellar/varial-sdk</code>)</td></tr>
<tr><td><b>Database and files</b></td><td>Supabase (Postgres + Storage), server-side access only</td></tr>
<tr><td><b>PDF</b></td><td><code>pdf-lib</code> to stamp signatures, <code>pdfjs-dist</code> to preview</td></tr>
<tr><td><b>Email</b></td><td>Resend</td></tr>
<tr><td><b>Hosting</b></td><td>Vercel</td></tr>
<tr><td><b>Tests</b></td><td>Vitest, Rust contract tests, Playwright end-to-end</td></tr>
</table>

<br />

## 📁 Repo layout

| Path | What it is |
|---|---|
| `app/` | Next.js web app |
| `app/e2e/` | End-to-end tests |
| `contracts/signing/` | Soroban smart contract (baseline, used by the live app) |
| `contracts/signing-roles/` | Role-enforced Soroban contract (Approver, Signer, Witness) |
| `docs/DEPLOYMENTS.md` | Testnet contract IDs, Wasm hashes and deploy links |
| `supabase/` | Database migrations and local config |
| `scripts/` | Contract deploy scripts |
| `.github/workflows/` | CI/CD workflows (see [CI/CD](#-cicd)) |

<br />

<a id="smart-contract"></a>

## 🔷 Smart contract

This table describes the baseline contract that signcerely.site uses today.

| Function | Who calls it | Notes |
|---|---|---|
| `create(sender, doc_id, original_hash, invite_keys, in_order)` | Sender | 2–20 unique invite keys; id and fingerprint must be new |
| `sign(signer, doc_id, slot, invite_proof, image_hash, final_hash?)` | Invitee | `final_hash` only on the last signature; one wallet per document |
| `decline(signer, doc_id, slot, invite_proof)` | Invitee | Stops the document |
| `cancel(sender, doc_id)` | Sender | Only while pending |
| `invite_message(doc_id, slot, signer)` | Anyone (read) | The exact bytes an invite proof signs |
| `get_document(doc_id)` | Anyone (read) | Status, invite keys, fingerprints, times |
| `get_signatures(doc_id)` | Anyone (read) | One entry per slot: wallet, image fingerprint, time |
| `find_by_hash(hash)` | Anyone (read) | `Original(id)`, `Final(id)` or `None` |

Events are emitted for every step: `doc/created`, `doc/signed`, `doc/completed`, `doc/declined`, `doc/cancelled`.

<details>
<summary><b>How invites work on-chain</b></summary>
<br />

People are invited by email and may not have a wallet yet, so the app makes a
one-time invite key per spot. Only its public half goes on-chain; the secret half
is in that person's invite link. When they sign, their browser uses the secret to
sign a short message naming their wallet, and the wallet approves the
transaction. The contract checks both, checks it's their turn, and binds that
wallet to the spot. A copied proof is useless to anyone else because it names the
invitee's wallet.

</details>

**Deployment:** see the contract ID in `.env.example` and on
[Stellar Expert](https://stellar.expert/explorer/testnet/contract/CDS3E7DNMFRC6XOJXK3F5ID32Y36RGR3PAXKZOR3NC3AYSERIO2XQ4ZV).
Each user pays their own small network fee in XLM.

### Role-enforced contract (testnet)

Each participant is an Approver, a Signer or a Witness bound to a Signer. All Approvers approve before anyone signs, and a Witness signs only after their Signer. Copy-Only recipients are off-chain: they have no spot on the contract and get the signed copy by email. The app switches to this contract in a later update; documents already created on the baseline contract stay on it and stay verifiable.

| Function | Who calls it | Notes |
|---|---|---|
| `create(sender, doc_id, original_hash, invite_keys, roles, witness_targets, in_order)` | Sender | 2–20 unique invite keys; at least one Signer; each Witness is bound to a Signer's slot |
| `approve(approver, doc_id, slot, invite_proof)` | Approver | Approver spots only; one wallet per document |
| `sign(signer, doc_id, slot, invite_proof, image_hash, final_hash?)` | Signer or Witness | After all approvals; a Witness also waits for their Signer; `final_hash` only on the last signature |
| `decline(signer, doc_id, slot, invite_proof)` | Any participant | Before they've acted; stops the document |
| `cancel(sender, doc_id)` | Sender | Only while pending |
| `invite_message(doc_id, slot, signer)` | Anyone (read) | The exact bytes an invite proof signs |
| `get_document(doc_id)` | Anyone (read) | Status, roles, witness bindings, counts, fingerprints, times |
| `get_signatures(doc_id)` | Anyone (read) | One entry per slot; Approver spots stay empty |
| `get_approvals(doc_id)` | Anyone (read) | One entry per slot; only Approver spots that approved |
| `find_by_hash(hash)` | Anyone (read) | `Original(id)`, `Final(id)` or `None` |

Events: `doc/created` (with counts per role), `doc/approved`, `doc/signed` (with role), `doc/completed`, `doc/declined` (with role), `doc/cancelled`.

<details>
<summary><b>Ordering rules</b></summary>
<br />

- Approvers go first: all must approve before any Signer or Witness signs.
- With "one after another", Approvers approve in slot order among themselves, and Signers sign in slot order among themselves.
- A Witness signs only after their bound Signer, in either mode.
- Approvals don't count toward completion; the last Signer or Witness adds the final copy's fingerprint.
- Anyone can decline before they've acted; the sender can cancel while it's pending.

</details>

A lease with a property manager, a tenant, two witnesses and a copy for the owner:

```mermaid
%%{init: {"theme":"base","themeVariables":{"primaryColor":"#eef4fd","primaryTextColor":"#12305c","primaryBorderColor":"#1f6fd6","lineColor":"#2f7ae5","textColor":"#2f7ae5","edgeLabelBackground":"#ffdd1f","clusterBkg":"#f7faff","clusterBorder":"#1f6fd6","titleColor":"#12305c","actorBkg":"#1f6fd6","actorBorder":"#12305c","actorTextColor":"#ffffff","actorLineColor":"#2f7ae5","signalColor":"#2f7ae5","signalTextColor":"#2f7ae5","noteBkgColor":"#ffdd1f","noteBorderColor":"#c9a800","noteTextColor":"#12305c","sequenceNumberColor":"#ffffff"}}}%%
flowchart LR
  pm["Approver<br/>property manager"] --> tenant["Signer<br/>tenant"]
  tenant --> w1["Witness 1"]
  tenant --> w2["Witness 2"]
  w1 --> done(["Completed"])
  w2 --> done
  done -.->|"signed copy by email"| owner["Copy-Only<br/>owner"]
```

**Storage lifetime:** every write extends the document's entries, the contract instance and its Wasm code by about 30 days. If a record archives anyway, it can be restored with a RestoreFootprint transaction or through a transaction's restore list.

**Deployment:** contract ID [`CCRDGE2USN3SDICA2BZJ7CLJES4XYIBIBTKPP5FI4M35F2WBMOX6AF5J`](https://stellar.expert/explorer/testnet/contract/CCRDGE2USN3SDICA2BZJ7CLJES4XYIBIBTKPP5FI4M35F2WBMOX6AF5J), Wasm SHA-256 `e91321f4caea3ec1c429f26d29b4126c1592618f9b23493371a0c8c0960070d6`. Every deployment is listed in [docs/DEPLOYMENTS.md](docs/DEPLOYMENTS.md). There is no admin and no upgrade entrypoint.

<br />

<a id="run-it-locally"></a>

## ⚡ Run it locally

**Web app** (Node 22):

```bash
cp .env.example app/.env.local   # then fill in the values
cd app
npm install
npm run dev                      # http://localhost:3000
```

You'll need a Supabase project (run the SQL in `supabase/migrations`), a deployed
contract ID, a Resend key for email, and the Varial browser extension set to Test Net.

**Contract** (Rust stable + [Stellar CLI](https://developers.stellar.org/docs/tools/cli)):

```bash
cargo test                       # contract tests
cargo test -p signcerely-roles   # role contract tests only
stellar contract build           # build the WASM
./scripts/deploy-testnet.sh      # deploy and print the contract ID
```

The deploy script takes an optional identity and contract name, `./scripts/deploy-testnet.sh [identity] [signcerely_roles|signcerely]` (default `signcerely_roles`). On Windows use `./scripts/deploy-testnet.ps1`, with the same arguments.

No local setup? Open **Actions → Deploy to testnet → Run workflow**.

<br />

## 🔹 Testing

| Command | What it checks |
|---|---|
| `cd app && npm test` | Unit tests (Vitest) |
| `cargo test` | Contract tests |
| `cd app && npm run test:e2e` | End-to-end tests (Playwright) |

Every test case is listed with an ID in [docs/TEST_CASES.md](docs/TEST_CASES.md).

### End-to-end tests

A real browser ([Playwright](https://playwright.dev)) clicks through the built app exactly as a person would: sign in, upload, add signers, place boxes, send, sign, decline and verify. Everything runs on throwaway infrastructure, never the live services:

| Piece | In the tests |
|---|---|
| Blockchain | A private Stellar network (`stellar/quickstart --local`) with the contract freshly built and deployed |
| Database | A local Supabase built from `supabase/migrations` |
| Wallet | A stand-in for Varial that signs with a test key, only in test builds |
| Email | Captured to disk, so the tests open the real invite and confirmation links |

What it proves on every pull request:

- Signers sign one after another, everyone receives the signed copy, and that copy passes Verify.
- Only the invited person can open and sign their invite, even with the link.
- A signer can decline, which stops the document, and the sender is told why.
- The sender can cancel after someone has signed, and everyone invited is told.
- A file that was never signed doesn't verify.
- One confirmed email belongs to one account.

To run it on your computer, see [app/e2e/README.md](app/e2e/README.md).

### Test results

<!-- test-results:start -->
| Suite | What it covers | Latest result on `main` | Run |
|---|---|---|---|
| **Unit tests** (Vitest) | Sign-in messages, invite keys, who may sign, invite access, verify lookups, document rules, file names, the signed copy, error messages, contract calls | ✅ [passed](https://github.com/kylavaloria/signcerely/actions/runs/50590600959) | Dec 20, 2026 |
| **Contract tests** (Rust) | Signing order, invite proofs, one wallet per spot, decline, cancel, final fingerprint, events, and the role contract: approvals, witness binding, role-ordered signing, instance TTL | ✅ [109 passed](https://github.com/kylavaloria/signcerely/actions/runs/50879822264) | Dec 21, 2026 |
| **End-to-end** (Playwright) | A real browser against a local Supabase and a private Stellar network: signing in order through to verify, only the invited person can sign, decline with a reason, cancel after a signature, an unsigned file not verifying, one confirmed email per account | ✅ [6 passed](https://github.com/kylavaloria/signcerely/actions/runs/50879822252) | Dec 21, 2026 |
| **Testnet integration** (Vitest) | The real signing flow against the deployed testnet contract | ✅ [passed](https://github.com/kylavaloria/signcerely/actions/runs/50879822187) | Dec 21, 2026 |
| **Lint, types and build** (ESLint, TypeScript, Next.js) | The whole web app | ✅ [no errors](https://github.com/kylavaloria/signcerely/actions/runs/50590600959) | Dec 20, 2026 |

_Updated automatically after every test run on `main`. Click a result to open that run._
<!-- test-results:end -->

<br />

## 🔄 CI/CD

Every change goes through a pull request. Checks only run for the parts of the code that changed, Vercel deploys a preview for each branch, and merging to `main` deploys to production.

```mermaid
%%{init: {"theme":"base","themeVariables":{"primaryColor":"#eef4fd","primaryTextColor":"#12305c","primaryBorderColor":"#1f6fd6","lineColor":"#2f7ae5","textColor":"#2f7ae5","edgeLabelBackground":"#ffdd1f","clusterBkg":"#f7faff","clusterBorder":"#1f6fd6","titleColor":"#12305c","actorBkg":"#1f6fd6","actorBorder":"#12305c","actorTextColor":"#ffffff","actorLineColor":"#2f7ae5","signalColor":"#2f7ae5","signalTextColor":"#2f7ae5","noteBkgColor":"#ffdd1f","noteBorderColor":"#c9a800","noteTextColor":"#12305c","sequenceNumberColor":"#ffffff"}}}%%
flowchart TB
  subgraph checks["Checks on every pull request"]
    app["App<br/>lint, types, unit tests, build"]
    con["Contract<br/>tests, WASM build"]
    e2e["End-to-end<br/>real browser, local Stellar + Supabase"]
    prev["Vercel<br/>preview deploy"]
  end
  pr(["Pull request"]) --> app & con & e2e & prev
  app & con & e2e & prev --> merge(["Merge to main"])
  merge --> prod["Vercel production<br/>signcerely.site"]
  merge --> again["App, Contract, End-to-end<br/>run again on main"]
  merge --> testnet["Testnet integration<br/>full signing flow on Stellar testnet"]
  again --> results["Test results<br/>README table updates itself"]
  testnet --> results

  classDef blue fill:#1f6fd6,stroke:#12305c,color:#ffffff
  classDef yellow fill:#ffdd1f,stroke:#c9a800,color:#12305c
  classDef soft fill:#eef4fd,stroke:#1f6fd6,color:#12305c
  class pr,merge yellow
  class prod,testnet blue
  class app,con,e2e,prev,again,results soft
```

| Workflow | When it runs | What it checks or does |
|---|---|---|
| [App](.github/workflows/app.yml) | Pull requests, merges | Lint, type check, unit tests, then a production build |
| [Contract](.github/workflows/contract.yml) | Pull requests, merges | Contract tests, then the WASM build with the Stellar CLI |
| [End-to-end](.github/workflows/e2e.yml) | Pull requests, merges, manual | Full browser tests on throwaway infrastructure (see [End-to-end tests](#end-to-end-tests)) |
| [Testnet integration](.github/workflows/testnet-integration.yml) | Merges to `main`, manual | Runs the signing flow against the deployed contract on Stellar testnet |
| [Test cases](.github/workflows/test-cases.yml) | Pull requests, merges that change tests | Fails if [docs/TEST_CASES.md](docs/TEST_CASES.md) doesn't match the tests in the code |
| [Test results](.github/workflows/test-results.yml) | After the checks on `main`, manual | Reads the Vitest, cargo and Playwright results and rewrites the results table in this README |
| [Deploy to testnet](.github/workflows/deploy-testnet.yml) | Manual | Runs the contract tests, creates and funds a fresh deployer account, builds and deploys the contract, and saves the deployment record |
| [README screenshots](.github/workflows/readme-shots.yml) | Manual | Starts the same throwaway stack as end-to-end and records the README screenshots and the website's How it works clips from a real run |
| [Keep database awake](.github/workflows/keep-alive.yml) | Every 3 days, manual | Calls `/api/health`, which queries the database, so the free Supabase project is never paused |

"Manual" means the workflow can be started anytime from the **Actions** tab (`workflow_dispatch`). Database changes live in `supabase/migrations/` and are applied before the code that needs them is merged.

<br />

## 🚧 Limitations

- The fingerprint of the final signed copy is supplied by the last signer's app. A wrong value can't fake anyone's signature, but the real signed copy would then not match on Verify.
- Names are typed by the sender and confirmed by each signer; they aren't checked against an ID.
- Copying an invite link from the document page gives the sender that invite's key. The signer's email check still applies.

<br />

## 🏆 About the builder

Signcerely is built by Kyla Mae Valoria, from the Polytechnic University of the Philippines, and an active builder in the Stellar Philippines community.

| Milestone | Proof |
|---|---|
| Winner of the Rise In × Stellar "Journey to Mastery" Monthly Builder Challenge for **Paluwagan Go**, a Soroban contract for rotating savings groups. Featured by Stellar Philippines (June 2026). | [Announcement](https://x.com/PHI_Stellar/status/2063946202224427334) · [Repo](https://github.com/kylavaloria/paluwagan-go) · [Live app](https://paluwagan-go.vercel.app/) |
| **Signcerely**: a live app with its signing contract on Stellar testnet, and contract, app and end-to-end tests running in CI. | [signcerely.site](https://signcerely.site) · [Smart contract](#-smart-contract) · [Test results](#test-results) |

<br />

## 📒 License

[MIT](LICENSE). Want to help? See [CONTRIBUTING.md](CONTRIBUTING.md). Found a security problem? See [SECURITY.md](SECURITY.md).
