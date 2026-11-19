# Architectural Specification — Veil

## 1. Monorepo Organization

```
veil/
├── AGENTS.md                  # Strict operational rules for AI coding assistants
├── LICENSE                    # Apache-2.0
├── README.md                  # Project overview, benchmark scores, setup instructions
├── packages/
│   └── engine/                # Pure TypeScript, framework-free privacy & hybrid pipeline
│       ├── src/
│       │   ├── types.ts       # Core domain types & branded AuditedPayload token
│       │   ├── rulesScanner.ts# Deterministic regex, Luhn card check, IBAN mod-97
│       │   ├── vault.ts       # Local in-memory entity vault & stable codenames
│       │   ├── masker.ts      # Sensitivity dials (Strict, Balanced, Open) & risk scorer
│       │   ├── gate.ts        # Customs Gate, leak auditor, token minter
│       │   ├── unsealer.ts    # Local codename replacement & hallucination verifier
│       │   ├── policy.ts      # Remote Config policy engine & offline routing
│       │   ├── receipt.ts     # Border Receipt builder & metadata transformer
│       │   └── brain.ts       # THE ONLY FILE importing Firebase AI Logic
│       ├── test/              # 6 Property-based test suites
│       └── bench/             # 120-document synthetic leak benchmark runner
├── apps/
│   └── web/                   # Vite + TypeScript React/DOM application
│       ├── index.html         # Web application shell
│       └── src/
│           ├── cases.ts       # Preset case file definitions & synthetic datasets
│           ├── audio.ts       # WebAudio synthesis (stamp thunk, seal crack, print buzz)
│           ├── brainMeter.ts  # Live SVG speedometer gauge (% on-device vs cloud)
│           ├── receiptComponent.ts # Thermal printer ticket with perforated edges
│           ├── judgeDrawer.ts # Diagnostics drawer for #BuildHybridAI judges
│           ├── app.css        # Two Rooms styling, wax seals, noir aesthetic
│           └── main.ts        # UI controller & hybrid state machine
├── samples/                   # Synthetic case documents (medical, legal, banking, email)
├── firebase/
│   ├── firestore.rules        # Strict metadata whitelist rules
│   ├── remoteconfig.template.json # Remote Config parameter templates
│   └── firebase.json          # Hosting & emulator suite definitions
└── docs/
    ├── BLUEPRINT.md           # Master blueprint & contest requirements
    ├── ARCHITECTURE.md        # Technical architecture deep dive
    ├── PRIVACY.md             # Privacy guarantees & threat model
    ├── JUDGES.md              # Judge quickstart & diagnostic guide
    └── DEMO_SCRIPT.md         # 3-minute video recording script
```

---

## 2. Compile-Time Security: Branded `AuditedPayload`

To eliminate accidental leaks where a developer or third-party component sends raw user text to the cloud, Veil enforces compile-time security using TypeScript unique symbol branding:

```typescript
declare const AuditedPayloadBrand: unique symbol;

export type AuditedPayload = {
  readonly [AuditedPayloadBrand]: true;
  readonly sanitizedText: string;
  readonly systemPrompt: string;
  readonly auditTimestamp: number;
  readonly auditPassed: boolean;
  readonly maskedCount: number;
  readonly charsSent: number;
};
```

The cloud reasoning method `brain.callOracle(payload: AuditedPayload, ...)` **strictly accepts only an `AuditedPayload`**.  
The only function capable of constructing this object is `sealAndAuthorizePayload` inside `packages/engine/src/gate.ts`, which unconditionally executes an independent leak audit before returning the token.

Any code that attempts to pass a plain string or un-audited payload to the cloud Oracle will fail to compile.

---

## 3. The Local Vault & Stable Typed Codenames

When a document is ingested, entities are replaced with stable, typed codenames:
- `Eleanor Vance` ➔ `PERSON_A`
- `$18,500.00 USD` ➔ `AMOUNT_1`
- `Apex Dynamics Inc.` ➔ `ORG_A`

**Why this matters:**
Cloud LLMs reason over relationships and graph topologies. If every instance of a person was replaced with a generic `[REDACTED]`, the cloud model would lose the ability to track who performed which action. By assigning identical codenames to identical entities throughout a case file, relational reasoning is 100% preserved while zero real names or credentials leave the user's laptop.
