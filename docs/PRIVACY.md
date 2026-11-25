# Privacy Architecture & Security Guarantees — Veil

**Core Motto:** *The cloud thinks. Your device keeps the secrets.*

---

## 1. What Stays on the Device (Never Leaves Client Memory)

All sensitive personal identifiers and operational credentials are quarantined in client volatile RAM:
- **Direct Identifiers:** Full names of patients, clients, executives, and physicians.
- **Government & Institutional IDs:** Social Security Numbers, Tax IDs, Medical Record Numbers (MRN), policy numbers.
- **Account & Financial Details:** Bank account numbers, ACH routing numbers, credit card numbers, transaction IDs.
- **Contact Information:** Personal and corporate email addresses, telephone numbers, fax numbers.
- **Location & Physical Addresses:** Street addresses, apartment numbers, postal landmarks.
- **Exact Dates of Birth:** Full birthdates, age indicators, and sensitive anniversary dates.
- **The Local Vault Mapping Table:** The lookup dictionary mapping synthetic codenames (`PERSON_A`, `ORG_B`) back to raw strings.

---

## 2. What Is Sent to the Cloud (Transmitted Payload)

Veil transmits strictly sanitized, relational document structures to the Cloud Oracle:
- **Synthetic Codenames:** Placeholder tokens (`PERSON_A`, `DATE_1`, `ID_2`, `ORG_A`) preserving entity relationships.
- **Clinical & Diagnostic Indicators:** Test descriptions (e.g. `Fasting Blood Glucose`, `Hemoglobin A1c`), numerical values (e.g. `138 mg/dL`), reference intervals, and clinical status flags (`HIGH`, `ELEVATED`).
- **Contractual & Legal Clauses:** Non-compete terms, indemnification language, governing law provisions.
- **Financial Balances:** Principal sums and disputed fee amounts required for mathematical analysis.
- **Task Instructions:** High-level system prompts directing the cloud model's synthesis.

> [!IMPORTANT]
> **Honest Disclosure:** Veil dramatically reduces PII exposure, but it does not claim total content anonymity. The medical test results, legal contract wording, and financial statements themselves are sent to the cloud so that Gemini 2.5 Flash can perform high-order reasoning. Veil ensures that raw personal names, account identifiers, and direct contact details stay safely on the user's local machine.

---

## 3. What the Ledger & Cloud Firestore Store

When receipts are synced across sessions or devices, Veil enforces an absolute whitelist in `firebase/firestore.rules`.

### Stored Metadata Whitelist:
```json
{
  "ts": 1732360000000,
  "caseFile": "medical",
  "masked": 24,
  "charsSent": 1399,
  "route": "HYBRID_OPTIMAL",
  "outcome": "SUCCESS",
  "steps": [
    { "name": "Document Scan", "brain": "DEVICE", "engine": "Rules scan", "ms": 5, "charsIn": 1820, "charsOut": 1399 },
    { "name": "Customs Gate Audit", "brain": "DEVICE", "engine": "Independent Gate", "ms": 1, "charsIn": 1399, "charsOut": 1399 },
    { "name": "Cloud Reasoning", "brain": "CLOUD", "engine": "Cloud (Firebase AI Logic)", "ms": 1697, "charsIn": 1399, "charsOut": 820 },
    { "name": "On-Device Unseal & Verify", "brain": "DEVICE", "engine": "Unseal check (rules)", "ms": 1, "charsIn": 820, "charsOut": 910 }
  ],
  "allowances": [
    { "type": "ADDRESS", "masked": "14***ad" }
  ]
}
```

### Absolute Omissions from the Ledger:
- ❌ **No Document Text:** Neither raw input nor sanitized text is ever saved to Firestore.
- ❌ **No Prompt Contents:** Task instructions and user questions are omitted.
- ❌ **No Vault Codenames or Keys:** Codename dictionaries are destroyed upon session reset.
- ❌ **No Raw Approved PII:** If a user clicks **Allow** at the Customs Gate to permit sending an address or date, only an anonymized snippet (e.g. `14***ad`) is recorded in the ledger.

---

## 4. Threat Model & Failure Modes

| Potential Failure Mode | Defense Mechanism | Fallback Behavior |
|---|---|---|
| **Intake Scanner Miss** | Conversational PII (e.g. "She turned forty-three") slips past regex patterns. | **Independent Customs Gate:** Separate detector suite and background Gemini Nano audit flag the unmasked entity before release. |
| **Cloud Model Stand-In** | Cloud LLM ignores prompt and substitutes generic words (`PATIENT`, `PHYSICIAN`). | **Stand-In Detection:** Local unseal checker detects stand-ins and renders an honest diagnostic warning. |
| **Hallucinated Codenames** | Cloud LLM invents a codename (`PERSON_Z`) not in the vault. | **Hallucination Guard:** Flags the unknown token and marks verification as unverified. |
| **Cloud Disconnection / Outage** | Network fails, offline simulation enabled, or kill switch active. | **Offline Small-Brain:** Re-routes to on-device rules summary without leaking data. |
| **Developer API Misuse** | Code attempts to send unshielded string to cloud reasoning function. | **Branded Type Invariant:** `brain.callOracle()` only accepts a stamped `AuditedPayload`. |
