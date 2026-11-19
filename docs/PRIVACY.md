# Privacy Architecture & Security Guarantees — Veil

**Motto:** *The cloud thinks. Your device keeps the secrets.*

---

## 1. Threat Model & Data Boundary

Veil is designed for high-sensitivity domains where individuals and employees are currently barred from using cloud AI:
1. **Medical and Laboratory Records:** Blood panels, diagnostic scans, physician notes containing HIPAA identifiers.
2. **Legal and Commercial Agreements:** NDAs, IP assignments, acquisition term sheets, executive contracts.
3. **Financial and Regulatory Notices:** Overdue bank letters, tax audit demands, wire details, SSN/EIN numbers.
4. **Confidential Communications:** Internal executive emails, restructuring drafts, investor correspondences.

### The Boundary Invariant:
- **Raw User Input:** Processed strictly in device memory using `InferenceMode.ONLY_ON_DEVICE`.
- **The Local Vault:** Contains the real names, phone numbers, account balances, and identifiers. Stored exclusively in volatile client RAM or client-side WebCrypto encrypted IndexedDB. **Never sent over the network, never logged, never written to Firestore.**
- **The Customs Gate:** Performs an independent secondary scan over the outbound sanitized text. Blocks release if any secret string or high-risk pattern appears in the payload.
- **The Cloud Egress:** Receives only blind structural tokens (`PERSON_A`, `AMOUNT_1`).
- **On-Device Unseal:** Returns the cloud reasoning to the client, replaces codenames with real values locally, and checks for hallucinated or fabricated entities.

---

## 2. Firestore Metadata-Only Whitelist

When users sign in to sync their Border Receipts across devices, Veil enforces an absolute whitelist in `firebase/firestore.rules`:

```javascript
function isAllowedReceiptMetadata() {
  let allowedKeys = [
    'ts',
    'caseFile',
    'steps',
    'masked',
    'charsSent',
    'route',
    'outcome'
  ];
  return request.resource.data.keys().hasOnly(allowedKeys) &&
         request.resource.data.ts is number &&
         request.resource.data.caseFile is string &&
         request.resource.data.masked is number &&
         request.resource.data.charsSent is number &&
         request.resource.data.route is string &&
         request.resource.data.outcome is string &&
         request.resource.data.steps is list;
}
```

Any attempt to write document contents, raw strings, prompts, or vault keys to Firestore is **instantly rejected by Firestore Security Rules**.

---

## 3. Residual Risk Scoring

Veil does not claim infallible magical anonymity; rather, it provides **measurable risk reduction and complete transparency**:
- **Strict Dial:** Masks all detected entities, dates, addresses, amounts, and personal names.
- **Balanced Dial:** Shields direct identifiers and financials, while preserving generic calendar dates for temporal reasoning.
- **Open Dial:** Shields high-risk tokens (SSN, credit cards, emails, phone numbers).

The UI computes a real-time **Residual Risk Note**, alerting users if rare job titles or unique phrasing in the remaining text could provide indirect re-identification clues, and allows one-click custom masking before authorization.
