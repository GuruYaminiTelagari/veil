# Contributing to Veil

Thank you for your interest in contributing to Veil!

## Development Guidelines

1. **Strict On-Device Privacy Invariant:**
   - Raw user secrets (names, IDs, financials, contact info) must never leave device memory.
   - Any sensitive scanning or unsealing step must remain `ONLY_ON_DEVICE`.
   - The only file permitted to import or call `firebase/ai` is `packages/engine/src/brain.ts`.
   - Outbound requests to the cloud require a branded `AuditedPayload` authorized by the Customs Gate.

2. **Branching & PRs:**
   - Create a feature branch from `main`.
   - Write property-based tests in `packages/engine/test/property_runner.ts` for any new invariant.
   - Ensure all tests pass: `npm test`.
   - Ensure TypeScript builds cleanly: `npm run build`.

3. **Code Style & Dependencies:**
   - The core privacy engine (`packages/engine`) is framework-free and runtime-agnostic.
   - Never commit `.env` files, API keys, or real personal data. All sample datasets must remain strictly synthetic.

## Submitting Pull Requests

1. Fork the repo and create your branch from `main`.
2. Run `npm test` and `npm run build` to verify that all suites pass.
3. Open a pull request with a clear description of the privacy invariant or feature implemented.
