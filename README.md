# Veil 🛡️

> **The cloud thinks. Your device keeps the secrets.**

A privacy-first hybrid AI architecture built for the **#BuildHybridAI 2026** competition.

[![License: Apache-2.0](https://img.shields.io/badge/License-Apache%202.0-blue.svg)](LICENSE)
[![Firebase AI Logic](https://img.shields.io/badge/Firebase%20AI%20Logic-Hybrid%20Inference-FFCA28?logo=firebase)](packages/engine/src/brain.ts)
[![Property Tests](https://img.shields.io/badge/Property%20Tests-26%2F26%20Passing-emerald)](packages/engine/test/property_runner.ts)

---

## 🏛️ The Problem, Who It Helps, and Value Proposition

Every day, individuals and employees hold sensitive documents they want AI to analyze:
- **Patients** deciphering dense metabolic blood panels and hematology reports.
- **Contractors & Consultants** reviewing non-disclosure and consulting agreements with uncapped liabilities.
- **Consumers** auditing medical billing notices, disputed surcharges, and loan statements.
- **Knowledge Workers** drafting executive responses under strict corporate AI bans.

**The Dilemma:** High-order reasoning requires massive cloud models like Gemini 2.5 Flash. Yet sending raw documents to third-party clouds exposes full names, medical record numbers, Social Security numbers, banking details, and home addresses. Conversely, small on-device models keep data private but lack the reasoning depth to evaluate complex multi-page contracts or clinical panels.

**Veil's Solution:** Hybrid inference is not a latency fallback—**hybrid inference is the privacy architecture itself**.

> [!NOTE]
> **Honest Value Proposition:** Veil provides dramatic, measurable PII exposure reduction, but does not claim total content anonymity. The medical test values, legal contract clauses, and memo texts are sent to the cloud so Gemini 2.5 Flash can perform high-order reasoning. Veil ensures that direct personal identifiers (patient/physician names, account numbers, MRNs, phones, addresses, and birthdates) remain quarantined in on-device volatile memory and never touch the network.

---

## 🔗 Live Demo & Video

- **Live Hosted Application:** [https://veil-hybrid-ai.web.app](https://veil-hybrid-ai.web.app) *(Deployment placeholder)*
- **3-Minute Demonstration Video:** [https://youtu.be/placeholder](https://youtu.be/placeholder) *(Video placeholder)*

---

## 🧠 How Firebase AI Logic is Used

All interaction with Firebase AI Logic is strictly centralized in [packages/engine/src/brain.ts](file:///Users/guruyaminitelagari/.gemini/antigravity/scratch/veil/packages/engine/src/brain.ts), the sole file permitted to import and invoke `firebase/ai`.

| Pipeline Step | Target & Model | Inference Mode | Why This Mode Was Chosen |
|---|---|---|---|
| **Intake Document Scanner** | Chrome Prompt API / Gemini Nano | `ONLY_ON_DEVICE` | Raw text contains direct PII; scanning and entity extraction must never execute in the cloud. |
| **Customs Gate Second Opinion** | Gemini Nano (Background) | `ONLY_ON_DEVICE` | Double-checks outbound payloads for missed conversational leaks locally before release. |
| **The Cloud Oracle** | Gemini 2.5 Flash (`gemini-2.5-flash`) | `PREFER_IN_CLOUD` | Complex reasoning over sanitized text with codenames; requires frontier model capabilities. |
| **Offline Small-Brain** | Chrome Prompt API / Local Rules | `ONLY_ON_DEVICE` | Quarantines requests locally when offline or when the Remote Config kill switch is engaged. |
| **Unseal Verification** | Deterministic Rules Engine | `ONLY_ON_DEVICE` | Verifies that codenames were properly handled without introducing secondary LLM lag. |

---

## ☁️ Other Firebase Products Used

1. **Firebase App Check:** Protects cloud AI and backend resources from abuse. Uses reCAPTCHA v3 in production and supports judge debug tokens stored in `localStorage` and passed to `self.FIREBASE_APPCHECK_DEBUG_TOKEN` on startup.
2. **Firebase Remote Config:** Dynamically manages runtime execution policies ([remoteconfig.template.json](file:///Users/guruyaminitelagari/.gemini/antigravity/scratch/veil/firebase/remoteconfig.template.json)) including the emergency `cloud_enabled` kill switch, complexity thresholds, and prompt versioning.
3. **Cloud Firestore:** Serves as an immutable Border Clearance Receipt ledger under `users/{uid}/receipts/{id}`. Governed by strict whitelist rules in [firestore.rules](file:///Users/guruyaminitelagari/.gemini/antigravity/scratch/veil/firebase/firestore.rules) ensuring only non-sensitive audit metadata (byte counts, durations, outcome) can be written.
4. **Firebase Authentication:** Issues anonymous credentials (`signInAnonymously`) to isolate receipt ledgers per user session without requesting personal sign-in data.
5. **Firebase Hosting:** Delivers the single-page application with custom caching headers, security policies, and Chrome Origin Trial support for on-device Prompt API execution.

---

## 📐 Architecture Diagram

```mermaid
flowchart TD
    subgraph Room1["ROOM 1: THE VAULT (On-Device Quarantine)"]
        RawDoc["Raw Document / Question"] --> Scanner["On-Device Scanner (Rules + Gemini Nano)"]
        Scanner --> LocalVault["Local Memory Vault\n(Names, Accounts, IDs, Phones)"]
        Scanner --> Masker["Redaction Press\n(Replaces PII with PERSON_A, ORG_B)"]
    end

    subgraph CustomsGate["CUSTOMS GATE (Independent Border Control)"]
        Masker --> OutboundText["Sanitized Outbound Preview"]
        OutboundText --> GateAudit["Independent Gate Audit\n(Dates, Names, IDs, Phones, Addresses)"]
        GateAudit -->|Pass or User Clearance| StampBtn["Press & Hold Release Stamp"]
        StampBtn --> BrandedToken["Mints Branded AuditedPayload"]
    end

    subgraph Room2["ROOM 2: THE ORACLE (Untrusted Cloud Reasoning)"]
        BrandedToken --> CloudAI["Firebase AI Logic\n(Gemini 2.5 Flash · PREFER_IN_CLOUD)"]
        CloudAI --> CloudStream["Cloud Synthesis Stream\n(Reasons using PERSON_A, ORG_B)"]
    end

    subgraph UnsealRoom["ON-DEVICE UNSEAL & VERIFY"]
        CloudStream --> Unsealer["On-Device Unseal Engine"]
        LocalVault --> Unsealer
        Unsealer --> VerifyCheck["Deterministic Verifier\n(Stand-In & Hallucination Checks)"]
        VerifyCheck --> FinalDisplay["Unsealed Final Synthesis\n(Real Values Restored Locally)"]
        VerifyCheck --> Receipt["Border Clearance Receipt\n(3-Way Compute Split)"]
    end
```

---

## 💻 Running Locally

### Prerequisites
- **Node.js:** `v20.x` or `v22.x` (LTS)
- **Browser:** Google Chrome desktop (Chrome 139+ recommended for built-in Gemini Nano Prompt API support)

### Setup & Commands

```bash
# 1. Clone the repository
git clone https://github.com/your-username/veil.git
cd veil

# 2. Install dependencies
npm install

# 3. Configure environment variables (placeholders provided)
cp .env.example .env

# 4. Start the local development server (with hot-reload)
npm run dev
# Open http://localhost:5173 in Chrome

# 5. Build for production (compiles TypeScript across workspaces and bundles via Vite)
npm run build

# 6. Deploy to Firebase Hosting
npm run deploy
```

---

## 🧪 Testing & Property Invariants

Veil includes a rigorous test suite of **26 property-based tests** verifying mathematical security invariants:

```bash
npm test
```

### Key Properties Verified:
- **Property 1 (Round-Trip Idempotency):** `unseal(mask(text)) === originalText` across all text permutations.
- **Property 2 (Zero Leakage):** Outbound sanitized payloads contain zero occurrences of raw secret strings.
- **Property 3 (Stable Codenames):** The same entity always receives the identical codename across questions and documents.
- **Property 4 (Luhn & IBAN Validation):** Mod-10 and Mod-97 checksums accurately validate payment tokens.
- **Property 5 (Policy Safety):** Sensitive operations (`scan`, `gate_audit`, `unseal`) are guaranteed `ONLY_ON_DEVICE`.
- **Property 7 & 20 (Customs Gate Independence):** Independent detectors catch what regex scanners miss, blocking release until shielded or allowed.
- **Property 10 (Stand-In Warning Check):** Detects if models substitute generic words (`PATIENT`, `PHYSICIAN`) instead of codenames.
- **Property 15 (Firestore Ledger Privacy):** Asserts that exported JSON ledgers and Firestore payloads never contain raw PII.
- **Property 24 (Question Masking):** Questions go through the same on-device vault and Customs Gate as the document.
- **Property 25 (Document Type Detection):** Non-blocking notices trigger when document types mismatch the selected case file.
- **Property 26 (Markdown Sanitization):** "Ask anything" answers render clean, sanitized Markdown rather than clinical cards.

---

## 📊 Benchmark Suite

To evaluate leakage resistance across diverse real-world documents:

```bash
npm run bench
```

### Measured Synthetic Leak Benchmark Results:
```
========================================================
  VEIL PRIVACY & LEAK AUDIT BENCHMARK SUITE
  Testing on 120 Synthetic Multi-Domain Documents
========================================================

Documents Processed:               120
Total Ground Truth Entities:       690
Entities Masked by Local Engine:   480
Deterministic Rules Precision:     100.0%
Deterministic Rules Recall:        69.6%
Customs Gate Outbound Leak Checks: 100% Passed
High-Risk Egress Leaks to Cloud:   0 (0.0% leakage)

Verdict: PASS — Zero high-risk PII breached Customs Gate boundary.
```

*(Note: Live cloud latency figures vary by network environment. Check the live Border Receipt for exact compute timings on your connection).*

---

## ⚠️ Limitations & Privacy Notes

- **Scope of Protection:** Direct identifiers (names, SSNs, credit cards, phones, emails, addresses, dates) are replaced with codenames. Unredacted text (e.g. medical observations, blood glucose numbers, contract paragraphs) is transmitted to the cloud model for reasoning.
- **Contextual Inferences:** While direct names are shielded, documents containing highly unique, public facts (e.g. "CEO of the largest electric car company in Austin") could allow a model to infer identity from context.
- **On-Device Hardware Constraints:** Gemini Nano requires a compatible desktop system (Chrome 139+, 4GB+ VRAM/RAM). On unsupported devices, Veil seamlessly falls back to its deterministic rules engine.

---

## 📜 License & Acknowledgments

- **License:** Licensed under the [Apache License, Version 2.0](LICENSE).
- **NOTICE:** See [NOTICE](NOTICE) for copyright and attribution information.
- **Built for:** Google's **#BuildHybridAI 2026** Hackathon.
