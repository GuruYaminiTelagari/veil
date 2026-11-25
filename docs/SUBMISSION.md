# #BuildHybridAI 2026 — Official Submission Package for Veil

**Project Title:** Veil: The Cloud Thinks. Your Device Keeps The Secrets.  
**Target Category:** Best Web/Chrome App & Grand Prize Contender  
**License:** Apache-2.0  
**Hosted Demo URL:** [https://veil-2026.web.app](https://veil-2026.web.app)  
**Repository:** [Public GitHub Repository]  
**Video Demo:** [YouTube Video link (under 3:00, in English)]  

---

## 1. Project Tagline & Elevator Pitch

> **"The cloud thinks. Your device keeps the secrets."**

People routinely paste sensitive medical lab panels, employment agreements, delinquent bank notices, and confidential corporate emails into cloud chatbots because those tasks require high-order reasoning models. Workplaces ban it, HIPAA forbids it, and privacy-conscious users avoid AI for the very documents where it would help most.

**Veil flips the paradigm: Hybrid inference is not plumbing—hybrid inference is the privacy architecture itself.**
- **The On-Device Model is a Vault (`ONLY_ON_DEVICE`):** Scans the document, extracts sensitive entities, replaces them with stable typed codenames (`PERSON_A`, `AMOUNT_1`, `ORG_B`), and holds the real values securely in local client memory.
- **The Customs Gate:** Shows the user the exact outbound bytes, executes an independent automated leak audit, and requires an explicit physical **Hold-to-Release** stamp before any packet leaves the machine.
- **The Cloud Model is a Brain (`PREFER_IN_CLOUD`):** Firebase AI Logic reasons deeply over the blind structural graph without ever seeing real names, dates of birth, or account numbers.
- **On-Device Unsealing:** The answer lands back on the user's laptop, where wax seals crack open to reveal the real values locally, and an on-device verifier confirms zero hallucinated codenames.
- **The Border Receipt:** Prints an immutable audit ticket proving which brain handled each step, execution times, characters protected, and confirms: *"Your secrets stayed home."*

---

## 2. Technical Implementation: How Firebase AI Logic is Used

Veil explicitly utilizes all four Firebase AI Logic inference modes across an audited five-stage pipeline:

| Pipeline Stage | Firebase AI Logic Mode | Purpose & Invariant |
| :--- | :--- | :--- |
| **1. Sensitive Entity Scan** | `InferenceMode.ONLY_ON_DEVICE` | Raw document text NEVER leaves the device. If Gemini Nano is unavailable, it switches to deterministic rules rather than falling back to the cloud. |
| **2. Multimodal Screenshot Intake** | `InferenceMode.ONLY_ON_DEVICE` | Raw image bytes and screenshots are parsed locally. |
| **3. Chunk Digest Compression** | `InferenceMode.ONLY_ON_DEVICE` | For long documents exceeding chunk limits, local digests are computed on-device (Map step). |
| **4. Customs Gate Leak Audit** | `InferenceMode.ONLY_ON_DEVICE` | Independent secondary scan verifying zero secrets or unredacted PII exist in the outbound payload. |
| **5. High-Order Cloud Reasoning** | `InferenceMode.PREFER_IN_CLOUD` | Heavy synthesis over sanitized relational codenames. Enabled only with a compile-time branded `AuditedPayload` token. |
| **6. Offline Small-Brain Quarantine** | `InferenceMode.ONLY_ON_DEVICE` | When offline or when Remote Config kill switch `cloud_enabled` is false, runs local synthesis or queues into the Pouch Queue. |
| **7. Judge Mode Forced Cloud Test** | `InferenceMode.ONLY_IN_CLOUD` | Proves cloud fallback and parity on any client machine. |

### Architectural Guardrail: Compile-Time Gating
To eliminate accidental developer leaks, `brain.callOracle` **only accepts an `AuditedPayload` type**. This branded token can only be constructed by `packages/engine/src/gate.ts` upon passing the independent leak audit. Passing raw strings or un-audited payloads causes a TypeScript compilation failure.

---

## 3. Firebase Suite Integrations

- **Firebase App Check:** Integrated with debug provider tokens for local judge evaluation and reCAPTCHA Enterprise for production web traffic.
- **Firebase Remote Config:** Drives the policy engine (`routing.cloud_enabled` kill switch, `routing.complexity_threshold`, `routing.default_sensitivity`, `limits.max_chunk_chars`, `prompt.version`, and `packs.region_version`).
- **Cloud Firestore:** Serves as the immutable Privacy Ledger. Protected by strict security rules enforcing a whitelist: **strictly metadata only** (`ts`, `caseFile`, `steps`, `masked`, `charsSent`, `route`, `outcome`). Document text and vault keys are strictly forbidden.
- **Firebase Hosting:** Hosts the client PWA with zero server-side state.

---

## 4. Key Features & Preset Case Files

Veil bundles 5 realistic synthetic case workflows with invented data:
1. **Medical Lab Translator:** Ingests a CBC and metabolic lab report; shields patient name, MRN, DOB, and physician; cloud translates glucose and lipid indicators into plain English with questions for the doctor.
2. **Contract Red Flags:** Ingests a consulting agreement; shields consultant name, retainers, and SSN; cloud flags 36-month non-competes and uncapped indemnity.
3. **Money Letter:** Ingests a delinquent balance notice; shields account numbers and SSN; cloud explains interest calculations and drafts a legal fee dispute.
4. **Reply Drafter:** Ingests a confidential internal restructuring email; shields CapEx sums and banking wires; cloud drafts a tactful executive reply.
5. **Ask anything (Free-form Document Q&A):** Allows users to paste or upload any arbitrary document and ask free-form questions; shields both the document and query questions with unified codenames, answering strictly from context without leaking secrets.
4. **Reply Drafter:** Ingests a confidential internal restructuring email; shields CapEx sums and banking wires; cloud drafts a tactful executive reply.

---

## 5. Published Leak Benchmark Summary

Tested on **120 synthetic multi-domain documents** with **690 ground-truth entities**:
- **Deterministic Rules Precision:** 100.0%
- **Deterministic Rules Recall:** 69.6% (Standard PII captured by rules; context captured by Gemini Nano and user review panel)
- **Customs Gate Outbound Leak Checks:** 100% Passed
- **High-Risk Egress Leaks to Cloud:** 0 (0.0% leakage)

---

## 6. Verification Steps for Judges

1. Clone repo and run property tests:
   ```bash
   node --test --experimental-strip-types packages/engine/test/property_runner.ts
   ```
2. Run benchmark:
   ```bash
   node --experimental-strip-types packages/engine/bench/runBench.ts
   ```
3. Open `apps/web/index.html` in Chrome desktop.
4. Click **⚖️ Judge Diagnostics** to inspect Chrome on-device Prompt API status, test the **Remote Config Kill Switch**, and test **Simulated Airplane Mode**.
