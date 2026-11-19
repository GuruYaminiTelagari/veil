# AGENTS.md — Development Guardrails for Veil

**Project:** Veil, a privacy-first hybrid-inference app for #BuildHybridAI 2026.  
**Tagline:** *The cloud thinks. Your device keeps the secrets.*

---

## 🛡️ Non-Negotiable Core Rules

1. **Single Entry Point for AI:**  
   **ONLY** `packages/engine/src/brain.ts` may import or call Firebase AI Logic (`firebase/ai`). No UI component, service, or test may interact directly with Firebase AI Logic.

2. **Absolute Data Privacy:**  
   Raw user text, input images, and vault records must **NEVER** be sent to the cloud, logged to remote analytics/error services, or stored in Firestore. Sensitive operations (entity scanning, OCR/image parsing, local digest mapping, leak auditing, and unseal verification) **MUST** strictly use `InferenceMode.ONLY_ON_DEVICE`.

3. **Customs Gate Audit Enforcement:**  
   Any cloud reasoning call (`oracle`) **MUST** pass through the Customs Gate module and require a compile-time branded `AuditedPayload` token. Code that attempts to send un-audited payloads will fail TypeScript compilation by design.

4. **Zero Hardcoded Secrets & Robust App Check:**  
   Never embed private API keys in client code. Use standard Firebase client initialization and require Firebase App Check (reCAPTCHA v3 / Enterprise in production, debug tokens in development and judge evaluation).

5. **Rigorous Verification:**  
   Core privacy guarantees (round-trip idempotency, zero leakage, stable typed codenames, deterministic Luhn/IBAN validators, policy safety) must be verified with property-based testing (`fast-check`) and unit tests.

6. **Design & Accessibility Integrity:**  
   UI must embody the "Two Rooms" aesthetic (Warm Vault vs. Cool Oracle, Customs Gate, Wax Seals, Thermal Receipts, WebAudio feedback). It must fully support **Plain Mode** (high contrast, animation-free), respect `prefers-reduced-motion`, and maintain complete keyboard operability.

7. **Documentation Sync:**  
   Always keep `docs/PRIVACY.md`, `docs/ARCHITECTURE.md`, `docs/JUDGES.md`, and `README.md` synchronized with engine behaviors and security rules.
