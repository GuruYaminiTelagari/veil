# Veil: Build Blueprint for #BuildHybridAI 2026

**Tagline:** *The cloud thinks. Your device keeps the secrets.*  
**Target Category:** Best Web/Chrome App & Grand Prize Contender  
**Core Technologies:** Firebase AI Logic hybrid inference, App Check, Remote Config, Firestore, Authentication

---

## 1. Executive Summary

Most submissions in AI hackathons treat hybrid inference as simple infrastructure plumbing—falling back to the cloud when an on-device model fails, or offloading small tasks to save cloud compute costs.

**Veil fundamentally flips this paradigm:** Hybrid inference is the **privacy architecture**, not just the plumbing.
- **The on-device model is a vault:** It ingests raw personal text, medical lab reports, legal agreements, and private communications. It scans, extracts, and replaces sensitive personal entities with stable, typed codenames (`PERSON_A`, `AMOUNT_2`, `ORG_B`), holding the real values securely on the user's physical machine.
- **The cloud model is a brain:** It receives strictly sanitized text and reasons deeply over the relational structure of the problem.
- **The Customs Gate sits between them:** Showing the user the exact outbound bytes, running an independent on-device leak audit, and requiring an explicit physical Hold-to-Release gesture before any packet crosses the network boundary.
- **On-device unsealing & verification:** The answer returns to the device, where the original secrets are re-inserted locally, and verified against hallucinations or unexpected data leakage.
- **The Border Receipt:** Records the full audit ledger of which brain performed each step, timings, masked count, and confirms: *"Your secrets stayed home."*

---

## 2. Hard Requirements Checklist

| Requirement | Implementation in Veil | Location |
| :--- | :--- | :--- |
| **Public Open Source Repo** | Licensed under Apache-2.0 | `LICENSE` |
| **Visible Runtime Use of Firebase AI Logic** | `brain.ts` is the single wrapper around Firebase AI Logic | `packages/engine/src/brain.ts` |
| **Inference Modes Utilized** | `ONLY_ON_DEVICE` (scan/audit/unseal) & `PREFER_IN_CLOUD` (oracle) | `packages/engine/src/brain.ts` |
| **App Check Integration** | Supported with debug token provider for local testing and judge evaluation | `packages/engine/src/brain.ts` |
| **Remote Config Routing** | Dynamic kill switch (`cloud_enabled`), complexity thresholds, sensitivity dial | `firebase/remoteconfig.template.json` |
| **Firestore Metadata Ledger** | Whitelisted metadata only (`ts`, `caseFile`, `steps`, `masked`, `charsSent`) | `firebase/firestore.rules` |
| **Demo Video Script** | Precise under-3:00 minute script in English | `docs/DEMO_SCRIPT.md` |
| **Judge Diagnostics Drawer** | Chrome version check, on-device availability, forced mode toggles | `apps/web/src/judgeDrawer.ts` |
| **Property-Based Tests** | 6 mathematical privacy properties tested with `fast-check` / native test runner | `packages/engine/test/` |
| **Published Leak Benchmark** | 120 synthetic multi-domain documents with ground-truth recall & precision | `packages/engine/bench/` |

---

## 3. The Five-Stage Hybrid Pipeline

```
[ Raw User Input ] 
       │
       ▼ (ONLY_ON_DEVICE)
┌─────────────────────────────────────────────────────────────┐
│ 1. LOCAL VAULT & SCANNER                                     │
│    • Deterministic Rules Scanner (Luhn, IBAN, SSN, Emails) │
│    • On-Device Gemini Nano Scanner (Entities & Roles)        │
│    • Assigns stable typed codenames (PERSON_A, AMOUNT_1)    │
│    • Stores real secret mappings in Local In-Memory Vault   │
└─────────────────────────────────────────────────────────────┘
       │
       ▼ (ONLY_ON_DEVICE)
┌─────────────────────────────────────────────────────────────┐
│ 2. THE CUSTOMS GATE                                         │
│    • Displays exact outbound bytes (sanitized text only)    │
│    • Runs independent automated leak audit                  │
│    • Requires physical "Hold-to-Release" wax stamp press    │
│    • Mints compile-time branded AuditedPayload token        │
└─────────────────────────────────────────────────────────────┘
       │
       ▼ (PREFER_IN_CLOUD)
┌─────────────────────────────────────────────────────────────┐
│ 3. THE CLOUD ORACLE (Firebase AI Logic)                     │
│    • Reasons over sanitized structure and relational graphs │
│    • Streams high-order synthesis & answers                 │
│    • Sees ZERO raw names, IDs, accounts, or PII             │
└─────────────────────────────────────────────────────────────┘
       │
       ▼ (ONLY_ON_DEVICE)
┌─────────────────────────────────────────────────────────────┐
│ 4. LOCAL UNSEAL & VERIFICATION                              │
│    • Replaces codenames with real values locally            │
│    • Detects and flags any cloud hallucinated codenames     │
│    • Breaks wax seals in UI with soft audio click           │
└─────────────────────────────────────────────────────────────┘
       │
       ▼ (ONLY_ON_DEVICE / OPTIONAL FIRESTORE METADATA)
┌─────────────────────────────────────────────────────────────┐
│ 5. THE BORDER RECEIPT & LEDGER                              │
│    • Thermal ticket printing animation                      │
│    • Shows compute split (% On-Device vs. % Cloud)          │
│    • Syncs whitelisted metadata ONLY to Firestore           │
└─────────────────────────────────────────────────────────────┘
```
