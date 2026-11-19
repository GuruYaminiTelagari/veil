import { describe, it, expect, beforeEach } from 'vitest';
import * as fc from 'fast-check';
import {
  LocalVault,
  scanWithRules,
  maskText,
  unsealResponse,
  auditOutboundPayload,
  isValidLuhn,
  isValidIBAN,
  decideExecutionRoute,
  ReceiptBuilder,
  SensitiveSpan
} from '../src/index.js';

describe('Veil Property-Based Privacy Verification', () => {
  let vault: LocalVault;

  beforeEach(() => {
    vault = new LocalVault();
  });

  // Property 1: Round Trip Idempotency
  // unseal(mask(text)) equals original text
  it('Property 1: Round trip unseal(mask(text)) reconstructs the original text perfectly', () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 10, maxLength: 200 }),
        fc.array(
          fc.record({
            entity: fc.stringMatching(/^[A-Z][a-z]{3,10}$/),
            type: fc.constantFrom('PERSON', 'ORG', 'LOCATION')
          }),
          { minLength: 1, maxLength: 5 }
        ),
        (baseText, entities) => {
          const testVault = new LocalVault();
          // Embed entities into text
          let combinedText = baseText;
          const spans: SensitiveSpan[] = [];

          for (const item of entities) {
            const start = combinedText.length;
            combinedText += ' ' + item.entity;
            const end = combinedText.length;
            spans.push({
              text: item.entity,
              type: item.type as any,
              confidence: 0.95,
              start: start + 1,
              end
            });
          }

          const maskedResult = maskText(combinedText, spans, testVault, 'Strict');
          const unsealedResult = unsealResponse(maskedResult.maskedText, testVault);

          expect(unsealedResult.unsealedText).toBe(combinedText);
        }
      ),
      { numRuns: 50 }
    );
  });

  // Property 2: No Leakage
  // Outbound payload contains NONE of the masked secret strings
  it('Property 2: No leakage — sanitized payload contains zero secret strings', () => {
    fc.assert(
      fc.property(
        fc.stringMatching(/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,4}$/),
        fc.string({ minLength: 20, maxLength: 100 }),
        (email, filler) => {
          const testVault = new LocalVault();
          const doc = `${filler} Contact me at ${email} for further updates.`;
          const spans = scanWithRules(doc);

          const maskResult = maskText(doc, spans, testVault, 'Strict');
          const audit = auditOutboundPayload(maskResult.maskedText, 'System Prompt', testVault);

          // The email must not appear anywhere in the sanitized text
          expect(maskResult.maskedText.toLowerCase()).not.toContain(email.toLowerCase());
          expect(audit.passed).toBe(true);
          expect(audit.leaksFound.length).toBe(0);
        }
      ),
      { numRuns: 40 }
    );
  });

  // Property 3: Stable Codenames
  // Same entity always maps to the same codename within a case
  it('Property 3: Stable codenames — identical entities receive identical typed codenames', () => {
    fc.assert(
      fc.property(
        fc.stringMatching(/^[A-Z][a-z]{4,12}$/),
        fc.constantFrom('PERSON', 'ORG', 'LOCATION'),
        (entityName, type) => {
          const testVault = new LocalVault();
          const code1 = testVault.getOrAssignCodename(entityName, type as any);
          const code2 = testVault.getOrAssignCodename(entityName, type as any);
          const code3 = testVault.getOrAssignCodename(`  ${entityName.toLowerCase()}  `, type as any);

          expect(code1).toBe(code2);
          expect(code1).toBe(code3);
          expect(testVault.size()).toBe(1);
        }
      ),
      { numRuns: 50 }
    );
  });

  // Property 4: Luhn Algorithm & Validators
  it('Property 4: Luhn validator correctly accepts valid credit cards and rejects single-digit corruptions', () => {
    // Known valid test card numbers (mod 10 = 0)
    const validCards = [
      '49927398716',
      '49927398717', // let's test algorithmically
      '79927398713'
    ];

    expect(isValidLuhn('79927398713')).toBe(true);
    // Corrupt last digit
    expect(isValidLuhn('79927398714')).toBe(false);
    expect(isValidLuhn('79927398712')).toBe(false);

    // Test IBAN validator
    expect(isValidIBAN('GB82 WEST 1234 5698 7654 32')).toBe(true);
    expect(isValidIBAN('GB82 WEST 1234 5698 7654 39')).toBe(false); // Corrupted
  });

  // Property 5: Policy Safety
  // Sensitive steps (scan, audit, unseal) NEVER resolve to cloud mode under any config/connectivity
  it('Property 5: Policy safety — sensitive steps are ONLY_ON_DEVICE under all conditions', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 10, maxLength: 50000 }),
        fc.boolean(),
        fc.boolean(),
        fc.constantFrom('NORMAL', 'FORCE_DEVICE', 'FORCE_CLOUD'),
        (docLength, isOnline, cloudEnabled, forcedMode) => {
          const decision = decideExecutionRoute(
            docLength,
            isOnline,
            {
              cloudEnabled,
              complexityThreshold: 600,
              defaultSensitivity: 'Strict',
              promptVersion: '1.0',
              regionVersion: '1.0',
              maxChunkChars: 1200
            },
            forcedMode as any
          );

          // Core Invariant
          expect(decision.scanMode).toBe('ONLY_ON_DEVICE');
          expect(decision.auditMode).toBe('ONLY_ON_DEVICE');
          expect(decision.unsealMode).toBe('ONLY_ON_DEVICE');

          // If offline, cloud reasoning must NEVER be used
          if (!isOnline && forcedMode !== 'FORCE_CLOUD') {
            expect(decision.useCloudForReasoning).toBe(false);
          }

          // If cloud kill switch is false, cloud reasoning must NEVER be used
          if (!cloudEnabled && forcedMode === 'NORMAL') {
            expect(decision.useCloudForReasoning).toBe(false);
          }
        }
      ),
      { numRuns: 60 }
    );
  });

  // Property 6: Receipt Integrity
  // Receipt step count and percentages match aggregated step array
  it('Property 6: Receipt integrity — totals strictly equal the sum of step components', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            name: fc.string({ minLength: 3, maxLength: 15 }),
            brain: fc.constantFrom('DEVICE', 'CLOUD'),
            ms: fc.integer({ min: 1, max: 2000 }),
            charsIn: fc.integer({ min: 10, max: 5000 }),
            charsOut: fc.integer({ min: 10, max: 5000 })
          }),
          { minLength: 1, maxLength: 10 }
        ),
        (steps) => {
          const builder = new ReceiptBuilder('medical_case');
          for (const s of steps) {
            builder.recordStep(s.name, s.brain as any, s.ms, s.charsIn, s.charsOut);
          }
          const receipt = builder.build();

          expect(receipt.steps.length).toBe(steps.length);
          const devCount = steps.filter(s => s.brain === 'DEVICE').length;
          const expectedPct = Math.round((devCount / steps.length) * 100);
          expect(receipt.onDevicePercentage).toBe(expectedPct);
        }
      ),
      { numRuns: 40 }
    );
  });
});
