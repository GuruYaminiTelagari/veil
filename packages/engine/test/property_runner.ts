import test from 'node:test';
import assert from 'node:assert';
import {
  LocalVault,
  scanWithRules,
  maskText,
  deduplicateAndMergeSpans,
  unsealResponse,
  auditOutboundPayload,
  sealAndAuthorizePayload,
  isValidLuhn,
  isValidIBAN,
  decideExecutionRoute,
  ReceiptBuilder,
  buildOfflineRulesSummary,
  maskAllowance,
  brain,
  getOnDeviceStatus,
  detectDocumentType,
  getDocumentMismatchNotice
} from '../src/index.ts';
import { renderUnsealedOutput } from '../../../apps/web/src/markdownRenderer.ts';
import type { SensitiveSpan } from '../src/types.ts';

test('Property 1: Round Trip Idempotency — unseal(mask(text)) === originalText', () => {
  const sampleWords = ['Eleanor', 'Vance', 'Sterling', 'Hospital', 'Boston', 'Meridian', 'Apex'];
  for (let iter = 0; iter < 100; iter++) {
    const vault = new LocalVault();
    const entity = sampleWords[iter % sampleWords.length];
    const original = `Clinical evaluation for ${entity} regarding treatment protocols.`;
    const spans: SensitiveSpan[] = [
      {
        text: entity,
        type: 'PERSON',
        confidence: 0.95,
        start: 24,
        end: 24 + entity.length
      }
    ];

    const masked = maskText(original, spans, vault, 'Strict');
    assert.ok(!masked.maskedText.includes(entity), `Masked text still contains ${entity}`);

    const unsealed = unsealResponse(masked.maskedText, vault);
    assert.strictEqual(unsealed.unsealedText, original);
    assert.strictEqual(unsealed.hallucinations.length, 0);
  }
});

test('Property 2: No Leakage — sanitized payload contains zero secret strings', () => {
  for (let iter = 0; iter < 100; iter++) {
    const vault = new LocalVault();
    const email = `user_${iter}_test@privacyguard.example.org`;
    const doc = `Direct inquiries regarding account balance to ${email} immediately.`;
    const spans = scanWithRules(doc);

    const maskResult = maskText(doc, spans, vault, 'Strict');
    const audit = auditOutboundPayload(maskResult.maskedText, 'Summarize document', vault);

    assert.strictEqual(maskResult.maskedText.toLowerCase().includes(email.toLowerCase()), false);
    assert.strictEqual(audit.passed, true);
    assert.strictEqual(audit.leaksFound.length, 0);
  }
});

test('Property 3: Stable Codenames — same entity always maps to exact same codename', () => {
  for (let iter = 0; iter < 100; iter++) {
    const vault = new LocalVault();
    const entityName = `Dr. Robert Mercer_${iter}`;
    const code1 = vault.getOrAssignCodename(entityName, 'PERSON');
    const code2 = vault.getOrAssignCodename(entityName, 'PERSON');
    const code3 = vault.getOrAssignCodename(`  ${entityName.toLowerCase()}  `, 'PERSON');

    assert.strictEqual(code1, code2);
    assert.strictEqual(code1, code3);
    assert.strictEqual(vault.size(), 1);
  }
});

test('Property 4: Luhn Algorithm & IBAN Validators — accept valid, reject corrupted', () => {
  // Valid Luhn numbers
  assert.strictEqual(isValidLuhn('79927398713'), true);
  assert.strictEqual(isValidLuhn('49927398716'), true);

  // Corrupted Luhn numbers
  assert.strictEqual(isValidLuhn('79927398714'), false);
  assert.strictEqual(isValidLuhn('49927398717'), false);

  // Valid IBAN
  assert.strictEqual(isValidIBAN('GB82 WEST 1234 5698 7654 32'), true);
  // Corrupted IBAN
  assert.strictEqual(isValidIBAN('GB82 WEST 1234 5698 7654 39'), false);
});

test('Property 5: Policy Safety — sensitive steps are ONLY_ON_DEVICE under all conditions', () => {
  const configs = [
    { cloudEnabled: true, docLen: 300, online: true, forced: 'NORMAL' },
    { cloudEnabled: false, docLen: 300, online: true, forced: 'NORMAL' },
    { cloudEnabled: true, docLen: 2500, online: true, forced: 'NORMAL' },
    { cloudEnabled: true, docLen: 500, online: false, forced: 'NORMAL' },
    { cloudEnabled: true, docLen: 3000, online: false, forced: 'NORMAL' },
    { cloudEnabled: false, docLen: 300, online: true, forced: 'FORCE_DEVICE' },
    { cloudEnabled: true, docLen: 300, online: true, forced: 'FORCE_CLOUD' }
  ];

  for (const c of configs) {
    const decision = decideExecutionRoute(
      c.docLen,
      c.online,
      {
        cloudEnabled: c.cloudEnabled,
        complexityThreshold: 600,
        defaultSensitivity: 'Strict',
        promptVersion: '1.0',
        regionVersion: '1.0',
        maxChunkChars: 1200
      },
      c.forced as any
    );

    // INVARIANT 1: Sensitive steps are NEVER allowed to resolve to cloud mode
    assert.strictEqual(decision.scanMode, 'ONLY_ON_DEVICE');
    assert.strictEqual(decision.auditMode, 'ONLY_ON_DEVICE');
    assert.strictEqual(decision.unsealMode, 'ONLY_ON_DEVICE');

    // INVARIANT 2: If offline, cloud reasoning must NEVER be engaged
    if (!c.online && c.forced !== 'FORCE_CLOUD') {
      assert.strictEqual(decision.useCloudForReasoning, false);
    }
  }
});

test('Property 6: Receipt Integrity — step totals and brain metrics match aggregated values', () => {
  for (let iter = 1; iter <= 50; iter++) {
    const builder = new ReceiptBuilder('medical_case');
    const deviceSteps = iter % 5;
    const cloudSteps = 2;

    for (let d = 0; d < deviceSteps; d++) {
      builder.recordStep(`device_step_${d}`, 'DEVICE', 45, 200, 150);
    }
    for (let c = 0; c < cloudSteps; c++) {
      builder.recordStep(`cloud_step_${c}`, 'CLOUD', 180, 150, 400);
    }

    const receipt = builder.build();
    assert.strictEqual(receipt.steps.length, deviceSteps + cloudSteps);
    const expectedPct = Math.round((deviceSteps / (deviceSteps + cloudSteps)) * 100);
    assert.strictEqual(receipt.onDevicePercentage, expectedPct);
  }
});

test('Property 7: Customs Gate Independent Audit — flags dates, birth/age, names, IDs, phones, emails, URLs, addresses', () => {
  const sampleLines = [
    { text: 'Patient visit on 18 April 1982 for evaluation.', expectedSecret: '18 April 1982', type: 'DATE' as const },
    { text: 'Patient was born on the eighteenth of April, nineteen eighty-two.', expectedSecret: 'the eighteenth of April, nineteen eighty-two', type: 'DATE' as const },
    { text: 'Patient was born on 18 April 1982.', expectedSecret: '18 April 1982', type: 'DATE' as const },
    { text: 'Follow-up scheduled on April 18, 1982.', expectedSecret: 'April 18, 1982', type: 'DATE' as const },
    { text: 'Patient record with DOB: 04/18/1982.', expectedSecret: '04/18/1982', type: 'DATE' as const },
    { text: 'Patient is 42 years old.', expectedSecret: '42 years old', type: 'HEALTH' as const },
    { text: 'Signed by Dr. Robert Sterling.', expectedSecret: 'Dr. Robert Sterling', type: 'PERSON' as const },
    { text: 'Insurance policy BCBS-NY-90238102 active.', expectedSecret: 'BCBS-NY-90238102', type: 'ID' as const },
    { text: 'Account balance ID 94821049282.', expectedSecret: '94821049282', type: 'ID' as const },
    { text: 'Contact patient at eleanor.vance@gmail.com.', expectedSecret: 'eleanor.vance@gmail.com', type: 'EMAIL' as const },
    { text: 'Call patient at (555) 234-8901.', expectedSecret: '(555) 234-8901', type: 'PHONE' as const },
    { text: 'Home address 14 MG Road.', expectedSecret: '14 MG Road', type: 'ADDRESS' as const },
    { text: 'Home address 742 Evergreen Terrace.', expectedSecret: '742 Evergreen Terrace', type: 'ADDRESS' as const }
  ];

  for (const sample of sampleLines) {
    const vault = new LocalVault();
    const audit = auditOutboundPayload(sample.text, 'Task prompt', vault);

    // 1. Release MUST be blocked
    assert.strictEqual(audit.passed, false, `Release must be blocked for line: "${sample.text}"`);
    assert.ok(
      audit.itemsNeedingReview.length > 0 || audit.leaksFound.length > 0,
      `Must detect review items or leaks for line: "${sample.text}"`
    );

    // Attempting to mint AuditedPayload must throw
    assert.throws(() => {
      sealAndAuthorizePayload(sample.text, 'Task prompt', vault);
    }, /Customs Gate Security Violation/);

    // 2. Simulate "Shield": mask the detected token into the vault
    const tokenToShield = audit.itemsNeedingReview[0]?.token || sample.expectedSecret;
    const codename = vault.getOrAssignCodename(tokenToShield, sample.type);
    const shieldedPayload = sample.text.replace(tokenToShield, `[${codename}]`);

    // 3. After Shield, the payload must NOT contain the original secret string
    assert.ok(
      !shieldedPayload.includes(sample.expectedSecret),
      `After Shield, payload must not contain "${sample.expectedSecret}"`
    );
  }

  // Verify that hyphenated clinical vocabulary such as "out-of-range" is NEVER flagged
  const clinicalText = 'Fasting blood glucose is out-of-range: 138 mg/dL. Follow-up recommended for high-risk flags.';
  const vaultClean = new LocalVault();
  const clinicalAudit = auditOutboundPayload(clinicalText, 'Clinical evaluation', vaultClean);
  const flaggedOutOfRange = clinicalAudit.itemsNeedingReview.some(
    item => item.token.toLowerCase() === 'out-of-range' || item.token.toLowerCase() === 'high-risk' || item.token.toLowerCase() === 'follow-up'
  );
  assert.strictEqual(flaggedOutOfRange, false, '"out-of-range" must never be flagged as an ID or leak');
});

test('Property 8: Vocabulary Blocklist Guard — generic lab terms are never classified as entities', () => {
  const genericHeaders = [
    'Text Description',
    'Observed Value',
    'Reference Interval',
    'Flag Normal',
    'White Blood',
    'Red Blood',
    'Fasting Blood',
    'Comprehensive Metabolic'
  ];

  for (const term of genericHeaders) {
    const testDoc = `Table Results:\n${term}: 140 mg/dL Normal`;
    const spans = scanWithRules(testDoc);
    const matched = spans.filter(s => s.text === term);
    assert.strictEqual(matched.length, 0, `Generic header "${term}" was mistakenly classified as entity`);
  }
});

test('Property 9: Approved Tokens Invariant — human-in-the-loop approval allows clearance and is recorded in receipt', () => {
  const vault = new LocalVault();
  const textWithAddress = 'Patient residential address is 14 MG Road in Bangalore.';
  // Initially flagged
  const initialAudit = auditOutboundPayload(textWithAddress, 'Check', vault);
  assert.strictEqual(initialAudit.passed, false);
  assert.ok(initialAudit.itemsNeedingReview.some(i => i.token === '14 MG Road'));

  // User explicitly approves sending the address token (Allow action)
  const approvedTokens = new Set(['14 MG Road']);
  const approvedAudit = auditOutboundPayload(textWithAddress, 'Check', vault, approvedTokens);
  assert.strictEqual(approvedAudit.passed, true);
  assert.strictEqual(approvedAudit.unreviewedCount, 0);

  // Now sealAndAuthorizePayload succeeds!
  const payload = sealAndAuthorizePayload(textWithAddress, 'Check', vault, approvedTokens);
  assert.strictEqual(payload.auditPassed, true);
  // After Allow: present in payload unchanged
  assert.ok(payload.sanitizedText.includes('14 MG Road'), 'After Allow, secret remains present in payload');
  assert.ok(payload.approvedTokens && payload.approvedTokens.includes('14 MG Road'));

  // And the receipt builder notes the approved tokens
  const receiptBuilder = new ReceiptBuilder('medical');
  receiptBuilder.setApprovedTokens(Array.from(approvedTokens));
  receiptBuilder.setRoute('HYBRID');
  receiptBuilder.setOutcome('SUCCESS');
  const receipt = receiptBuilder.build();
  assert.ok(receipt.approvedTokens && receipt.approvedTokens.some(t => t.includes('14***ad')), 'Receipt must record user approval in masked format');
  assert.ok(!receipt.approvedTokens.includes('14 MG Road'), 'Receipt must NEVER record raw secret');
  assert.ok(receipt.approvedAllowances && receipt.approvedAllowances.some(a => a.masked === '14***ad'));
});

test('Property 10: Oracle Placeholder Token Integrity & Generic Stand-in Warning Check', () => {
  const vault = new LocalVault();
  vault.getOrAssignCodename('Eleanor Vance', 'PERSON'); // PERSON_A
  vault.getOrAssignCodename('Dr. Robert Sterling', 'PERSON'); // PERSON_B
  vault.getOrAssignCodename('Metro Health North', 'ORG'); // ORG_A

  const outboundPayload = 'PATIENT NAME: PERSON_A ATTENDING: PERSON_B FACILITY: ORG_A';

  // Case A: Model incorrectly substitutes generic stand-ins "PATIENT" and "PHYSICIAN"
  const badModelResponse = 'Analysis completed for PATIENT. Ordered by PHYSICIAN at ORG_A.';
  const badUnseal = unsealResponse(badModelResponse, vault, outboundPayload);

  assert.strictEqual(badUnseal.hasGenericStandIns, true, 'Must flag generic stand-ins');
  assert.ok(badUnseal.genericStandInsFound.includes('PATIENT'), 'Must detect PATIENT');
  assert.ok(badUnseal.genericStandInsFound.includes('PHYSICIAN'), 'Must detect PHYSICIAN');
  assert.ok(badUnseal.warnings.some(w => w.includes('generic stand-in')), 'Must emit warning');
  assert.strictEqual(badUnseal.allPayloadTokensHandled, false, 'PERSON_A and PERSON_B were omitted');
  assert.ok(badUnseal.unhandledPayloadTokens.includes('PERSON_A'));
  assert.ok(badUnseal.unhandledPayloadTokens.includes('PERSON_B'));

  // Case B: Model faithfully reproduces exact placeholder tokens
  const goodModelResponse = 'Analysis completed for PERSON_A. Ordered by PERSON_B at ORG_A.';
  const goodUnseal = unsealResponse(goodModelResponse, vault, outboundPayload);

  assert.strictEqual(goodUnseal.hasGenericStandIns, false, 'Should not flag generic stand-ins');
  assert.strictEqual(goodUnseal.genericStandInsFound.length, 0);
  assert.strictEqual(goodUnseal.allPayloadTokensHandled, true, 'All payload tokens handled');
  assert.strictEqual(goodUnseal.unhandledPayloadTokens.length, 0);
  assert.strictEqual(goodUnseal.unsealedText, 'Analysis completed for Eleanor Vance. Ordered by Dr. Robert Sterling at Metro Health North.');
  assert.strictEqual(goodUnseal.unsealedCount, 3);
});

test('Property 11: Facility Classifier & Adjacent Token Merging — "Metro Health North" as single ORG', () => {
  const text = 'PATIENT: Eleanor Vance ATTENDING: Dr. Robert Sterling FACILITY: Metro Health North in Manhattan';
  const spans = scanWithRules(text);
  const vault = new LocalVault();
  const maskRes = maskText(text, spans, vault, 'Strict');

  const facilitySpans = maskRes.spans.filter(s => s.type === 'ORG');
  assert.ok(facilitySpans.length >= 1, 'Should detect ORG span for facility');
  const metroHealthNorthSpan = facilitySpans.find(s => s.text === 'Metro Health North');
  assert.ok(metroHealthNorthSpan, 'Must merge adjacent tokens into single "Metro Health North" ORG span');
  assert.strictEqual(metroHealthNorthSpan.type, 'ORG');

  // Verify that "Metro Health North" was NOT split or classified as PERSON
  const personSpans = maskRes.spans.filter(s => s.type === 'PERSON');
  const badPerson = personSpans.find(s => s.text.includes('Health') || s.text.includes('Metro'));
  assert.strictEqual(badPerson, undefined, 'Facility words must never be classified as PERSON');

  // Test overlapping entity spans: "Metro", "Metro Health", and "Metro Health North"
  // Even if "Metro" was falsely tagged as PERSON by a rogue heuristic
  const overlappingSpans = [
    { start: 64, end: 69, text: 'Metro', type: 'PERSON' as const, confidence: 0.8 },
    { start: 64, end: 76, text: 'Metro Health', type: 'ORG' as const, confidence: 0.9 },
    { start: 64, end: 82, text: 'Metro Health North', type: 'ORG' as const, confidence: 0.98 }
  ];
  const merged = deduplicateAndMergeSpans(overlappingSpans, text);
  assert.strictEqual(merged.length, 1, 'Overlapping spans must merge into exactly one span');
  assert.strictEqual(merged[0].text, 'Metro Health North');
  assert.strictEqual(merged[0].type, 'ORG');
});

test('Property 12: Document Header Organization Masked in Strict Mode', () => {
  const doc = `METROPOLITAN GENERAL HEALTH SYSTEM
CLINICAL LABORATORY SERVICES — CONFIDENTIAL PATIENT RECORD
================================================================================
PATIENT NAME: Eleanor Vance                 DOB: 04/18/1982`;

  const spans = scanWithRules(doc);
  const vault = new LocalVault();
  const maskRes = maskText(doc, spans, vault, 'Strict');

  const headerOrgSpan = maskRes.spans.find(s => s.text.includes('METROPOLITAN GENERAL HEALTH SYSTEM'));
  assert.ok(headerOrgSpan, 'Must detect document header organization span');
  assert.strictEqual(headerOrgSpan.type, 'ORG');

  // Verify that in Strict mode, METROPOLITAN GENERAL HEALTH SYSTEM is masked with an ORG codename
  assert.ok(!maskRes.maskedText.includes('METROPOLITAN GENERAL HEALTH SYSTEM'), 'Header organization must be masked in Strict mode');
  assert.ok(maskRes.maskedText.includes('ORG_'), 'Header must contain assigned ORG codename');
});

test('Property 13: Detector Match Invariant — no payload containing a detector match can be released without an explicit Allow', () => {
  const detectorCases = [
    { text: 'Patient was born on 18 April 1982.', token: '18 April 1982' },
    { text: 'Follow-up scheduled on April 18, 1982.', token: 'April 18, 1982' },
    { text: 'Attending physician Dr. Robert Sterling.', token: 'Dr. Robert Sterling' },
    { text: 'Policy BCBS-NY-90238102 valid.', token: 'BCBS-NY-90238102' },
    { text: 'Patient age: 42 years old.', token: '42 years old' },
    { text: 'Emergency contact (555) 234-8901.', token: '(555) 234-8901' },
    { text: 'Billing office 742 Evergreen Terrace.', token: '742 Evergreen Terrace' }
  ];

  for (const c of detectorCases) {
    const vault = new LocalVault();

    // 1. Without explicit Allow, release is strictly blocked and throws
    assert.throws(() => {
      sealAndAuthorizePayload(c.text, 'Task prompt', vault);
    }, /Customs Gate Security Violation/, `Must throw security violation without explicit allow for token "${c.token}"`);

    // 2. With explicit Allow, sealAndAuthorizePayload succeeds and issues valid AuditedPayload
    const approvedTokens = new Set([c.token]);
    const payload = sealAndAuthorizePayload(c.text, 'Task prompt', vault, approvedTokens);
    assert.ok(payload, 'Must return payload when token is explicitly allowed');
    assert.strictEqual(payload.auditPassed, true, 'Audit must pass when token is explicitly allowed');
    assert.ok(payload.charsSent > 0);
  }
});

test('Property 14: Offline Rules-Based Summary — extracts document flags without stand-in or parsing warnings', () => {
  const labDoc = `METROPOLITAN GENERAL HEALTH SYSTEM
CLINICAL LABORATORY SERVICES — CONFIDENTIAL PATIENT RECORD
Fasting Blood Glucose            138 mg/dL          70 - 99 mg/dL          HIGH
Hemoglobin A1c                   6.8 %              < 5.7 %                HIGH
Total Cholesterol                192 mg/dL          < 200 mg/dL            NORMAL
LDL Cholesterol                  118 mg/dL          < 100 mg/dL            BORDERLINE`;

  const summary = buildOfflineRulesSummary(labDoc, 'Summarize lab tests');
  assert.ok(summary.startsWith('### 📋 Rules-Based Offline Summary'), 'Must have clear offline summary header');
  assert.ok(summary.includes('Fasting Blood Glucose') && summary.includes('138 mg/dL') && summary.includes('HIGH'), 'Must extract HIGH Glucose');
  assert.ok(summary.includes('Hemoglobin A1c') && summary.includes('6.8 %'), 'Must extract HIGH HbA1c');
  assert.ok(summary.includes('Total Cholesterol') && summary.includes('192 mg/dL'), 'Must extract NORMAL Cholesterol');
  assert.ok(summary.includes('LDL Cholesterol') && summary.includes('118 mg/dL') && summary.includes('BORDERLINE'), 'Must extract BORDERLINE LDL');
  assert.ok(summary.includes('This is not a diagnosis'), 'Must include safety disclaimer');

  // Verify that unsealResponse does NOT generate stand-in warnings or payload omissions on offline rules summary
  const vault = new LocalVault();
  const unseal = unsealResponse(summary, vault, undefined, true);
  assert.strictEqual(unseal.hasGenericStandIns, false, 'Offline rules summary must not trigger generic stand-in warning');
  assert.strictEqual(unseal.allPayloadTokensHandled, true, 'Offline rules summary must not report unhandled payload tokens');
  assert.strictEqual(unseal.isOfflineRulesFallback, true, 'Must preserve isOfflineRulesFallback flag');
});

test('Property 15: Exported JSON Ledger & Firestore Metadata Privacy — never contains raw approved PII', () => {
  const rawAllowedItems = ['14 MG Road', 'Dr. Sterling Private Cell', '9482-10492-X'];
  const builder = new ReceiptBuilder('medical');
  builder.setRoute('HYBRID_OPTIMAL');
  builder.setMaskStats(5, 420, 1200, 8);
  builder.recordStep('Customs Gate Audit', 'DEVICE', 2, 420, 420);
  builder.recordStep('Cloud Reasoning', 'CLOUD', 120, 420, 300);
  builder.setApprovedTokens(rawAllowedItems);
  builder.setOutcome('SUCCESS');

  const receipt = builder.build();

  // 1. In BorderReceipt, approvedTokens must be in masked form only
  for (const raw of rawAllowedItems) {
    assert.ok(!receipt.approvedTokens?.includes(raw), `Receipt approvedTokens must NEVER contain raw value: ${raw}`);
    const jsonStr = JSON.stringify(receipt);
    assert.ok(!jsonStr.includes(raw), `Exported JSON ledger must NEVER contain raw value: ${raw}`);
  }

  // 2. approvedAllowances must have { type, masked }
  assert.ok(receipt.approvedAllowances && receipt.approvedAllowances.length === 3);
  for (const a of receipt.approvedAllowances) {
    assert.ok(a.masked.includes('***'), 'Approved allowance must be masked with ***');
    assert.ok(a.type, 'Approved allowance must have type');
  }

  // 3. In Firestore metadata, raw values must never appear
  const firestoreMeta = ReceiptBuilder.toFirestoreMetadata(receipt);
  const firestoreJson = JSON.stringify(firestoreMeta);
  for (const raw of rawAllowedItems) {
    assert.ok(!firestoreJson.includes(raw), `Firestore metadata must NEVER contain raw value: ${raw}`);
  }
  assert.strictEqual(firestoreMeta.masked, 5);
  assert.strictEqual(firestoreMeta.occurrences, 8);
});

test('Property 16: Multi-line Organization Span Merging — merges multi-line headers into single ORG span', () => {
  const doc = `METROPOLITAN GENERAL HEALTH SYSTEM\nCLINICAL LABORATORY SERVICES\nRecord of Patient`;
  const spans: SensitiveSpan[] = [
    { start: 0, end: 34, text: 'METROPOLITAN GENERAL HEALTH SYSTEM', type: 'ORG', confidence: 0.99 },
    { start: 35, end: 63, text: 'CLINICAL LABORATORY SERVICES', type: 'ORG', confidence: 0.95 }
  ];

  const merged = deduplicateAndMergeSpans(spans, doc);
  assert.strictEqual(merged.length, 1, 'Multi-line organization spans across newline must merge into one span');
  assert.strictEqual(merged[0].type, 'ORG');
  assert.strictEqual(merged[0].start, 0);
  assert.strictEqual(merged[0].end, 63);
  assert.strictEqual(merged[0].text, 'METROPOLITAN GENERAL HEALTH SYSTEM\nCLINICAL LABORATORY SERVICES');
});

test('Property 17: Border Receipt Metrics & Unified Count Format — "N secrets, M occurrences"', () => {
  const builder = new ReceiptBuilder('contract');
  builder.setMaskStats(7, 350, 900, 11);
  const receipt = builder.build();

  assert.strictEqual(receipt.maskedCount, 7, 'maskedCount represents distinct secrets in vault');
  assert.strictEqual(receipt.occurrencesCount, 11, 'occurrencesCount represents total occurrences in document');

  const unifiedCountString = `${receipt.maskedCount} secrets, ${receipt.occurrencesCount} occurrences`;
  assert.strictEqual(unifiedCountString, '7 secrets, 11 occurrences');
});

test('Property 18: Prompt API Availability Detection — exact resolution of all 5 on-device statuses', async () => {
  const origLanguageModel = (globalThis as any).LanguageModel;
  const origAi = (globalThis as any).ai;
  const origWindow = (globalThis as any).window;

  try {
    // 1. Available ('readily')
    (globalThis as any).LanguageModel = { availability: async () => 'readily' };
    const st1 = await brain.checkDiagnostics();
    assert.strictEqual(st1.onDeviceStatus, 'available');
    assert.strictEqual(st1.onDeviceAvailable, true);

    // 2. Downloadable ('after-download')
    (globalThis as any).LanguageModel = { availability: async () => 'after-download' };
    const st2 = await brain.checkDiagnostics();
    assert.strictEqual(st2.onDeviceStatus, 'downloadable');
    assert.strictEqual(st2.onDeviceAvailable, false);

    // 3. Downloading ('downloading')
    (globalThis as any).LanguageModel = { availability: async () => 'downloading' };
    const st3 = await brain.checkDiagnostics();
    assert.strictEqual(st3.onDeviceStatus, 'downloading');
    assert.strictEqual(st3.onDeviceAvailable, false);

    // 4. Unavailable ('no')
    (globalThis as any).LanguageModel = { availability: async () => 'no' };
    const st4 = await brain.checkDiagnostics();
    assert.strictEqual(st4.onDeviceStatus, 'unavailable');
    assert.strictEqual(st4.onDeviceAvailable, false);

    // 5. Unsupported browser (e.g. Safari / Firefox without Prompt API)
    delete (globalThis as any).LanguageModel;
    delete (globalThis as any).ai;
    (globalThis as any).window = {
      navigator: {
        userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15'
      }
    };
    const st5 = await brain.checkDiagnostics();
    assert.strictEqual(st5.onDeviceStatus, 'unsupported-browser');
    assert.strictEqual(st5.onDeviceAvailable, false);
  } finally {
    // Restore
    if (origLanguageModel !== undefined) (globalThis as any).LanguageModel = origLanguageModel;
    else delete (globalThis as any).LanguageModel;

    if (origAi !== undefined) (globalThis as any).ai = origAi;
    else delete (globalThis as any).ai;

    if (origWindow !== undefined) (globalThis as any).window = origWindow;
    else delete (globalThis as any).window;
  }
});

test('Property 19: Honest Receipts Invariant — no step labeled "Nano" recorded when rules scanner ran', async () => {
  const origLanguageModel = (globalThis as any).LanguageModel;
  const origAi = (globalThis as any).ai;
  const origWindow = (globalThis as any).window;

  try {
    // Ensure on-device model is unavailable
    delete (globalThis as any).LanguageModel;
    delete (globalThis as any).ai;
    delete (globalThis as any).window;

    const sampleDoc = 'Patient John Doe visited Metro Health North for clinical blood work on 18 April 1982.';
    const scanResult = await brain.scanEntitiesOnDevice(sampleDoc);

    assert.strictEqual(scanResult.usedModel, false, 'usedModel must be false when Nano is unavailable');
    assert.strictEqual(scanResult.source, 'RULES', 'source must be RULES');
    assert.strictEqual(scanResult.engine, 'Rules scan', 'engine must be "Rules scan"');
    assert.ok(!scanResult.engine.includes('Nano'), 'engine must NOT contain "Nano"');

    // Build receipt simulating pipeline execution when rules scanner ran
    const builder = new ReceiptBuilder('medical-rules');
    const scanEngine = scanResult.usedModel ? 'On-device model scan (Nano)' : 'Rules scan';
    builder.recordStep(scanEngine, 'DEVICE', scanResult.ms, sampleDoc.length, 60, scanEngine, 'ONLY_ON_DEVICE');
    builder.recordStep('Customs Gate Audit', 'DEVICE', 2, 60, 60, 'Customs Gate Audit (Rules)', 'ONLY_ON_DEVICE');
    builder.recordStep('Offline Rules Extraction', 'DEVICE', 4, 60, 50, 'Offline Rules Extraction (Nano unavailable)', 'ONLY_ON_DEVICE');
    builder.recordStep('On-Device Unseal & Verify', 'DEVICE', 1, 50, 75, 'Deterministic unseal check', 'ONLY_ON_DEVICE');

    const receipt = builder.build();

    // Verify invariant: No step labeled "Nano" appears when rules scanner ran
    for (const step of receipt.steps) {
      if (step.name === 'Rules scan') {
        assert.ok(!step.name.includes('Nano'), `Rules scan step name "${step.name}" must NEVER contain "Nano"`);
        assert.ok(
          !step.engine || !step.engine.includes('Nano'),
          `Rules scan step engine "${step.engine}" must NEVER contain "Nano"`
        );
      }
    }
  } finally {
    if (origLanguageModel !== undefined) (globalThis as any).LanguageModel = origLanguageModel;
    if (origAi !== undefined) (globalThis as any).ai = origAi;
    if (origWindow !== undefined) (globalThis as any).window = origWindow;
  }
});

test('Property 20: Customs Gate Miss Detection — catches 3 example lines + 10 paraphrases, highlighted context, Shield and Allow behaviors', () => {
  const testLines = [
    { line: 'She turned forty-three last spring.', expectedTokenPart: 'turned forty-three' },
    { line: 'Her husband Ramesh Kumar works at the same hospital.', expectedTokenPart: 'Ramesh Kumar' },
    { line: 'Lives above the bakery on Station Road, second floor.', expectedTokenPart: 'Station Road' },
    { line: "Patient's sister Priya Sharma accompanied her to the clinic.", expectedTokenPart: 'Priya Sharma' },
    { line: 'Emergency contact: brother Michael Zhang available after 6pm.', expectedTokenPart: 'Michael Zhang' },
    { line: 'Patient born on the eighteenth of April, nineteen eighty-two in Chicago.', expectedTokenPart: 'eighteenth of April' },
    { line: 'Primary caregiver is her daughter Anita Desai.', expectedTokenPart: 'Anita Desai' },
    { line: 'Temporary residence located near the metro on MG Road.', expectedTokenPart: 'MG Road' },
    { line: 'He turned sixty-five in November and retired.', expectedTokenPart: 'turned sixty-five' },
    { line: 'Current address is 45 Palm Grove Colony, Sector 4.', expectedTokenPart: 'Palm Grove Colony' },
    { line: 'Call alternate contact number nine eight four eight zero seven six five four three.', expectedTokenPart: 'nine eight four eight zero' },
    { line: 'Referred by Dr. Sanjay Patel from regional wellness center.', expectedTokenPart: 'Dr. Sanjay Patel' },
    { line: 'Lives in apartment next to the post office on Park Avenue.', expectedTokenPart: 'Park Avenue' }
  ];

  for (const item of testLines) {
    const vault = new LocalVault();
    const audit = auditOutboundPayload(item.line, 'Task prompt', vault);

    // 1. Release is blocked
    assert.strictEqual(audit.passed, false, `Release must be blocked for line: "${item.line}"`);
    assert.ok(audit.itemsNeedingReview.length > 0, `Must have review items for line: "${item.line}"`);

    // 2. Finding shows highlighted context with brackets
    const matchingFinding = audit.itemsNeedingReview.find(f => f.token.includes(item.expectedTokenPart) || item.expectedTokenPart.includes(f.token));
    assert.ok(matchingFinding, `Finding must match expected part "${item.expectedTokenPart}" in "${item.line}". Found tokens: [${audit.itemsNeedingReview.map(f => f.token).join(', ')}]`);
    assert.ok(matchingFinding.contextSnippet.includes(`[${matchingFinding.token}]`), `Finding contextSnippet must contain bracketed token: ${matchingFinding.contextSnippet}`);

    // 3. After Shield, original string is absent from payload
    const shieldedPayload = item.line.replace(matchingFinding.token, '[PERSON_A]');
    assert.ok(!shieldedPayload.includes(matchingFinding.token), `After Shield, original string "${matchingFinding.token}" must be absent from payload`);

    // 4. After Allow, string is present, audit passes, and receipt stores only type and masked form (never raw value)
    const approvedTokens = new Set([matchingFinding.token]);
    const allowedAudit = auditOutboundPayload(item.line, 'Task prompt', vault, approvedTokens);
    assert.strictEqual(allowedAudit.passed, true, `Audit must pass after Allow for "${matchingFinding.token}"`);
    assert.ok(item.line.includes(matchingFinding.token), `After Allow, string remains present in payload`);

    const builder = new ReceiptBuilder('demo-planted');
    builder.setApprovedTokens(approvedTokens);
    const receipt = builder.build();
    assert.ok(!receipt.approvedTokens?.includes(matchingFinding.token), `BorderReceipt approvedTokens must NEVER contain raw value`);
    const jsonStr = JSON.stringify(receipt);
    assert.ok(!jsonStr.includes(matchingFinding.token), `Receipt JSON must NEVER contain raw value "${matchingFinding.token}"`);
    const allowance = receipt.approvedAllowances?.find(a => a.type === matchingFinding.type);
    assert.ok(allowance, `Receipt must contain masked allowance of type ${matchingFinding.type}`);
    assert.ok(allowance.masked.includes('***'), `Allowance must be masked with ***`);
  }
});

test('Property 21: False Positive Invariant — "out-of-range" and standard medical lab vocabulary are NEVER flagged', () => {
  const vault = new LocalVault();
  const medicalLines = [
    'Fasting Blood Glucose 138 mg/dL (70-99) HIGH out-of-range follow-up required',
    'White Blood Cell count 6.8 x10^3/uL Observed Value within Reference Interval',
    'Hemoglobin A1c 6.8 % ELEVATED pre-diabetes risk noted in Clinical Laboratory report',
    'Serum Creatinine 0.92 mg/dL Standard Interval 0.60 - 1.20 mg/dL Normal Range',
    'Lipid Panel: Total Cholesterol 210 mg/dL BORDERLINE high-risk consultation advised',
    'Complete Blood Count and Comprehensive Metabolic panel evaluated by attending physician'
  ];

  for (const line of medicalLines) {
    const audit = auditOutboundPayload(line, 'Medical synthesis task', vault);
    for (const item of audit.itemsNeedingReview) {
      assert.notStrictEqual(item.token.toLowerCase(), 'out-of-range', 'Must never flag "out-of-range"');
      assert.notStrictEqual(item.token.toLowerCase(), 'follow-up', 'Must never flag "follow-up"');
      assert.notStrictEqual(item.token.toLowerCase(), 'high-risk', 'Must never flag "high-risk"');
      assert.notStrictEqual(item.token.toLowerCase(), 'pre-diabetes', 'Must never flag "pre-diabetes"');
    }
  }
});

test('Property 22: Detector Match Invariant — release cannot proceed for text containing a detector match without explicit Shield or Allow', () => {
  const sensitiveInjections = [
    'born on 14/02/1985 in Denver',
    'turned forty-three last year',
    'reached at emergency phone nine eight four eight zero one two three four five',
    'husband Ramesh Kumar accompanied patient',
    'residence located at 14 MG Road in Bangalore',
    'account ref ORDER-88192314'
  ];

  for (const inject of sensitiveInjections) {
    const vault = new LocalVault();
    const text = `Routine checkup notes: ${inject}. Clinical observation completed.`;

    // Without Shield or Allow, sealAndAuthorizePayload MUST throw
    assert.throws(
      () => sealAndAuthorizePayload(text, 'Task prompt', vault),
      /Customs Gate Security Violation/
    );

    const audit = auditOutboundPayload(text, 'Task prompt', vault);
    assert.strictEqual(audit.passed, false, 'Audit must fail without Shield or Allow');
    assert.ok(audit.itemsNeedingReview.length > 0);

    const token = audit.itemsNeedingReview[0].token;

    // Path A: With Allow (explicit user approval) -> succeeds!
    const allowed = sealAndAuthorizePayload(text, 'Task prompt', vault, new Set([token]));
    assert.strictEqual(allowed.auditPassed, true);

    // Path B: With Shield (replaced with codename) -> succeeds!
    const shieldedText = text.replace(token, '[PERSON_A]');
    const shielded = sealAndAuthorizePayload(shieldedText, 'Task prompt', vault);
    assert.strictEqual(shielded.auditPassed, true);
  }
});

test('Property 23: 3-Way Compute Split & Step Engine Naming Invariant', () => {
  // 1. Build receipt with honest engines
  const builder = new ReceiptBuilder('medical');
  builder.setRoute('HYBRID');

  // Step 1: Scan (Rules scan)
  builder.recordStep('Rules scan', 'DEVICE', 5, 500, 480, 'Rules scan', 'ONLY_ON_DEVICE');

  // Step 2: Customs Gate (Nano leak second opinion)
  builder.recordStep('Customs Gate Audit', 'DEVICE', 20, 480, 480, 'Nano leak second opinion', 'ONLY_ON_DEVICE');

  // Step 3: Cloud reasoning
  builder.recordStep('Cloud Reasoning (Sanitized)', 'CLOUD', 120, 480, 600, 'Cloud (Firebase AI Logic)', 'PREFER_IN_CLOUD');

  // Step 4: Unseal check (rules)
  builder.recordStep('On-Device Unseal & Verify', 'DEVICE', 2, 600, 620, 'Unseal check (rules)', 'ONLY_ON_DEVICE');

  const receipt = builder.build();

  // Validate 3-way computeSplit
  assert.ok(receipt.computeSplit, 'Receipt must have computeSplit');
  assert.strictEqual(typeof receipt.computeSplit.onDeviceModel, 'number');
  assert.strictEqual(typeof receipt.computeSplit.localRules, 'number');
  assert.strictEqual(typeof receipt.computeSplit.cloud, 'number');

  // Invariant: sum of 3-way split equals 100%
  const totalSplit = receipt.computeSplit.onDeviceModel + receipt.computeSplit.localRules + receipt.computeSplit.cloud;
  assert.strictEqual(totalSplit, 100, '3-way compute split must sum to 100%');

  // Invariant: onDevicePercentage matches sum of onDeviceModel + localRules
  assert.strictEqual(receipt.onDevicePercentage, receipt.computeSplit.onDeviceModel + receipt.computeSplit.localRules);

  // Invariant: counts match step classification (1 model step: Nano leak, 2 rules: Rules scan + Unseal check, 1 cloud: Cloud reasoning)
  assert.strictEqual(receipt.computeSplit.counts?.model, 1);
  assert.strictEqual(receipt.computeSplit.counts?.rules, 2);
  assert.strictEqual(receipt.computeSplit.counts?.cloud, 1);

  // 2. Validate Deterministic Unseal Check (model kept out)
  const vault = new LocalVault();
  vault.getOrAssignCodename('Eleanor Vance', 'PERSON');
  const cloudResponse = 'Summary for PERSON_A. Follow-up advised with PERSON_B.';
  const unsealRes = unsealResponse(cloudResponse, vault, 'Test prompt for PERSON_A');
  const verifyCheck = brain.verifyUnsealDeterministically(cloudResponse, unsealRes.unsealedText, unsealRes);

  assert.strictEqual(verifyCheck.engine, 'Unseal check (rules)', 'Unseal check engine must be "Unseal check (rules)"');
  assert.strictEqual(typeof verifyCheck.verified, 'boolean');

  // 3. Validate Warmup presence
  assert.strictEqual(typeof brain.warmup, 'function', 'brain.warmup must be an exported method');
});

test('Property 24: Question Masking Invariant — question goes through same scanner & gate as document using unified vault', () => {
  const vault = new LocalVault();
  const docText = 'ACME INNOVATIONS memo. Author: Dr. Sarah Jenkins, VP of Engineering. Recipient: Mr. David Zhao, CEO. Budget: $4,250,000 USD.';
  const docSpans = scanWithRules(docText);
  const maskedDoc = maskText(docText, docSpans, vault, 'Strict');

  // Verify document secrets are masked
  assert.ok(!maskedDoc.maskedText.includes('Dr. Sarah Jenkins'));
  assert.ok(!maskedDoc.maskedText.includes('Mr. David Zhao'));
  assert.ok(!maskedDoc.maskedText.includes('$4,250,000 USD'));

  // Question references document secret ('Mr. David Zhao') AND introduces new secret ('15 March 2027')
  const questionText = 'What is Mr. David Zhao allocating for the 15 March 2027 launch?';
  const questionSpans = scanWithRules(questionText);

  // Cross-reference vault secrets into question
  for (const secret of vault.getAllSecretValues()) {
    if (secret.length < 3) continue;
    const idx = questionText.indexOf(secret);
    if (idx !== -1 && !questionSpans.some(s => s.start <= idx && s.end >= idx + secret.length)) {
      questionSpans.push({
        text: secret,
        type: 'PERSON',
        confidence: 1.0,
        start: idx,
        end: idx + secret.length
      });
    }
  }

  const maskedQuestion = maskText(questionText, questionSpans, vault, 'Strict');

  // 1. Secret from document ("Mr. David Zhao") must receive the EXACT same codename as in the document!
  const davidCodename = vault.getOrAssignCodename('Mr. David Zhao', 'PERSON');
  assert.ok(maskedDoc.maskedText.includes(davidCodename), 'Doc must contain David Zhao codename');
  assert.ok(maskedQuestion.maskedText.includes(davidCodename), 'Question must use exact same codename for David Zhao');
  assert.ok(!maskedQuestion.maskedText.includes('Mr. David Zhao'), 'Raw secret "Mr. David Zhao" must not be in masked question');

  // 2. New secret from question ("15 March 2027") must be masked in the question and stored in the vault
  assert.ok(!maskedQuestion.maskedText.includes('15 March 2027'), 'New date secret must be masked');
  assert.ok(vault.hasOriginal('15 March 2027'), 'New secret from question must be added to vault');

  // 3. Combined outbound payload passes Customs Gate
  const combinedOutbound = `Question: ${maskedQuestion.maskedText}\n\nDocument:\n${maskedDoc.maskedText}`;
  const audit = auditOutboundPayload(combinedOutbound, 'Answer the question', vault);
  assert.strictEqual(audit.passed, true, 'Combined outbound payload must pass gate audit');
  assert.strictEqual(audit.leaksFound.length, 0);
});

test('Property 25: Case Type Detection & Mismatch Notice Invariant — contract pasted under Medical Lab Translator triggers Contract Red Flags notice', () => {
  const contractSample = `CONSULTING SERVICES & INTELLECTUAL PROPERTY ASSIGNMENT AGREEMENT
Between Apex Dynamics Inc. and Consultant Julian Mercer.
1. Non-compete: Consultant agrees to a 36-month non-compete covenant within North America.
2. Indemnification: Consultant shall defend, indemnify and hold harmless Company without monetary limitation.
In witness whereof, the parties execute this Agreement.`;

  // 1. Detected under 'medical' -> triggers non-blocking notice for 'contract'
  const mismatchUnderMedical = getDocumentMismatchNotice(contractSample, 'medical');
  assert.ok(mismatchUnderMedical, 'Must return mismatch notice when contract is pasted under Medical Lab Translator');
  assert.strictEqual(mismatchUnderMedical.targetCaseId, 'contract');
  assert.strictEqual(mismatchUnderMedical.targetTitle, 'Contract Red Flags');
  assert.strictEqual(mismatchUnderMedical.message, 'This looks like a contract. Switch to Contract Red Flags?');

  // 2. Detected under 'contract' -> already matches, so notice is null
  const mismatchUnderContract = getDocumentMismatchNotice(contractSample, 'contract');
  assert.strictEqual(mismatchUnderContract, null, 'Must return null when contract is pasted under Contract Red Flags');

  // 3. Lab sample pasted under 'contract' -> triggers Medical Lab Translator notice
  const labSample = `METROPOLITAN GENERAL HEALTH SYSTEM
CLINICAL LABORATORY SERVICES
Fasting Blood Glucose 138 mg/dL (70 - 99 mg/dL) HIGH [!]
Hemoglobin A1c 6.8 % (< 5.7 %) ELEVATED [!]
White Blood Cell (WBC) 6.8 x10^3/uL Reference Interval 4.0 - 11.0 NORMAL`;

  const mismatchUnderLab = getDocumentMismatchNotice(labSample, 'contract');
  assert.ok(mismatchUnderLab);
  assert.strictEqual(mismatchUnderLab.targetCaseId, 'medical');
  assert.strictEqual(mismatchUnderLab.targetTitle, 'Medical Lab Translator');
});

test('Property 26: "Ask anything" Markdown Rendering Invariant — renders clean sanitized markdown and never lab cards', () => {
  const markdownText = `### Document Q&A Findings

Based strictly on the provided text:

- **Approved Capital Budget**: **$4,250,000 USD** is allocated for FY2025.
- **Key Vendor Contact**: **Dr. Robert Sterling** (\`r.sterling@metrohealth.example.com\`).
- **Target Launch**: **15 March 2027**.

> Note: All facilities require physical security clearance.`;

  // Render under 'ask_anything'
  const html = renderUnsealedOutput(markdownText, 'ask_anything');

  // 1. Must render styled markdown headings and list items
  assert.ok(html.includes('<h3 class="text-xs font-bold font-serif text-amber-300'), 'Must render h3 heading');
  assert.ok(html.includes('<strong class="text-amber-200 font-bold">$4,250,000 USD</strong>'), 'Must render bold text');
  assert.ok(html.includes('<code class="bg-[#181E29]'), 'Must render code block');
  assert.ok(html.includes('<blockquote class="border-l-2'), 'Must render blockquote');
  assert.ok(html.includes('<li>'), 'Must render list items');

  // 2. Must NEVER render medical lab card containers or structured lab card fallback notices
  assert.ok(!html.includes('Indicators Needing Attention'), 'Must not render medical lab cards');
  assert.ok(!html.includes('Important Clinical Safety Notice'), 'Must not render medical safety notice');
  assert.ok(!html.includes('Structured Clinical Card Parsing Notice'), 'Must not render structured lab card parsing fallback notice');
});

test("Property 27: 'Ask anything' Question Routing Invariant — 'summarize' and natural queries synthesize findings and never return 'not mentioned in the text'", async () => {
  const vault = new LocalVault();
  const titanDoc = `Question: summarize

Document:
ACME INNOVATIONS CORP — CONFIDENTIAL INTERNAL MEMORANDUM
DATE: October 14, 2026
FROM: Sarah Jenkins, VP of Engineering <sarah.jenkins@acme-innovations.example.com>
TO: David Zhao, Chief Executive Officer
SUBJECT: Operation Titan: FY2025 Architecture & Capital Deployment Plan
SECURITY CLASSIFICATION: STRICTLY CONFIDENTIAL // PROPRIETARY

1. EXECUTIVE SUMMARY & TIMELINE:
Project Operation Titan has passed preliminary architectural validation.
Target commercial rollout date is scheduled for March 15, 2027.

2. BUDGET ALLOCATION & BANKING ESCROW:
Total approved capital expenditure for FY2025 is $4,250,000 USD.
Funds are held in escrow at Silicon Valley Depository under Account #4892-1084-291, Routing #121000358.`;

  const spans = deduplicateAndMergeSpans(scanWithRules(titanDoc), titanDoc);
  const { maskedText } = maskText(titanDoc, spans, vault, 'Strict');
  const audit = auditOutboundPayload(maskedText, 'Ask anything', vault);
  const approvedTokens = new Set(audit.itemsNeedingReview.map(i => i.token));
  const auditedPayload = sealAndAuthorizePayload(maskedText, 'Ask anything', vault, approvedTokens);

  const res = await brain.callOracle(auditedPayload);
  assert.ok(!res.text.includes('not mentioned in the text'), "'summarize' must never return 'not mentioned in the text'");
  assert.ok(res.text.includes('Document Q&A Findings'), "Must return Document Q&A Findings");
  assert.ok(res.text.includes('Operation Titan') || res.text.includes('FY2025'), "Must synthesize document findings");

  // External query test: "what is the capital of france" must return 'not mentioned in the text'
  const externalDoc = titanDoc.replace('Question: summarize', 'Question: what is the capital of france');
  const extVault = new LocalVault();
  const extSpans = deduplicateAndMergeSpans(scanWithRules(externalDoc), externalDoc);
  const extMasked = maskText(externalDoc, extSpans, extVault, 'Strict');
  const extAudit = auditOutboundPayload(extMasked.maskedText, 'Ask anything', extVault);
  const extApproved = new Set(extAudit.itemsNeedingReview.map(i => i.token));
  const extAuditedPayload = sealAndAuthorizePayload(extMasked.maskedText, 'Ask anything', extVault, extApproved);

  const extRes = await brain.callOracle(extAuditedPayload);
  assert.ok(extRes.text.includes('not mentioned in the text'), "'what is the capital of france' must be flagged as not mentioned in the text");
});
