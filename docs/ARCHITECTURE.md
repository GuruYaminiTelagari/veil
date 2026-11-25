# Architectural Specification — Veil

Veil is a privacy-first hybrid AI architecture built for the **#BuildHybridAI 2026** Hackathon. It implements the "Two Rooms" architectural pattern: sensitive client operations remain in an on-device "Vault", while high-order reasoning executes in an untrusted "Oracle" cloud room.

---

## 1. Monorepo Organization

```
veil/
├── packages/
│   └── engine/                     # Framework-free TypeScript privacy core & hybrid pipeline
│       ├── src/
│       │   ├── types.ts            # Domain interfaces, branded AuditedPayload, receipts
│       │   ├── rulesScanner.ts     # Deterministic regex, Luhn card check, IBAN mod-97
│       │   ├── vault.ts            # Local in-memory entity vault & stable codenames
│       │   ├── masker.ts           # Sensitivity dials (Strict, Balanced, Open) & span merging
│       │   ├── gate.ts             # Customs Gate, outbound leak auditor, token minter
│       │   ├── gateDetectors.ts    # Independent detector suite (dates, names, IDs, phones)
│       │   ├── unsealer.ts         # In-memory codename replacement & stand-in detection
│       │   ├── policy.ts           # Remote Config policy engine & offline routing
│       │   ├── receipt.ts          # Border Receipt builder & compute split metrics
│       │   ├── classifier.ts       # Document type classification & mismatch notices
│       │   ├── firebaseClient.ts   # App Check, Remote Config, Firestore metadata ledger
│       │   └── brain.ts            # SOLE entry point importing and calling 'firebase/ai'
│       ├── test/                   # 26 Property-based test invariants
│       └── bench/                  # Synthetic leak benchmark suite
├── apps/
│   └── web/                        # Vite + TypeScript client application
│       ├── index.html              # SPA entry point with Origin Trial support
│       └── src/
│           ├── cases.ts            # 5 Preset case files + Operation Titan memo
│           ├── audio.ts            # Synthesized WebAudio sound effects (stamps, seals)
│           ├── brainMeter.ts       # Live SVG speedometer (% on-device vs cloud)
│           ├── receiptComponent.ts # Thermal ticket receipt modal with perforated edges
│           ├── judgeDrawer.ts      # Diagnostics drawer (App Check token, Nano download, Remote Config)
│           ├── markdownRenderer.ts # Sanitized Markdown renderer for Q&A output
│           ├── app.css             # Two Rooms styling, paper texture, noir theme
│           └── main.ts             # Application controller & state machine
├── firebase/
│   ├── firestore.rules             # Metadata-only whitelist security rules
│   ├── remoteconfig.template.json  # Remote Config policy parameters
│   └── firebase.json               # Hosting headers and cache controls
├── docs/
│   ├── ARCHITECTURE.md             # This document
│   ├── PRIVACY.md                  # Privacy model, data boundaries, ledger guarantees
│   └── JUDGES.md                   # 5-minute evaluation guide for hackathon judges
├── firebase.json                   # Root Hosting configuration (SPA rewrites, headers)
└── .env.example                    # Template for Firebase credentials (no secrets committed)
```

---

## 2. Compile-Time Security: Branded `AuditedPayload`

To eliminate developer errors where raw user text is accidentally forwarded to the cloud, Veil enforces compile-time security using TypeScript unique symbol branding:

```typescript
declare const AuditedPayloadBrand: unique symbol;

export type AuditedPayload = {
  readonly [AuditedPayloadBrand]: true;
  readonly sanitizedText: string;
  readonly systemPrompt: string;
  readonly auditTimestamp: number;
  readonly auditPassed: boolean;
  readonly maskedCount: number;
  readonly occurrencesCount?: number;
  readonly charsSent: number;
  readonly approvedTokens?: string[];
};
```

The cloud reasoning method `brain.callOracle(payload: AuditedPayload, ...)` **strictly accepts only an `AuditedPayload`**.  
The only function capable of constructing this object is `sealAndAuthorizePayload` inside `packages/engine/src/gate.ts`, which unconditionally executes an independent leak audit before stamping and returning the token.

Any code that attempts to pass a plain string or un-audited text to the cloud Oracle will fail to compile.

---

## 3. The Local Vault & Stable Typed Codenames

When a document is ingested, sensitive spans are replaced with stable, typed codenames:
- `Eleanor Vance` ➔ `PERSON_A`
- `Dr. Robert Sterling` ➔ `PERSON_B`
- `$4,250,000 USD` ➔ `AMOUNT_1`
- `Metro Health North` ➔ `ORG_A`

### Why Stable Codenames Matter
Large Language Models reason over relational graphs and semantic topologies. If every instance of a person was replaced with a generic `[REDACTED]`, the cloud model would lose the ability to track who ordered which test or who owes what balance. By assigning identical codenames to identical entities throughout a case file, relational reasoning is 100% preserved while zero real names or credentials leave the user's laptop.

---

## 4. The Independent Customs Gate Audit

The Customs Gate acts as an independent border control authority between device storage and network egress:
1. **Independent Implementation:** Uses completely separate detection algorithms and regular expressions from the intake scanner.
2. **Detection Categories:** Flags dates in all formats, age/birth phrasing ("born on", "years old"), title-plus-capitalized names, IDs (6+ digits with letters), phone numbers, street addresses, and monetary amounts.
3. **Double-Check Layer:** When the Chrome on-device Gemini Nano model is available, a background leak audit provides a second opinion on the payload.
4. **Human-in-the-Loop Clearance:** If any unmasked entity is detected, release is blocked until the user either:
   - Clicks **Shield**: Immediately replaces the entity with a vault codename in the outbound payload.
   - Clicks **Allow**: Explicitly permits sending the raw token, which is noted in the cryptographic receipt ledger.

---

## 5. Hybrid Inference Pipeline (`packages/engine/src/brain.ts`)

All interaction with Google's generative models is encapsulated in `packages/engine/src/brain.ts`:

| Pipeline Stage | Model & Target | Inference Mode | Rationale |
|---|---|---|---|
| **Intake Scanner** | Chrome Prompt API / Nano | `ONLY_ON_DEVICE` | Raw document text must never leave device memory. |
| **Customs Gate Second Opinion** | Gemini Nano (Background) | `ONLY_ON_DEVICE` | Catches conversational leaks on-device before transmission. |
| **Cloud Oracle** | Gemini 2.5 Flash | `PREFER_IN_CLOUD` | Complex reasoning over sanitized text with codenames. |
| **Offline Small Brain** | Chrome Prompt API / Rules | `ONLY_ON_DEVICE` | Fallback when offline or when cloud kill switch is active. |
| **Unseal Verification** | Deterministic Rules | `ONLY_ON_DEVICE` | Fast local validation that codenames were properly handled. |

---

## 6. Deterministic Unsealing & Stand-In Detection

When the cloud Oracle returns recommendations containing placeholder tokens (`PERSON_A`, `ORG_B`):
1. **Local Translation:** The local vault maps codenames back to original text (`PERSON_A` ➔ `Eleanor Vance`).
2. **Hallucination Guard:** Flags any token returned by the cloud model that does not exist in the local vault.
3. **Generic Stand-In Warning:** Detects if the model disobeyed instructions and used generic words (e.g. `PATIENT` or `PHYSICIAN`) instead of the assigned codenames.
4. **Deterministic Engine:** Executed purely in deterministic TypeScript without invoking secondary LLMs, eliminating verification lag.

---

## 7. Border Clearance Receipts & Ledger

Every transaction mints an immutable Border Clearance Receipt:
- **3-Way Compute Split:** Tracks execution duration and character counts across Local Rules, On-Device Model (Nano), and Cloud (Firebase AI Logic).
- **Data Kept Private:** Computes the exact percentage and byte count of text quarantined on the device.
- **Firestore Metadata Sync:** When enabled, syncs strictly non-sensitive audit metadata (`ts`, `caseFile`, `masked`, `charsSent`, `route`, `outcome`, `steps`) to Cloud Firestore under `users/{uid}/receipts/{id}`. Zero raw PII, document contents, or vault mappings are ever transmitted.
