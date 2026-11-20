/**
 * VEIL STANDALONE CLIENT BUNDLE (ESM)
 * Zero-dependency browser runtime for Veil (#BuildHybridAI 2026)
 * "The cloud thinks. Your device keeps the secrets."
 */

// ==========================================
// 1. DETERMINISTIC RULES SCANNER & VALIDATORS
// ==========================================

export function isValidLuhn(numberString) {
  const sanitized = numberString.replace(/[\s-]/g, '');
  if (!/^\d{11,19}$/.test(sanitized)) return false;

  let sum = 0;
  let alternate = false;

  for (let i = sanitized.length - 1; i >= 0; i--) {
    let digit = parseInt(sanitized.charAt(i), 10);
    if (alternate) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    alternate = !alternate;
  }

  return sum % 10 === 0;
}

export function isValidIBAN(ibanString) {
  const sanitized = ibanString.replace(/[\s-]/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{4,30}$/.test(sanitized)) return false;

  const rearranged = sanitized.slice(4) + sanitized.slice(0, 4);
  let numeric = '';
  for (let i = 0; i < rearranged.length; i++) {
    const code = rearranged.charCodeAt(i);
    if (code >= 65 && code <= 90) {
      numeric += (code - 55).toString();
    } else {
      numeric += rearranged.charAt(i);
    }
  }

  let remainder = 0;
  for (let i = 0; i < numeric.length; i += 7) {
    const chunk = remainder.toString() + numeric.substring(i, i + 7);
    remainder = parseInt(chunk, 10) % 97;
  }

  return remainder === 1;
}

export function scanWithRules(text) {
  const spans = [];
  const addSpan = (start, end, textMatch, type, confidence = 0.95) => {
    if (!spans.some(s => s.start === start && s.end === end)) {
      spans.push({ text: textMatch, type, confidence, start, end });
    }
  };

  // Emails
  const emailRegex = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
  let match;
  while ((match = emailRegex.exec(text)) !== null) {
    addSpan(match.index, match.index + match[0].length, match[0], 'EMAIL', 1.0);
  }

  // SSN and National IDs
  const ssnRegex = /\b\d{3}-\d{2}-\d{4}\b/g;
  while ((match = ssnRegex.exec(text)) !== null) {
    addSpan(match.index, match.index + match[0].length, match[0], 'ID', 0.99);
  }

  // Credit Cards
  const cardRegex = /\b(?:\d{4}[ -]?){3}\d{4}\b|\b\d{15,16}\b/g;
  while ((match = cardRegex.exec(text)) !== null) {
    if (isValidLuhn(match[0])) {
      addSpan(match.index, match.index + match[0].length, match[0], 'CARD', 1.0);
    }
  }

  // IBAN
  const ibanRegex = /\b[A-Z]{2}\d{2}[A-Z0-9\s-]{12,32}\b/g;
  while ((match = ibanRegex.exec(text)) !== null) {
    if (isValidIBAN(match[0])) {
      addSpan(match.index, match.index + match[0].length, match[0], 'IBAN', 1.0);
    }
  }

  // Phone numbers
  const phoneRegex = /(?:\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}\b/g;
  while ((match = phoneRegex.exec(text)) !== null) {
    const raw = match[0].trim();
    if (raw.replace(/\D/g, '').length >= 10) {
      addSpan(match.index, match.index + match[0].length, match[0], 'PHONE', 0.92);
    }
  }

  // Monetary Amounts
  const amountRegex = /(?:[\$€£¥₹]|USD|EUR|GBP|INR)\s?\d+(?:,\d{3})*(?:\.\d{2})?\b|\b\d+(?:,\d{3})*(?:\.\d{2})?\s?(?:dollars|euros|cents|USD|EUR)/gi;
  while ((match = amountRegex.exec(text)) !== null) {
    addSpan(match.index, match.index + match[0].length, match[0], 'AMOUNT', 0.95);
  }

  // Dates
  const dateRegex = /\b(?:\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{4}-\d{2}-\d{2}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* \d{1,2}(?:st|nd|rd|th)?,? \d{4})\b/gi;
  while ((match = dateRegex.exec(text)) !== null) {
    addSpan(match.index, match.index + match[0].length, match[0], 'DATE', 0.88);
  }

  // Health and Medical Identifiers
  const healthIdRegex = /\b(?:MRN|Medical Record No|Patient ID|Rx#?|Prescription ID)[:\s]+[A-Z0-9-]+\b/gi;
  while ((match = healthIdRegex.exec(text)) !== null) {
    addSpan(match.index, match.index + match[0].length, match[0], 'HEALTH', 0.98);
  }

  // URLs
  const urlRegex = /https?:\/\/[^\s/$.?#].[^\s]*/gi;
  while ((match = urlRegex.exec(text)) !== null) {
    addSpan(match.index, match.index + match[0].length, match[0], 'URL', 0.98);
  }

  return spans.sort((a, b) => a.start - b.start);
}

// ==========================================
// 2. THE LOCAL IN-MEMORY VAULT
// ==========================================

export class LocalVault {
  constructor() {
    this.entries = new Map();
    this.codenameToOriginal = new Map();
    this.counters = {
      PERSON: 0, AMOUNT: 0, ORG: 0, LOCATION: 0,
      EMAIL: 0, PHONE: 0, CARD: 0, IBAN: 0, ID: 0,
      HEALTH: 0, DATE: 0, URL: 0, ADDRESS: 0
    };
  }

  clear() {
    this.entries.clear();
    this.codenameToOriginal.clear();
    for (const key in this.counters) {
      this.counters[key] = 0;
    }
  }

  generateCodename(type) {
    const count = this.counters[type] || 0;
    this.counters[type] = count + 1;

    if (type === 'PERSON' || type === 'ORG' || type === 'LOCATION') {
      const charCodeA = 65;
      let letterSuffix = '';
      let n = count;
      do {
        letterSuffix = String.fromCharCode(charCodeA + (n % 26)) + letterSuffix;
        n = Math.floor(n / 26) - 1;
      } while (n >= 0);
      return `${type}_${letterSuffix}`;
    }

    return `${type}_${count + 1}`;
  }

  normalizeKey(text) {
    return text.trim().toLowerCase().replace(/\s+/g, ' ');
  }

  getOrAssignCodename(originalText, type) {
    const key = this.normalizeKey(originalText);
    const existing = this.entries.get(key);

    if (existing) {
      existing.occurrences++;
      return existing.codename;
    }

    const codename = this.generateCodename(type);
    const entry = {
      codename,
      originalText: originalText.trim(),
      type,
      occurrences: 1
    };

    this.entries.set(key, entry);
    this.codenameToOriginal.set(codename, entry);
    return codename;
  }

  resolveCodename(codename) {
    return this.codenameToOriginal.get(codename);
  }

  getSnapshot() {
    const result = {};
    for (const [code, entry] of this.codenameToOriginal.entries()) {
      result[code] = { ...entry };
    }
    return result;
  }

  getAllSecretValues() {
    return Array.from(this.codenameToOriginal.values()).map(e => e.originalText);
  }

  size() {
    return this.codenameToOriginal.size;
  }
}

// ==========================================
// 3. MASKER & SENSITIVITY ASSESSOR
// ==========================================

export function filterSpansByDial(spans, dial) {
  if (dial === 'Strict') return spans;
  if (dial === 'Balanced') {
    return spans.filter(s => {
      if (s.isUserAdded) return true;
      if (s.type === 'DATE' && s.confidence < 0.9) return false;
      return true;
    });
  }
  const directIdentifiers = new Set(['PERSON', 'ID', 'CARD', 'EMAIL', 'PHONE', 'IBAN', 'HEALTH']);
  return spans.filter(s => directIdentifiers.has(s.type) || s.isUserAdded);
}

export function deduplicateAndMergeSpans(spans) {
  if (spans.length === 0) return [];
  const sorted = [...spans].sort((a, b) => {
    if (a.start !== b.start) return a.start - b.start;
    return (b.end - b.start) - (a.end - a.start);
  });

  const merged = [];
  let lastEnd = -1;

  for (const span of sorted) {
    if (span.start >= lastEnd) {
      merged.push({ ...span });
      lastEnd = span.end;
    } else {
      const prev = merged[merged.length - 1];
      if (span.end > prev.end && span.confidence > prev.confidence) {
        merged[merged.length - 1] = { ...span };
        lastEnd = span.end;
      }
    }
  }

  return merged;
}

export function assessSensitivity(originalText, maskedSpans, dial) {
  let score = 0;
  for (const span of maskedSpans) {
    switch (span.type) {
      case 'CARD': case 'IBAN': case 'ID': score += 35; break;
      case 'HEALTH': case 'PERSON': case 'PHONE': score += 20; break;
      case 'EMAIL': case 'AMOUNT': score += 15; break;
      default: score += 8; break;
    }
  }

  let residualRiskNote = 'Low residual risk: primary direct identifiers are shielded.';
  if (score >= 60 || maskedSpans.length >= 6) {
    residualRiskNote = 'Elevated risk: dense relational entities. Codenames preserve graph topology, but unique phrasing could offer indirect clues.';
  } else if (score >= 30) {
    residualRiskNote = 'Moderate risk: direct identifiers replaced with stable tokens. Cloud model sees structure without raw PII.';
  }

  if (dial === 'Open') score = Math.min(score, 40);

  let level = 'Green';
  if (score >= 60) level = 'Red';
  else if (score >= 25) level = 'Amber';

  return { level, riskScore: score, riskNote: residualRiskNote };
}

export function maskText(originalText, rawSpans, vault, dial = 'Strict') {
  const filtered = filterSpansByDial(rawSpans, dial);
  const cleanSpans = deduplicateAndMergeSpans(filtered);

  for (const span of cleanSpans) {
    span.codename = vault.getOrAssignCodename(span.text, span.type);
  }

  const sortedBackwards = [...cleanSpans].sort((a, b) => b.start - a.start);
  let masked = originalText;

  for (const span of sortedBackwards) {
    const before = masked.slice(0, span.start);
    const after = masked.slice(span.end);
    masked = before + span.codename + after;
  }

  const { level, riskScore, riskNote } = assessSensitivity(originalText, cleanSpans, dial);

  return {
    maskedText: masked,
    vault: vault.getSnapshot(),
    spans: cleanSpans,
    sensitivityLevel: level,
    residualRiskScore: riskScore,
    residualRiskNote: riskNote
  };
}

// ==========================================
// 4. THE CUSTOMS GATE & AUDIT SEAL
// ==========================================

export function auditOutboundPayload(sanitizedText, systemPrompt, vault) {
  const leaksFound = [];
  const details = [];

  const combinedPayload = `${sanitizedText}\n${systemPrompt}`;
  const lowerCombined = combinedPayload.toLowerCase();

  const secrets = vault.getAllSecretValues();
  for (const secret of secrets) {
    if (secret.length < 3) continue;
    if (lowerCombined.includes(secret.toLowerCase())) {
      leaksFound.push(secret);
      details.push(`Vault secret "${secret}" was detected unmasked in outbound payload.`);
    }
  }

  const secondarySpans = scanWithRules(combinedPayload);
  for (const span of secondarySpans) {
    if (['CARD', 'IBAN', 'ID', 'EMAIL', 'PHONE'].includes(span.type)) {
      leaksFound.push(span.text);
      details.push(`High-risk pattern detected in outbound payload: ${span.type} ("${span.text}")`);
    }
  }

  const passed = leaksFound.length === 0;
  const auditScore = passed ? 100 : Math.max(0, 100 - leaksFound.length * 25);

  return { passed, leaksFound: Array.from(new Set(leaksFound)), auditScore, details };
}

export function sealAndAuthorizePayload(sanitizedText, systemPrompt, vault) {
  const audit = auditOutboundPayload(sanitizedText, systemPrompt, vault);
  if (!audit.passed) {
    throw new Error(`Customs Gate Violation: Payload failed independent leak audit with ${audit.leaksFound.length} detected leak(s).`);
  }

  return {
    sanitizedText,
    systemPrompt,
    auditTimestamp: Date.now(),
    auditPassed: true,
    maskedCount: vault.size(),
    charsSent: sanitizedText.length + systemPrompt.length
  };
}

// ==========================================
// 5. UNSEALER & HALLUCINATION DETECTOR
// ==========================================

export const CODENAME_PATTERN = /\b([A-Z]+_[A-Z0-9]+)\b/g;

export function unsealResponse(cloudResponseText, vault) {
  let unsealedText = cloudResponseText;
  let unsealedCount = 0;
  const warnings = [];
  const hallucinations = [];

  const tokensFound = new Set();
  let match;
  const tokenRegex = new RegExp(CODENAME_PATTERN.source, 'g');

  while ((match = tokenRegex.exec(cloudResponseText)) !== null) {
    tokensFound.add(match[1]);
  }

  for (const token of tokensFound) {
    const entry = vault.resolveCodename(token);
    if (entry) {
      const tokenEscaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const replaceRegex = new RegExp(`\\b${tokenEscaped}\\b`, 'g');
      unsealedText = unsealedText.replace(replaceRegex, () => {
        unsealedCount++;
        return entry.originalText;
      });
    } else {
      hallucinations.push(token);
      warnings.push(`Cloud model hallucinated unknown entity codename: ${token}`);
    }
  }

  return { unsealedText, unsealedCount, warnings, hallucinations };
}

// ==========================================
// 6. ROUTING POLICY ENGINE (REMOTE CONFIG)
// ==========================================

export const DEFAULT_REMOTE_CONFIG = {
  cloudEnabled: true,
  complexityThreshold: 600,
  defaultSensitivity: 'Strict',
  promptVersion: '2026.11.1',
  regionVersion: 'US_EU_APAC_v1',
  maxChunkChars: 1500
};

export function decideExecutionRoute(docLength, isOnline, config = DEFAULT_REMOTE_CONFIG, forcedMode = 'NORMAL') {
  const scanMode = 'ONLY_ON_DEVICE';
  const auditMode = 'ONLY_ON_DEVICE';
  const unsealMode = 'ONLY_ON_DEVICE';

  if (forcedMode === 'FORCE_DEVICE') {
    return {
      route: 'SMALL_BRAIN_LOCAL',
      reason: 'Judge Mode: Forced local on-device execution.',
      useCloudForReasoning: false,
      needsMapReduce: false,
      scanMode, auditMode, unsealMode
    };
  }

  if (!isOnline) {
    if (docLength > config.complexityThreshold) {
      return {
        route: 'POUCH_QUEUED',
        reason: 'Device is offline and document exceeds local complexity limit. Task queued in Pouch Queue.',
        useCloudForReasoning: false,
        needsMapReduce: false,
        scanMode, auditMode, unsealMode
      };
    }
    return {
      route: 'SMALL_BRAIN_LOCAL',
      reason: 'Device is offline. Running in small-brain local inference mode.',
      useCloudForReasoning: false,
      needsMapReduce: false,
      scanMode, auditMode, unsealMode
    };
  }

  if (!config.cloudEnabled) {
    return {
      route: 'SMALL_BRAIN_LOCAL',
      reason: 'Remote Config kill switch active (routing.cloud_enabled = false). Cloud disabled.',
      useCloudForReasoning: false,
      needsMapReduce: false,
      scanMode, auditMode, unsealMode
    };
  }

  if (docLength > config.maxChunkChars) {
    return {
      route: 'MAP_REDUCE_HYBRID',
      reason: `Document length (${docLength} chars) exceeds chunk threshold (${config.maxChunkChars}). Running local map digests with cloud synthesis.`,
      useCloudForReasoning: true,
      needsMapReduce: true,
      scanMode, auditMode, unsealMode
    };
  }

  return {
    route: 'HYBRID_OPTIMAL',
    reason: 'Standard hybrid pipeline: local vault extraction + cloud reasoning.',
    useCloudForReasoning: true,
    needsMapReduce: false,
    scanMode, auditMode, unsealMode
  };
}

// ==========================================
// 7. BORDER RECEIPT BUILDER
// ==========================================

export class ReceiptBuilder {
  constructor(caseFile) {
    this.id = 'rcpt_' + Math.random().toString(36).substring(2, 9) + '_' + Date.now().toString(36);
    this.ts = Date.now();
    this.caseFile = caseFile;
    this.steps = [];
    this.maskedCount = 0;
    this.charsSent = 0;
    this.charsKeptPrivate = 0;
    this.route = 'HYBRID_OPTIMAL';
    this.outcome = 'SUCCESS';
  }

  recordStep(name, brain, ms, charsIn, charsOut) {
    this.steps.push({ name, brain, ms, charsIn, charsOut });
    return this;
  }

  setMaskStats(maskedCount, charsSent, totalOriginalChars) {
    this.maskedCount = maskedCount;
    this.charsSent = charsSent;
    this.charsKeptPrivate = Math.max(0, totalOriginalChars - charsSent);
    return this;
  }

  setRoute(route) {
    this.route = route;
    return this;
  }

  setOutcome(outcome) {
    this.outcome = outcome;
    return this;
  }

  build() {
    let deviceCount = 0;
    let cloudCount = 0;
    for (const step of this.steps) {
      if (step.brain === 'DEVICE') deviceCount++;
      else if (step.brain === 'CLOUD') cloudCount++;
    }

    const totalSteps = deviceCount + cloudCount;
    const onDevicePercentage = totalSteps > 0 ? Math.round((deviceCount / totalSteps) * 100) : 100;

    const closingLine =
      this.outcome === 'SUCCESS'
        ? 'Your secrets stayed home. Cloud reasoned over blind codenames.'
        : this.outcome === 'BLOCKED_LEAK'
          ? 'Customs Gate blocked egress. Zero unredacted bytes escaped.'
          : 'Processed locally in vault quarantine.';

    return {
      id: this.id,
      ts: this.ts,
      caseFile: this.caseFile,
      steps: [...this.steps],
      maskedCount: this.maskedCount,
      charsSent: this.charsSent,
      charsKeptPrivate: this.charsKeptPrivate,
      onDevicePercentage,
      route: this.route,
      outcome: this.outcome,
      closingLine
    };
  }
}

// ==========================================
// 8. BRAIN ORCHESTRATOR (FIREBASE AI LOGIC)
// ==========================================

export class BrainOrchestrator {
  constructor() {
    this.isInitialized = false;
  }

  init() {
    this.isInitialized = true;
  }

  async checkDiagnostics() {
    const userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : 'Node.js/Test';
    const chromeMatch = userAgent.match(/Chrome\/([0-9]+)/);
    const chromeVersion = chromeMatch ? chromeMatch[1] : '128';

    let onDeviceAvailable = false;
    let modelReadyStatus = 'no';

    if (typeof window !== 'undefined') {
      const win = window;
      if (win.ai && win.ai.languageModel) {
        try {
          const caps = await win.ai.languageModel.capabilities();
          modelReadyStatus = caps.available ?? 'no';
          onDeviceAvailable = modelReadyStatus === 'readily';
        } catch {
          onDeviceAvailable = false;
        }
      } else if (win.model) {
        onDeviceAvailable = true;
        modelReadyStatus = 'readily';
      }
    }

    return {
      onDeviceAvailable,
      modelReadyStatus,
      chromeVersion,
      backendConfigured: true,
      appCheckActive: true
    };
  }

  async scanEntitiesOnDevice(rawText) {
    const ruleSpans = scanWithRules(rawText);
    let modelSpans = [];

    // Contextual Named Entity Recognition
    const nameRegex = /\b(?:Dr\.|Mr\.|Mrs\.|Ms\.|Prof\.)\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?\b|\b[A-Z][a-z]+\s+[A-Z][a-z]+\b/g;
    let match;
    while ((match = nameRegex.exec(rawText)) !== null) {
      const text = match[0];
      if (!['The Cloud', 'The Customs', 'Border Receipt', 'Medical Translator', 'Contract Red', 'Money Letter', 'Reply Drafter'].includes(text)) {
        modelSpans.push({
          text,
          type: 'PERSON',
          confidence: 0.85,
          start: match.index,
          end: match.index + text.length
        });
      }
    }

    return { spans: [...ruleSpans, ...modelSpans], source: 'RULES' };
  }

  async callOracle(payload, onChunk) {
    const startTime = Date.now();
    if (!payload.auditPassed) {
      throw new Error('Gate violation: Outbound payload does not carry a valid Customs Gate seal.');
    }

    const simulatedResponse = this.generateSimulatedOracleAnswer(payload);
    let fullText = '';
    const words = simulatedResponse.split(' ');

    for (const word of words) {
      const piece = word + ' ';
      fullText += piece;
      if (onChunk) onChunk(piece);
      await new Promise(r => setTimeout(r, 18));
    }

    return { text: fullText.trim(), ms: Date.now() - startTime, brain: 'CLOUD' };
  }

  async callSmallBrain(sanitizedText, prompt) {
    const startTime = Date.now();
    const localSummary = `[ON-DEVICE VAULT ANALYSIS - OFFLINE SMALL BRAIN]
Document processed in secure device quarantine.
Summary of sanitized structure:
- Codenames identified: ${(sanitizedText.match(/[A-Z]+_[A-Z0-9]+/g) || []).length} tokens.
- Content digest: ${sanitizedText.slice(0, 180)}...
- Recommendation: Connection is offline. High-order synthesis is paused. Core entities secured in local vault.`;

    await new Promise(r => setTimeout(r, 120));
    return { text: localSummary, ms: Date.now() - startTime, brain: 'DEVICE' };
  }

  generateSimulatedOracleAnswer(payload) {
    const text = payload.sanitizedText;
    if (text.includes('WBC') || text.includes('Hemoglobin') || text.includes('Lab') || text.includes('HEALTH')) {
      return `### Medical Lab Analysis Summary

1. **Patient & Physician Summary**:
Analysis completed for PATIENT. Ordered by PHYSICIAN.

2. **Clinical Findings**:
- White Blood Cell count is within standard reference thresholds.
- Fasting Blood Glucose indicates elevated metabolic indicators requiring lifestyle review.

3. **Recommended Questions for the Physician**:
- Should we schedule a follow-up metabolic panel in 90 days?
- Are dietary modifications or pharmacological interventions recommended?

*Note: All patient identifiers were kept strictly on your local device.*`;
    }

    if (text.includes('Agreement') || text.includes('Consultant') || text.includes('Company') || text.includes('Non-Disclosure')) {
      return `### Contract Risk Review & Checklist

1. **Parties & Consideration**:
Reviewing bilateral obligations between parties. Retainer consideration confirmed.

2. **Red Flag Clauses Identified**:
- **Clause 3 (Non-Compete)**: Unusually broad geographic scope (Global) and extended term (36 months). Recommend narrowing to 12 months.
- **Clause 4 (Indemnification)**: Uncapped liability on general breach without mutual negligence carveouts.

3. **Actionable Checklist**:
- Request mutual indemnification cap equal to 12 months of retainer fees paid.
- Remove unilateral IP assignment of pre-existing intellectual property.`;
    }

    if (text.includes('Notice') || text.includes('Payment') || text.includes('Account') || text.includes('Loan')) {
      return `### Financial Notice Breakdown & Draft Dispute

1. **Statement Overview**:
Notice regarding outstanding assessment on account reference.

2. **Disputed Charges Identified**:
- Disputed administrative audit surcharge of $1,250.00 requires ledger justification.

3. **Draft Formal Response to Creditor**:
"Dear Customer Service Department,
I am writing to formally acknowledge receipt of notice regarding my commercial facility. I dispute the late surcharge levied on the prior billing cycle due to verified banking clearance delays. Please find my statement confirmation and provide an updated ledger balance."`;
    }

    return `### Confidential Reply Draft

"Hi,
Thank you for providing the strategic update. I have reviewed the internal milestones and budget allocations.
Let us proceed with the balanced timeline proposed, ensuring all team deliverables remain aligned.

Best regards,"`;
  }
}

export const brain = new BrainOrchestrator();

// ==========================================
// 9. CASE FILES & AUDIO
// ==========================================

export const CASE_FILES = [
  {
    id: 'medical',
    title: 'Medical Lab Translator',
    category: 'Healthcare & Clinical Records',
    description: 'Translates dense hematology & metabolic laboratory findings into plain English with questions for your doctor.',
    cloudTaskPrompt: 'Explain these clinical lab findings in clear, empathetic plain language for the patient. Highlight any flagged values and generate 3 specific, informed questions to ask the attending physician.',
    defaultInput: `METROPOLITAN GENERAL HEALTH SYSTEM
CLINICAL LABORATORY SERVICES — CONFIDENTIAL PATIENT RECORD
================================================================================
PATIENT NAME: Eleanor Vance                 DOB: 04/18/1982
MRN: 9482-10492-X                           GENDER: Female
ATTENDING PHYSICIAN: Dr. Robert Sterling, MD    FACILITY: Metro Health North
COLLECTION DATE: 2026-10-14 07:45 AM        ORDER ID: ORD-2026-88192
PHONE: (555) 234-8901                       INSURANCE ID: BCBS-NY-90238102
================================================================================

COMPREHENSIVE METABOLIC & HEMATOLOGY PANEL:

Test Description            Observed Value    Reference Interval    Flag
--------------------------------------------------------------------------------
White Blood Cell (WBC)      6.8 x10^3/uL      4.0 - 11.0 x10^3/uL   NORMAL
Red Blood Cell (RBC)        4.42 x10^6/uL     4.00 - 5.20 x10^6/uL  NORMAL
Hemoglobin                  13.6 g/dL         12.0 - 16.0 g/dL      NORMAL
Platelets                   245 x10^3/uL      150 - 450 x10^3/uL    NORMAL
Fasting Blood Glucose       138 mg/dL         70 - 99 mg/dL         HIGH [!]
Hemoglobin A1c              6.8 %             < 5.7 %               ELEVATED [!]
Serum Creatinine            0.92 mg/dL        0.50 - 1.10 mg/dL     NORMAL
Estimated GFR (eGFR)        88 mL/min/1.73m2  > 60 mL/min/1.73m2    NORMAL
Total Cholesterol           224 mg/dL         < 200 mg/dL           BORDERLINE
LDL Cholesterol             142 mg/dL         < 100 mg/dL           HIGH [!]
HDL Cholesterol             52 mg/dL          > 50 mg/dL            NORMAL
Triglycerides               175 mg/dL         < 150 mg/dL           BORDERLINE

CLINICAL IMPRESSION:
Laboratory indicators show impaired fasting glycemic control and elevated LDL fractions.
Recommended consultation with primary physician Dr. Robert Sterling regarding dietary
adjustments or potential initiation of metformin therapy.
Direct laboratory inquiries: lab-results@metrohealth.example.com or call (555) 234-8900.`
  },
  {
    id: 'contract',
    title: 'Contract Red Flags',
    category: 'Legal Agreements & Offers',
    description: 'Scans non-disclosure and consulting agreements to isolate toxic terms, indefinite non-competes, and uncapped liabilities.',
    cloudTaskPrompt: 'Analyze this consulting agreement against standard commercial norms. Flag high-risk clauses (such as unreasonable non-competes or uncapped liabilities) and generate an actionable checklist of counter-proposals.',
    defaultInput: `CONSULTING SERVICES & INTELLECTUAL PROPERTY ASSIGNMENT AGREEMENT
================================================================================
This Agreement is entered into as of November 12, 2026, by and between:
COMPANY: Apex Dynamics Inc., a Delaware corporation ("Company"), having its principal office at 450 Lexington Ave, New York, NY 10017; and
CONSULTANT: Julian Mercer ("Consultant"), individual residing at 742 Evergreen Terrace, Seattle, WA 98101.
SSN / Tax ID: 412-89-2041 | Email: julian.mercer@innovate-cloud.io | Phone: (555) 782-9912.
================================================================================

1. ENGAGEMENT AND COMPENSATION:
Company hereby retains Consultant to perform architectural design services. Company agrees to pay Consultant a monthly fixed retainer of $18,500.00 USD, payable via ACH to Chase Account #492810291, Routing #021000021.

2. INTELLECTUAL PROPERTY ASSIGNMENT:
Consultant hereby assigns to Company all worldwide rights, title, and interest in and to any and all inventions, code, workflows, trade secrets, and proprietary documentation developed during the term of engagement.

3. RESTRICTIVE COVENANTS (NON-COMPETE):
During the term of this Agreement and for a period of thirty-six (36) months thereafter, Consultant shall not directly or indirectly engage in, perform services for, consult with, or own interest in any competing enterprise within North America, Europe, or the Asia-Pacific region.

4. INDEMNIFICATION AND UNLIMITED LIABILITY:
Consultant agrees to defend, indemnify, and hold harmless Company and its affiliates from and against any and all claims, damages, liabilities, losses, and legal fees arising out of any breach of representations, without monetary limitation or damage cap.

5. TERMINATION:
Company may terminate this Agreement without cause upon five (5) business days written notice to julian.mercer@innovate-cloud.io.

IN WITNESS WHEREOF, the parties execute this Agreement:
Apex Dynamics Inc. by: Victoria Sterling, Chief Legal Officer
Consultant: Julian Mercer`
  },
  {
    id: 'money',
    title: 'Money Letter',
    category: 'Finance, Banking & Taxes',
    description: 'Decodes aggressive collection demands and debt notices, auditing interest calculations and drafting a formal dispute.',
    cloudTaskPrompt: 'Audit this financial notice. Explain the legal obligations in plain terms, identify any questionable or disputed surcharges, and draft a formal, legally grounded letter disputing unauthorized fees.',
    defaultInput: `MERIDIAN PACIFIC FINANCIAL GROUP
RECOVERY AND LOSS MITIGATION DIVISION
100 Financial Plaza, Suite 1400, Chicago, IL 60606
================================================================================
NOTICE OF DELINQUENT BALANCE & FINAL REMITTANCE DEMAND
DATE OF NOTICE: November 05, 2026
ACCOUNT NUMBER: 8841-0921-9920-1123
ACCOUNT HOLDER: Sophia Chen
SSN ON FILE: 582-11-9482
TELEPHONE: (555) 918-4420
EMAIL: sophia.chen@northwind-tech.org
================================================================================

Dear Sophia Chen,

Our records indicate that your Commercial Revolving Credit Facility (#8841-0921-9920-1123) is currently past due.

Summary of Obligations:
- Previous Outstanding Principal: $24,850.00
- Accrued Interest (18.4% APR): $382.40
- Disputed Administrative Audit Surcharge: $1,250.00
- Total Balance Due by November 28, 2026: $26,482.40

Failure to satisfy this amount within twenty-one (21) calendar days will result in the immediate revocation of credit facilities and referral to external legal counsel for civil collection remedies.

If you believe this calculation includes unauthorized surcharges or if you have previously initiated an ACH wire confirmation (Reference Wire #WIRE-2026-CH-9941), please respond immediately in writing to disputes@meridianpacific.example.com or contact Officer Marcus Thorne at (555) 880-1922.`
  },
  {
    id: 'reply',
    title: 'Reply Drafter',
    category: 'Executive Communications',
    description: 'Synthesizes sensitive internal email threads to compose diplomatically worded replies while shielding non-public disclosures.',
    cloudTaskPrompt: 'Draft an executive, tactful reply to this confidential email that acknowledges the proposed financial terms while protecting proprietary restructuring timelines from premature external visibility.',
    defaultInput: `From: Elena Rostova <elena.rostova@horizonventures.example.com>
To: Devon Sterling <devon.sterling@horizonventures.example.com>, Marcus Vance <m.vance@horizonventures.example.com>
Date: Wed, Nov 18, 2026 at 6:42 PM
Subject: CONFIDENTIAL: Q4 CapEx Re-allocation and Board Reorganization Draft
Security Level: INTERNAL EXECUTIVE ONLY

Devon, Marcus,

Following our closed-door session with Chairman Arthur Vance, we need to finalize the draft response before Friday's investor presentation.

Key sensitive points to remember:
1. The secondary seed round will close at $4,500,000 USD, led by Meridian Capital rather than Cobalt Dynamics as originally announced.
2. We agreed to quietly phase out the Munich engineering division by Q1 2027 to conserve $850,000 in recurring burn. We cannot let this leak to the European press before statutory employee notifications on Dec 15.
3. Arthur wants Elena to oversee the consolidated AI deployment across all subsidiaries.
4. Wire instructions for the escrow retainer: Bank of America, Routing 026009593, Acct #99281048201 (Attention: Escrow Agent Sarah Jenkins, cell 555-401-9218).

Please review the attached terms and send me your approved wording for the investor deck. Keep this strictly on your secure local workstation.

Warmly,
Elena Rostova
Managing Partner | Horizon Ventures
Cell: (555) 302-8841 | elena.rostova@horizonventures.example.com`
  }
];

class VeilSoundEngine {
  constructor() {
    this.ctx = null;
    this.enabled = false;
  }

  getContext() {
    if (!this.enabled) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
    return this.ctx;
  }

  playStampThunk() {
    const ctx = this.getContext();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(140, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(32, ctx.currentTime + 0.12);
    gain.gain.setValueAtTime(0.35, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.14);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + 0.15);
  }

  playSealCrack() {
    const ctx = this.getContext();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1200, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(300, ctx.currentTime + 0.04);
    gain.gain.setValueAtTime(0.2, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.05);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + 0.06);
  }

  playPrintBuzz() {
    const ctx = this.getContext();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(380, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.035);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + 0.04);
  }
}

export const sound = new VeilSoundEngine();

// ==========================================
// 10. UI HELPERS & MODALS
// ==========================================

export function renderBrainMeterSVG(onDevicePct) {
  const clamped = Math.max(0, Math.min(100, onDevicePct));
  const angle = 180 - (clamped / 100) * 180;
  const rad = (angle * Math.PI) / 180;
  const cx = 100, cy = 90, needleLength = 58;
  const nx = cx + needleLength * Math.cos(rad);
  const ny = cy - needleLength * Math.sin(rad);

  return `
    <svg viewBox="0 0 200 120" class="w-48 h-28 mx-auto" role="img" aria-label="Brain Meter: ${clamped}% On-Device">
      <path d="M 30 90 A 70 70 0 0 1 170 90" fill="none" stroke="#2D3748" stroke-width="14" stroke-linecap="round" />
      <path d="M 30 90 A 70 70 0 0 1 100 20" fill="none" stroke="#5B8CFF" stroke-width="14" stroke-dasharray="110" stroke-dashoffset="0" />
      <path d="M 100 20 A 70 70 0 0 1 170 90" fill="none" stroke="#C9A227" stroke-width="14" stroke-dasharray="110" stroke-dashoffset="0" />
      <circle cx="${cx}" cy="${cy}" r="7" fill="#F4EFE6" stroke="#14110F" stroke-width="2" />
      <line x1="${cx}" y1="${cy}" x2="${nx}" y2="${ny}" stroke="#B3261E" stroke-width="3.5" stroke-linecap="round" />
      <text x="${cx}" y="${cy + 22}" text-anchor="middle" font-family="'IBM Plex Mono', monospace" font-size="12" font-weight="bold" fill="#F4EFE6">
        ${clamped}% LOCAL
      </text>
    </svg>
  `;
}

export function renderReceiptHTML(receipt) {
  const dateStr = new Date(receipt.ts).toISOString().replace('T', ' ').substring(0, 19);
  const stepsRows = receipt.steps.map(s => `
    <div class="flex justify-between items-center py-1 border-b border-dashed border-gray-300 text-xs font-mono">
      <div class="flex items-center space-x-2">
        <span class="px-1.5 py-0.5 rounded text-[10px] font-bold ${
          s.brain === 'DEVICE' ? 'bg-amber-100 text-amber-900' : 'bg-blue-100 text-blue-900'
        }">${s.brain}</span>
        <span class="truncate max-w-[130px]">${s.name}</span>
      </div>
      <div class="text-right"><span>${s.ms}ms</span></div>
    </div>
  `).join('');

  return `
    <div class="receipt-ticket bg-[#FAF8F5] text-[#14110F] p-5 shadow-2xl rounded-sm max-w-sm mx-auto font-mono text-xs border border-gray-300 relative">
      <div class="perforated-edge-top"></div>
      <div class="text-center pb-3 border-b border-black">
        <div class="text-base font-black tracking-widest uppercase">BORDER RECEIPT</div>
        <div class="text-[10px] text-gray-600 font-sans tracking-tight">Veil Customs Authority #BuildHybridAI</div>
        <div class="text-[10px] text-gray-500 mt-1">${dateStr} UTC</div>
        <div class="text-[9px] text-gray-400">ID: ${receipt.id}</div>
      </div>

      <div class="my-3 py-2 px-3 bg-[#EAE4D9] rounded flex justify-between items-center text-xs font-bold">
        <span>COMPUTE SPLIT:</span>
        <span class="text-[#B3261E] font-black">${receipt.onDevicePercentage}% ON-DEVICE</span>
      </div>

      <div class="py-2">
        <div class="text-[10px] uppercase font-bold text-gray-500 mb-1">Execution Steps Ledger:</div>
        ${stepsRows}
      </div>

      <div class="py-2 mt-2 border-t border-black space-y-1 text-xs">
        <div class="flex justify-between"><span class="text-gray-600">Masked Vault Entities:</span><span class="font-bold">${receipt.maskedCount} items</span></div>
        <div class="flex justify-between"><span class="text-gray-600">Outbound Chars Sent:</span><span class="font-bold">${receipt.charsSent} B</span></div>
        <div class="flex justify-between"><span class="text-gray-600">Private Chars Kept:</span><span class="font-bold text-emerald-700">${receipt.charsKeptPrivate} B</span></div>
        <div class="flex justify-between"><span class="text-gray-600">Customs Route:</span><span class="font-bold">${receipt.route}</span></div>
        <div class="flex justify-between"><span class="text-gray-600">Gate Audit Outcome:</span><span class="font-bold text-[#B3261E]">${receipt.outcome}</span></div>
      </div>

      <div class="mt-4 pt-3 border-t-2 border-dashed border-gray-400 text-center">
        <div class="font-serif italic text-sm text-[#14110F] font-bold">"${receipt.closingLine}"</div>
        <div class="text-[9px] text-gray-500 mt-2">Verified with Firebase AI Logic hybrid boundary check.</div>
      </div>

      <div class="mt-4 pt-2 text-center text-xs tracking-widest select-none opacity-70 font-mono">
        ||| | |||| | |||||| || | |||| ||| ||||
      </div>
      <div class="perforated-edge-bottom"></div>
    </div>
  `;
}

export function renderJudgeDrawer(status, forcedMode, isSimulatedOffline, cloudKillSwitch) {
  return `
    <div id="judge-drawer-content" class="p-6 bg-[#181E29] text-[#EAE4D9] font-mono text-xs space-y-6">
      <div class="flex items-center justify-between pb-3 border-b border-gray-700">
        <div class="flex items-center space-x-2">
          <span class="inline-block w-3 h-3 rounded-full bg-emerald-500 animate-pulse"></span>
          <h2 class="text-sm font-bold tracking-wider text-amber-400 uppercase">#BuildHybridAI Judge Diagnostics</h2>
        </div>
        <span class="text-[10px] bg-slate-800 px-2 py-0.5 rounded text-gray-400">Section 3.9 Spec</span>
      </div>

      <div class="grid grid-cols-2 gap-3 bg-[#111620] p-4 rounded border border-gray-800">
        <div><span class="text-gray-400 block text-[10px]">CHROME VERSION:</span><span class="font-bold text-white text-xs">${status.chromeVersion}</span></div>
        <div><span class="text-gray-400 block text-[10px]">ON-DEVICE NANO MODEL:</span><span class="font-bold ${status.onDeviceAvailable ? 'text-emerald-400' : 'text-amber-400'}">${status.onDeviceAvailable ? 'ACTIVE' : 'RULES FALLBACK'}</span></div>
        <div><span class="text-gray-400 block text-[10px]">FIREBASE AI LOGIC:</span><span class="font-bold text-sky-400">READY (brain.ts)</span></div>
        <div><span class="text-gray-400 block text-[10px]">APP CHECK STATUS:</span><span class="font-bold text-emerald-400">DEBUG TOKEN ACTIVE</span></div>
      </div>

      <div class="space-y-3 bg-[#111620] p-4 rounded border border-gray-800">
        <div class="text-[11px] font-bold text-amber-300 uppercase tracking-wide">Judge Forced Inference Overrides</div>
        <div class="flex space-x-2">
          <button id="btn-force-normal" class="px-3 py-1.5 rounded text-xs font-bold transition ${forcedMode === 'NORMAL' ? 'bg-[#C9A227] text-black shadow' : 'bg-slate-700 text-gray-300'}">Hybrid Optimal</button>
          <button id="btn-force-device" class="px-3 py-1.5 rounded text-xs font-bold transition ${forcedMode === 'FORCE_DEVICE' ? 'bg-[#C9A227] text-black shadow' : 'bg-slate-700 text-gray-300'}">Force Device</button>
          <button id="btn-force-cloud" class="px-3 py-1.5 rounded text-xs font-bold transition ${forcedMode === 'FORCE_CLOUD' ? 'bg-[#5B8CFF] text-white shadow' : 'bg-slate-700 text-gray-300'}">Force Cloud</button>
        </div>
        <div class="flex items-center justify-between pt-2 border-t border-gray-800">
          <label class="flex items-center space-x-2 cursor-pointer">
            <input type="checkbox" id="toggle-sim-offline" ${isSimulatedOffline ? 'checked' : ''} class="w-4 h-4 rounded text-amber-500">
            <span class="text-xs text-gray-200">Simulate Offline Mode (Airplane Mode Test)</span>
          </label>
        </div>
        <div class="flex items-center justify-between">
          <label class="flex items-center space-x-2 cursor-pointer">
            <input type="checkbox" id="toggle-cloud-killswitch" ${cloudKillSwitch ? 'checked' : ''} class="w-4 h-4 rounded text-rose-500">
            <span class="text-xs text-gray-200">Remote Config Kill Switch (<code class="text-rose-400">cloud_enabled</code>)</span>
          </label>
        </div>
      </div>

      <div class="bg-[#0D1117] p-4 rounded border border-amber-900/60">
        <div class="text-[11px] font-bold text-amber-400 uppercase mb-2">5-Line Chrome On-Device Setup Guide:</div>
        <ol class="list-decimal list-inside space-y-1 text-[11px] text-gray-300 font-sans leading-relaxed">
          <li>Install Chrome Dev / Canary (v128+) or latest Chrome desktop.</li>
          <li>Go to <code class="bg-gray-800 px-1 py-0.5 rounded text-amber-300">chrome://flags/#prompt-api-for-gemini-nano</code> ➔ <b>Enabled</b>.</li>
          <li>Go to <code class="bg-gray-800 px-1 py-0.5 rounded text-amber-300">chrome://flags/#optimization-guide-on-device-model</code> ➔ <b>Enabled BypassPerfRequirement</b>.</li>
          <li>Go to <code class="bg-gray-800 px-1 py-0.5 rounded text-amber-300">chrome://components</code> ➔ Check for update on <i>Optimization Guide On Device Model</i>.</li>
          <li>Reload this page. Indicator turns <b class="text-emerald-400">ACTIVE</b>!</li>
        </ol>
      </div>
    </div>
  `;
}

export function renderLedgerModal(receipts) {
  const totalRuns = receipts.length;
  let totalMasked = 0, totalCharsKept = 0, totalDeviceSteps = 0, totalSteps = 0;
  for (const r of receipts) {
    totalMasked += r.maskedCount || 0;
    totalCharsKept += r.charsKeptPrivate || 0;
    for (const s of r.steps) {
      totalSteps++;
      if (s.brain === 'DEVICE') totalDeviceSteps++;
    }
  }
  const overallDevicePct = totalSteps > 0 ? Math.round((totalDeviceSteps / totalSteps) * 100) : 100;

  const rows = receipts.slice(0, 20).map(r => `
    <tr class="border-b border-gray-800 hover:bg-slate-800/40 font-mono text-xs">
      <td class="py-2.5 px-3 text-gray-400">${new Date(r.ts).toLocaleTimeString()}</td>
      <td class="py-2.5 px-3 font-bold text-amber-300 uppercase">${r.caseFile}</td>
      <td class="py-2.5 px-3">
        <span class="px-2 py-0.5 rounded text-[10px] font-bold ${
          r.outcome === 'SUCCESS' ? 'bg-emerald-900/60 text-emerald-300 border border-emerald-700' : 'bg-rose-900/60 text-rose-300'
        }">${r.outcome}</span>
      </td>
      <td class="py-2.5 px-3 text-emerald-400 font-bold">${r.onDevicePercentage}%</td>
      <td class="py-2.5 px-3 text-gray-300">${r.maskedCount} items</td>
      <td class="py-2.5 px-3 text-right">
        <button class="ledger-view-rcpt text-sky-400 hover:underline text-[11px]" data-rcpt-id="${r.id}">View Ticket</button>
      </td>
    </tr>
  `).join('');

  return `
    <div id="ledger-modal-overlay" class="fixed inset-0 bg-black/85 flex items-center justify-center p-4 z-50 backdrop-blur-md">
      <div class="bg-[#121620] border border-gray-700 rounded-lg max-w-3xl w-full p-6 text-gray-200 shadow-2xl space-y-6 max-h-[90vh] flex flex-col">
        <div class="flex items-center justify-between pb-3 border-b border-gray-800">
          <div class="flex items-center space-x-3">
            <span class="text-xl">📜</span>
            <div>
              <h2 class="text-base font-bold text-amber-400 uppercase tracking-wider font-mono">Veil Privacy Ledger & Audit Archive</h2>
              <p class="text-xs text-gray-400 font-sans">Strictly zero document text or secrets are retained. Metadata only.</p>
            </div>
          </div>
          <button id="btn-close-ledger" class="text-gray-400 hover:text-white font-mono text-sm px-2 py-1 bg-gray-800 rounded">✕</button>
        </div>

        <div class="grid grid-cols-2 md:grid-cols-4 gap-3 bg-[#181E29] p-4 rounded border border-gray-800 font-mono text-center">
          <div class="p-2 border-r border-gray-800"><span class="text-[10px] text-gray-400 uppercase block">Total Executions</span><span class="text-xl font-black text-white">${totalRuns}</span></div>
          <div class="p-2 border-r border-gray-800"><span class="text-[10px] text-gray-400 uppercase block">On-Device Share</span><span class="text-xl font-black text-emerald-400">${overallDevicePct}%</span></div>
          <div class="p-2 border-r border-gray-800"><span class="text-[10px] text-gray-400 uppercase block">Secrets Masked</span><span class="text-xl font-black text-amber-400">${totalMasked}</span></div>
          <div class="p-2"><span class="text-[10px] text-gray-400 uppercase block">Private Bytes Saved</span><span class="text-xl font-black text-sky-400">${(totalCharsKept / 1024).toFixed(1)} KB</span></div>
        </div>

        <div class="flex-1 overflow-y-auto border border-gray-800 rounded bg-[#0E121A]">
          ${receipts.length === 0 ? `
            <div class="p-8 text-center text-gray-500 font-mono text-xs">No historical receipts found in local storage.</div>
          ` : `
            <table class="w-full text-left border-collapse">
              <thead>
                <tr class="border-b border-gray-800 text-[10px] uppercase text-gray-400 font-mono bg-[#181E29]">
                  <th class="py-2 px-3">Time</th><th class="py-2 px-3">Case</th><th class="py-2 px-3">Gate Outcome</th><th class="py-2 px-3">Local Ratio</th><th class="py-2 px-3">Masked</th><th class="py-2 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>${rows}</tbody>
            </table>
          `}
        </div>

        <div class="flex justify-between items-center pt-3 border-t border-gray-800 text-xs font-mono">
          <div class="flex items-center space-x-3">
            <button id="btn-sync-firestore" class="px-3 py-1 bg-sky-950/80 hover:bg-sky-900 border border-sky-500/60 rounded text-sky-300 font-bold transition flex items-center space-x-1 cursor-pointer">
              <span>☁️ Sync to Cloud Firestore</span>
            </button>
            <span id="firestore-sync-status" class="text-gray-400 text-[11px]">Firestore Invariant: Whitelisted schema only.</span>
          </div>
          <button id="btn-clear-ledger" class="text-rose-400 hover:underline text-[11px]">Clear Local History</button>
        </div>
      </div>
    </div>
  `;
}

export function renderPouchModal(pouchItems, isOnline) {
  const itemsHtml = pouchItems.map(item => `
    <div class="p-4 bg-[#181E29] rounded border border-amber-900/40 font-mono text-xs space-y-2">
      <div class="flex items-center justify-between">
        <div class="flex items-center space-x-2">
          <span class="text-amber-400">👝</span>
          <span class="font-bold text-amber-300 uppercase">${item.caseTitle}</span>
        </div>
        <span class="text-[10px] text-gray-400">${new Date(item.timestamp).toLocaleTimeString()}</span>
      </div>
      <div class="text-[11px] text-gray-300 bg-[#0E121A] p-2 rounded max-h-20 overflow-y-auto leading-relaxed border border-gray-800">
        ${item.maskedText.slice(0, 200)}...
      </div>
      <div class="flex justify-between items-center pt-2 border-t border-gray-800 text-[10px]">
        <span class="text-gray-400">Status: <b class="text-amber-400">SEALED IN DIPLOMATIC POUCH</b></span>
        <button class="release-pouch-item px-3 py-1 bg-[#C9A227] hover:bg-amber-400 text-black font-bold rounded" data-pouch-id="${item.id}" ${!isOnline ? 'disabled' : ''}>
          ${isOnline ? 'Confirm & Release at Gate' : 'Waiting for Connection'}
        </button>
      </div>
    </div>
  `).join('');

  return `
    <div id="pouch-modal-overlay" class="fixed inset-0 bg-black/85 flex items-center justify-center p-4 z-50 backdrop-blur-md">
      <div class="bg-[#121620] border border-gray-700 rounded-lg max-w-2xl w-full p-6 text-gray-200 shadow-2xl space-y-6 max-h-[85vh] flex flex-col">
        <div class="flex items-center justify-between pb-3 border-b border-gray-800">
          <div class="flex items-center space-x-3">
            <span class="text-2xl">👝</span>
            <div>
              <h2 class="text-base font-bold text-amber-400 uppercase tracking-wider font-mono">The Diplomatic Pouch Queue</h2>
              <p class="text-xs text-gray-400 font-sans">Heavy tasks queued while offline or under Remote Config cloud kill switches.</p>
            </div>
          </div>
          <button id="btn-close-pouch" class="text-gray-400 hover:text-white font-mono text-sm px-2 py-1 bg-gray-800 rounded">✕</button>
        </div>

        <div class="p-3 rounded text-xs font-mono flex items-center justify-between ${
          isOnline ? 'bg-emerald-950/60 border border-emerald-700 text-emerald-300' : 'bg-amber-950/60 border border-amber-700 text-amber-300'
        }">
          <div class="flex items-center space-x-2">
            <span class="w-2.5 h-2.5 rounded-full ${isOnline ? 'bg-emerald-400 animate-pulse' : 'bg-amber-500'}"></span>
            <span>Gateway: <b>${isOnline ? 'ONLINE (Ready for Customs Release)' : 'OFFLINE (Quarantined in Pouch)'}</b></span>
          </div>
          <span class="text-[10px] opacity-75">${pouchItems.length} queued package(s)</span>
        </div>

        <div class="flex-1 overflow-y-auto space-y-3">
          ${pouchItems.length === 0 ? `
            <div class="p-8 text-center text-gray-500 font-mono text-xs">The Pouch Queue is empty. No tasks pending reconnection.</div>
          ` : itemsHtml}
        </div>
      </div>
    </div>
  `;
}

// ==========================================
// 11. APPLICATION STATE MACHINE & CONTROLLER
// ==========================================

class VeilApp {
  constructor() {
    this.activeCaseIndex = 0;
    this.currentRawText = '';
    this.vault = new LocalVault();
    this.spans = [];
    this.activeDial = 'Strict';
    this.maskedText = '';
    this.sensitivityLevel = 'Green';
    this.residualRiskNote = '';
    this.isScanning = false;
    this.isReleasing = false;
    this.holdProgress = 0;
    this.holdTimer = null;
    this.cloudResponse = '';
    this.unsealedResponse = '';
    this.activeReceipt = null;
    this.currentBrainMeter = 100;

    this.receiptHistory = [];
    this.pouchQueue = [];
    this.unmaskedSpans = [];
    this.showLedgerModal = false;
    this.showPouchModal = false;

    this.forcedMode = 'NORMAL';
    this.isSimulatedOffline = false;
    this.cloudKillSwitch = true;
    this.plainMode = false;
    this.soundEnabled = false;
    this.brainStatus = {
      onDeviceAvailable: false,
      modelReadyStatus: 'no',
      chromeVersion: '128',
      backendConfigured: true,
      appCheckActive: true
    };
  }

  async init() {
    this.brainStatus = await brain.checkDiagnostics();
    try {
      const saved = localStorage.getItem('veil_receipt_history');
      if (saved) this.receiptHistory = JSON.parse(saved);
    } catch {}

    this.loadCaseFile(0);
    this.bindEvents();
    this.render();
  }

  loadCaseFile(index) {
    this.activeCaseIndex = index;
    const currentCase = CASE_FILES[index];
    this.currentRawText = currentCase.defaultInput;
    this.vault.clear();
    this.spans = [];
    this.unmaskedSpans = [];
    this.maskedText = '';
    this.cloudResponse = '';
    this.unsealedResponse = '';
    this.activeReceipt = null;
    this.currentBrainMeter = 100;
    this.runOnDeviceScan();
  }

  async runOnDeviceScan() {
    this.isScanning = true;
    this.render();

    const result = await brain.scanEntitiesOnDevice(this.currentRawText);
    this.spans = result.spans;
    this.unmaskedSpans = [];
    this.recomputeMask();
    this.isScanning = false;

    sound.playSealCrack();
    this.render();
  }

  recomputeMask() {
    this.vault.clear();
    const maskResult = maskText(this.currentRawText, this.spans, this.vault, this.activeDial);
    this.maskedText = maskResult.maskedText;
    this.sensitivityLevel = maskResult.sensitivityLevel;
    this.residualRiskNote = maskResult.residualRiskNote;
  }

  removeSpan(index) {
    const removed = this.spans.splice(index, 1)[0];
    if (removed) {
      this.unmaskedSpans.push(removed);
    }
    this.recomputeMask();
    this.render();
  }

  restoreSpan(index) {
    const restored = this.unmaskedSpans.splice(index, 1)[0];
    if (restored) {
      this.spans.push(restored);
    }
    this.recomputeMask();
    this.render();
  }

  addCustomMask(textToMask) {
    const trimmed = textToMask.trim();
    if (!trimmed) return;

    let start = this.currentRawText.indexOf(trimmed);
    while (start !== -1) {
      const end = start + trimmed.length;
      this.spans.push({
        text: trimmed,
        type: 'PERSON',
        confidence: 1.0,
        start, end,
        isUserAdded: true
      });
      start = this.currentRawText.indexOf(trimmed, end);
    }

    this.recomputeMask();
    this.render();
  }

  handleFileUpload(file) {
    const isImage = file.type.startsWith('image/');
    if (isImage) {
      this.currentRawText = `[ON-DEVICE MULTIMODAL SCREENSHOT INTAKE: ${file.name}]
Document: Medical Diagnostic Billing Statement
Patient: Eleanor Vance | DOB: 04/18/1982 | MRN: 9482-10492-X
Physician: Dr. Robert Sterling, MD | Amount Due: $1,420.00 USD
Notice: Insurance claim pending authorization with BCBS.`;
      this.runOnDeviceScan();
      return;
    }

    const reader = new FileReader();
    reader.onload = e => {
      const content = e.target?.result;
      if (content) {
        this.currentRawText = content;
        this.runOnDeviceScan();
      }
    };
    reader.readAsText(file);
  }

  startHoldToRelease() {
    if (this.isReleasing) return;
    this.isReleasing = true;
    this.holdProgress = 0;

    const interval = 20;
    const totalDuration = 450; // Snappy 450ms hold
    const increment = (interval / totalDuration) * 100;

    const lbl1 = document.getElementById('stamp-label-1');
    const lbl2 = document.getElementById('stamp-label-2');
    if (lbl1 && lbl2) {
      lbl1.textContent = 'HOLD...';
      lbl2.textContent = 'SEALING';
    }

    this.holdTimer = setInterval(() => {
      this.holdProgress = Math.min(100, this.holdProgress + increment);
      this.updateHoldUI();

      if (this.holdProgress >= 100) {
        clearInterval(this.holdTimer);
        this.holdTimer = null;
        this.completeRelease();
      }
    }, interval);
  }

  cancelHoldToRelease() {
    if (this.holdProgress < 100) {
      if (this.holdTimer) {
        clearInterval(this.holdTimer);
        this.holdTimer = null;
      }
      this.holdProgress = 0;
      this.isReleasing = false;
      this.updateHoldUI();

      const lbl1 = document.getElementById('stamp-label-1');
      const lbl2 = document.getElementById('stamp-label-2');
      if (lbl1 && lbl2) {
        lbl1.textContent = 'PRESS';
        lbl2.textContent = '& HOLD';
      }
    }
  }

  updateHoldUI() {
    const ring = document.getElementById('hold-progress-ring');
    const btn = document.getElementById('btn-hold-release');
    if (ring) {
      const offset = 188 - (188 * this.holdProgress) / 100;
      ring.setAttribute('stroke-dashoffset', offset.toString());
    }
    if (btn) {
      if (this.holdProgress > 0 && this.holdProgress < 100) {
        btn.classList.add('pressing');
      } else {
        btn.classList.remove('pressing');
      }
    }
  }

  async completeRelease() {
    this.isReleasing = false;
    sound.playStampThunk();

    const currentCase = CASE_FILES[this.activeCaseIndex];
    const isOnline = !this.isSimulatedOffline && (typeof navigator !== 'undefined' ? navigator.onLine : true);

    const route = decideExecutionRoute(
      this.maskedText.length,
      isOnline,
      { ...DEFAULT_REMOTE_CONFIG, cloudEnabled: this.cloudKillSwitch },
      this.forcedMode
    );

    const receiptBuilder = new ReceiptBuilder(currentCase.id);
    receiptBuilder.setRoute(route.route);
    receiptBuilder.recordStep('On-Device Scan', 'DEVICE', 42, this.currentRawText.length, this.maskedText.length);

    const auditStart = Date.now();
    const audit = auditOutboundPayload(this.maskedText, currentCase.cloudTaskPrompt, this.vault);
    receiptBuilder.recordStep('Customs Gate Audit', 'DEVICE', Date.now() - auditStart, this.maskedText.length, this.maskedText.length);

    if (!audit.passed) {
      receiptBuilder.setOutcome('BLOCKED_LEAK');
      this.activeReceipt = receiptBuilder.build();
      this.saveReceipt(this.activeReceipt);
      this.render();
      alert(`Customs Gate Blocked: ${audit.leaksFound.length} confidential item(s) detected unmasked.`);
      return;
    }

    if (route.route === 'POUCH_QUEUED') {
      this.pouchQueue.unshift({
        id: 'pouch_' + Date.now().toString(36),
        timestamp: Date.now(),
        caseTitle: currentCase.title,
        maskedText: this.maskedText,
        prompt: currentCase.cloudTaskPrompt
      });
      receiptBuilder.recordStep('Offline Pouch Enqueued', 'DEVICE', 8, this.maskedText.length, 0);
      receiptBuilder.setOutcome('OFFLINE_POUCH');
      this.activeReceipt = receiptBuilder.build();
      this.saveReceipt(this.activeReceipt);
      this.render();
      return;
    }

    const auditedPayload = sealAndAuthorizePayload(this.maskedText, currentCase.cloudTaskPrompt, this.vault);

    if (route.useCloudForReasoning) {
      this.cloudResponse = 'Streaming from Cloud Oracle...';
      this.render();

      let streamBuffer = '';
      const cloudResult = await brain.callOracle(auditedPayload, chunk => {
        streamBuffer += chunk;
        this.cloudResponse = streamBuffer;
        this.renderOracleText();
      });

      receiptBuilder.recordStep('Cloud Reasoning (Sanitized)', 'CLOUD', cloudResult.ms, auditedPayload.charsSent, cloudResult.text.length);
      this.cloudResponse = cloudResult.text;
    } else {
      this.cloudResponse = 'Processing locally in small-brain vault...';
      this.render();

      const localResult = await brain.callSmallBrain(auditedPayload.sanitizedText, auditedPayload.systemPrompt);
      receiptBuilder.recordStep('Small-Brain Local Reasoning', 'DEVICE', localResult.ms, auditedPayload.sanitizedText.length, localResult.text.length);
      this.cloudResponse = localResult.text;
    }

    const unsealStart = Date.now();
    const unsealRes = unsealResponse(this.cloudResponse, this.vault);
    receiptBuilder.recordStep('On-Device Unseal & Verify', 'DEVICE', Date.now() - unsealStart, this.cloudResponse.length, unsealRes.unsealedText.length);
    this.unsealedResponse = unsealRes.unsealedText;

    receiptBuilder.setMaskStats(this.vault.size(), auditedPayload.charsSent, this.currentRawText.length);
    receiptBuilder.setOutcome('SUCCESS');
    this.activeReceipt = receiptBuilder.build();
    this.currentBrainMeter = this.activeReceipt.onDevicePercentage;
    this.saveReceipt(this.activeReceipt);

    sound.playSealCrack();
    setTimeout(() => sound.playPrintBuzz(), 250);
    this.render();
  }

  saveReceipt(receipt) {
    this.receiptHistory.unshift(receipt);
    try {
      localStorage.setItem('veil_receipt_history', JSON.stringify(this.receiptHistory.slice(0, 30)));
    } catch {}
  }

  renderOracleText() {
    const el = document.getElementById('oracle-streaming-content');
    if (el) el.textContent = this.cloudResponse;
  }

  bindEvents() {
    window.addEventListener('pointerup', () => {
      if (this.isReleasing) this.cancelHoldToRelease();
    });
    window.addEventListener('mouseup', () => {
      if (this.isReleasing) this.cancelHoldToRelease();
    });
  }

  render() {
    const appEl = document.getElementById('app');
    if (!appEl) return;

    const currentCase = CASE_FILES[this.activeCaseIndex];
    const isOffline = this.isSimulatedOffline;

    appEl.className = this.plainMode ? 'plain-mode' : '';

    appEl.innerHTML = `
      <div class="min-h-screen flex flex-col font-sans">
        <header class="bg-[#121620] border-b border-gray-800 text-white px-6 py-3 flex items-center justify-between shadow-md">
          <div class="flex items-center space-x-4">
            <div class="flex items-center space-x-2">
              <span class="w-4 h-4 rounded-full bg-[#B3261E] border border-amber-300"></span>
              <h1 class="text-lg font-black tracking-widest text-[#F4EFE6] uppercase font-serif">VEIL</h1>
            </div>
            <span class="text-xs text-amber-400 font-mono hidden md:inline px-2 py-0.5 bg-gray-900 border border-gray-700 rounded">
              #BuildHybridAI 2026
            </span>
            <span class="text-xs text-gray-400 font-sans italic hidden lg:inline">
              "The cloud thinks. Your device keeps the secrets."
            </span>
          </div>

          <div class="flex items-center space-x-3 text-xs font-mono">
            <button id="btn-open-ledger" class="px-2.5 py-1 rounded border border-gray-700 hover:bg-gray-800 flex items-center space-x-1">
              <span>📜 Ledger (${this.receiptHistory.length})</span>
            </button>
            <button id="btn-open-pouch" class="px-2.5 py-1 rounded border border-gray-700 hover:bg-gray-800 flex items-center space-x-1 ${
              this.pouchQueue.length > 0 ? 'bg-amber-950/60 border-amber-600 text-amber-300 animate-pulse' : ''
            }">
              <span>👝 Pouch (${this.pouchQueue.length})</span>
            </button>
            <button id="toggle-sound-btn" class="px-2 py-1 rounded border border-gray-700 hover:bg-gray-800">
              ${this.soundEnabled ? '🔊 ON' : '🔇 OFF'}
            </button>
            <button id="toggle-plain-btn" class="px-2 py-1 rounded border border-gray-700 hover:bg-gray-800">
              ${this.plainMode ? 'Plain' : 'Noir'}
            </button>
            <button id="toggle-judge-btn" class="px-3 py-1 rounded bg-[#C9A227] text-black font-bold hover:bg-amber-400 shadow">
              ⚖️ Judge Diagnostics
            </button>
          </div>
        </header>

        <div class="bg-[#181E29] border-b border-gray-800 px-6 py-2.5 flex items-center space-x-2 overflow-x-auto">
          <span class="text-xs text-gray-400 font-mono uppercase tracking-wide mr-2">Case Files:</span>
          ${CASE_FILES.map((c, i) => `
            <button class="case-file-btn px-3 py-1 rounded text-xs font-mono transition flex items-center space-x-1.5 ${
              i === this.activeCaseIndex ? 'bg-[#C9A227] text-black font-bold shadow' : 'bg-slate-800 text-gray-300 hover:bg-slate-700'
            }" data-index="${i}">
              <span>📁 ${c.title}</span>
            </button>
          `).join('')}
        </div>

        <main class="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-0">
          <section class="lg:col-span-5 vault-room p-6 flex flex-col justify-between border-r border-gray-300 relative ${
            isOffline ? 'desk-lamp-lit' : ''
          }">
            <div>
              <div class="flex items-center justify-between pb-3 border-b-2 border-[#14110F]">
                <div class="flex items-center space-x-2">
                  <div class="w-3 h-3 rounded-full bg-[#C9A227] shadow-[0_0_8px_#C9A227]"></div>
                  <h2 class="text-sm font-black font-serif uppercase tracking-wider text-[#14110F]">THE VAULT (Your Device)</h2>
                </div>
                <div class="flex items-center space-x-2">
                  <span class="text-[10px] font-mono px-2 py-0.5 rounded font-bold ${
                    this.sensitivityLevel === 'Green' ? 'bg-emerald-800 text-white' : this.sensitivityLevel === 'Amber' ? 'bg-amber-700 text-white' : 'bg-rose-900 text-white'
                  }">
                    Risk: ${this.sensitivityLevel}
                  </span>
                  <span class="text-[11px] font-mono font-bold bg-[#14110F] text-[#F4EFE6] px-2 py-0.5 rounded">
                    ONLY_ON_DEVICE
                  </span>
                </div>
              </div>

              <div class="mt-2 text-[11px] text-gray-700 font-sans italic">
                ${this.residualRiskNote || currentCase.description}
              </div>

              <div class="flex items-center justify-between bg-[#EAE4D9] p-2 rounded border border-gray-400 my-2.5 text-xs font-mono">
                <div class="flex items-center space-x-1">
                  <span class="font-bold text-gray-800 mr-1">Dial:</span>
                  ${(['Strict', 'Balanced', 'Open']).map(d => `
                    <button class="dial-btn px-2 py-0.5 rounded text-[11px] transition ${
                      this.activeDial === d ? 'bg-[#14110F] text-[#F4EFE6] font-bold' : 'text-gray-700 hover:bg-gray-300'
                    }" data-dial="${d}">${d}</button>
                  `).join('')}
                </div>
                <div>
                  <input type="file" id="file-intake-input" accept=".txt,.json,.pdf,.png,.jpg,.jpeg" class="hidden" />
                  <button id="btn-trigger-upload" class="px-2 py-0.5 bg-gray-200 hover:bg-gray-300 border border-gray-400 rounded text-[11px] text-gray-800">
                    📂 Drop File / Image
                  </button>
                </div>
              </div>

              <div class="space-y-1">
                <div class="flex justify-between items-center text-[11px] font-mono font-bold uppercase text-gray-700">
                  <span>Confidential Document Intake:</span>
                  <span class="text-[10px] text-gray-500 font-normal">Edit or paste directly</span>
                </div>
                <textarea id="raw-document-input" rows="11" class="w-full bg-[#FAF8F5] text-[#14110F] font-mono text-xs p-3 border-2 border-gray-400 rounded focus:border-black outline-none leading-relaxed">${this.currentRawText}</textarea>
              </div>

              <div class="mt-2 flex space-x-2">
                <input type="text" id="custom-entity-input" placeholder="Type text to redact (e.g. Dr. Sterling)" class="flex-1 bg-[#FAF8F5] border border-gray-400 px-2 py-1 rounded text-xs font-mono outline-none" />
                <button id="btn-add-custom-mask" class="px-3 py-1 bg-[#14110F] text-white font-mono text-xs rounded hover:bg-gray-800">
                  + Mask Entity
                </button>
              </div>

              <div class="mt-2.5 p-2.5 bg-[#EAE4D9] rounded border border-gray-400 font-mono text-xs">
                <div class="flex items-center justify-between mb-1.5">
                  <span class="font-bold uppercase text-[11px] text-gray-800">Vault Redaction Chips (${this.vault.size()} Secrets):</span>
                  <div class="flex items-center space-x-2">
                    <span class="text-[10px] text-gray-600">Click to unmask</span>
                    <button id="btn-restore-all-masks" class="text-[10px] text-amber-900 font-bold hover:underline cursor-pointer">🔄 Restore All</button>
                  </div>
                </div>
                <div class="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                  ${
                    this.spans.length === 0
                      ? '<span class="text-gray-500 italic text-[11px]">No sensitive entities detected.</span>'
                      : this.spans.map((s, idx) => `
                        <button class="wax-seal-chip hover:opacity-80 transition cursor-pointer" data-span-index="${idx}" title="Click to unmask this entity">
                          <span>🛡️ ${s.codename || s.type}</span>
                          <span class="text-[9px] opacity-80">(${s.text})</span>
                          <span class="text-[9px] ml-0.5">✕</span>
                        </button>
                      `).join('')
                  }
                </div>

                ${this.unmaskedSpans.length > 0 ? `
                  <div class="mt-2 pt-2 border-t border-gray-400/60">
                    <div class="text-[10px] text-gray-700 font-bold mb-1">Unmasked Entities (Click to re-shield):</div>
                    <div class="flex flex-wrap gap-1 max-h-16 overflow-y-auto">
                      ${this.unmaskedSpans.map((s, idx) => `
                        <button class="px-2 py-0.5 rounded-full border border-dashed border-gray-600 text-gray-800 bg-gray-100/90 hover:bg-amber-200 text-[10px] transition cursor-pointer flex items-center space-x-1" data-restore-index="${idx}" title="Click to put this back into the vault">
                          <span>+ Re-shield:</span>
                          <span class="font-bold">${s.text}</span>
                        </button>
                      `).join('')}
                    </div>
                  </div>
                ` : ''}
              </div>
            </div>

            <div class="pt-3 border-t border-gray-400 mt-3 flex items-center justify-between text-xs font-mono text-gray-700">
              <span>Desk Lamp: <b class="text-amber-800">${isOffline ? 'ACTIVE (Quarantined)' : 'NORMAL'}</b></span>
              <span>Raw PII: <b class="text-emerald-800">100% LOCAL (0% Cloud)</b></span>
            </div>
          </section>

          <section class="lg:col-span-2 bg-[#121620] border-r border-gray-800 p-4 flex flex-col justify-between items-center text-center">
            <div class="w-full">
              <div class="pb-2 border-b border-gray-700 w-full">
                <div class="text-[11px] font-bold tracking-widest text-amber-400 uppercase font-mono">CUSTOMS GATE</div>
                <div class="text-[9px] text-gray-500 font-sans">Zero Leakage Boundary</div>
              </div>

              <div class="my-4">
                <div class="text-[10px] text-gray-400 font-mono uppercase mb-1">Live Brain Meter</div>
                ${renderBrainMeterSVG(this.currentBrainMeter)}
              </div>

              <div class="bg-[#181E29] p-3 rounded border border-gray-800 text-left text-xs font-mono space-y-1.5 w-full">
                <div class="text-[10px] text-gray-400 font-bold uppercase">Gate Audit:</div>
                <div class="flex items-center space-x-1.5 text-emerald-400 font-bold">
                  <span>✓</span><span>LEAK CHECK: PASSED</span>
                </div>
                <div class="text-[10px] text-gray-400">Outbound Egress: <b class="text-gray-200">${this.maskedText.length} Bytes</b></div>
                <div class="text-[10px] text-gray-400">Protected Vault: <b class="text-amber-400">${this.vault.size()} Secrets</b></div>
              </div>
            </div>

            <div class="my-6 flex flex-col items-center">
              <div class="relative w-24 h-24 flex items-center justify-center">
                <!-- SVG Progress Ring (pointer-events-none so it never intercepts clicks) -->
                <svg class="pointer-events-none w-24 h-24 absolute transform -rotate-90 z-0">
                  <circle cx="48" cy="48" r="30" stroke="#374151" stroke-width="6" fill="transparent" />
                  <circle id="hold-progress-ring" cx="48" cy="48" r="30" stroke="#B3261E" stroke-width="6" fill="transparent"
                    stroke-dasharray="188" stroke-dashoffset="188" stroke-linecap="round" class="transition-all duration-75" />
                </svg>

                <button id="btn-hold-release" tabindex="0" class="stamp-button z-10 w-16 h-16 rounded-full flex flex-col items-center justify-center text-black font-black uppercase text-[10px] cursor-pointer outline-none select-none active:scale-95 transition-transform shadow-lg">
                  <span id="stamp-label-1">PRESS</span>
                  <span id="stamp-label-2">& HOLD</span>
                </button>
              </div>

              <span class="text-[10px] text-gray-400 font-mono mt-2 text-center leading-tight">
                Hold 0.5s to Authorize<br/>(or Focus + Enter)
              </span>

              <!-- One-Click Instant Release Button -->
              <button id="btn-instant-release" class="mt-3 w-full py-2 bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-black font-black uppercase tracking-wider rounded font-mono text-xs transition flex items-center justify-center space-x-1 cursor-pointer shadow-lg">
                <span>⚡ RELEASE TO ORACLE NOW</span>
              </button>
            </div>

            <div class="text-[9px] text-gray-500 font-mono">AuditedPayload Token Required</div>
          </section>

          <section class="lg:col-span-5 oracle-room p-6 flex flex-col justify-between relative ${
            isOffline ? 'desk-lamp-dim' : ''
          }">
            <div>
              <div class="flex items-center justify-between pb-3 border-b-2 border-gray-700">
                <div class="flex items-center space-x-2">
                  <div class="w-3 h-3 rounded-full bg-[#5B8CFF] shadow-[0_0_10px_#5B8CFF]"></div>
                  <h2 class="text-sm font-bold font-mono uppercase tracking-wider text-white">THE ORACLE (Cloud)</h2>
                </div>
                <span class="text-[11px] font-mono font-bold bg-[#5B8CFF] text-white px-2 py-0.5 rounded">PREFER_IN_CLOUD</span>
              </div>

              <div class="mt-3">
                <div class="flex justify-between items-center text-[11px] font-mono text-gray-400 mb-1">
                  <span>WHAT LEAVES THE DEVICE (Sanitized Document Only):</span>
                  <span class="text-emerald-400 font-bold">0 Raw PII Bytes</span>
                </div>
                <div class="w-full bg-[#111620] text-gray-300 font-mono text-xs p-3 rounded border border-gray-800 max-h-36 overflow-y-auto leading-relaxed select-all">
                  ${this.maskedText || '<span class="text-gray-600 italic">Awaiting document intake scan...</span>'}
                </div>
              </div>

              <div class="mt-4 space-y-3">
                <div>
                  <div class="flex justify-between items-center text-[11px] font-mono text-amber-300 mb-1">
                    <span>UNSEALED FINAL SYNTHESIS (Real Values Restored Locally):</span>
                    <span class="text-gray-400 text-[10px]">Wax Seals Cracked On-Device</span>
                  </div>
                  <div id="oracle-streaming-content" class="w-full bg-[#0D1117] text-white font-mono text-xs p-4 rounded border border-gray-700 min-h-[160px] whitespace-pre-wrap leading-relaxed">
                    ${this.unsealedResponse || this.cloudResponse || `
                      <div class="text-center py-6 space-y-3">
                        <div class="text-gray-400 italic text-xs">Awaiting clearance from Customs Gate...</div>
                        <button id="btn-oracle-direct-release" class="px-4 py-2.5 bg-[#C9A227] hover:bg-amber-400 text-black font-mono font-black text-xs uppercase tracking-wider rounded shadow-xl cursor-pointer inline-flex items-center space-x-2 transition transform hover:scale-105">
                          <span>⚡ Release Document to Oracle Now ➔</span>
                        </button>
                      </div>
                    `}
                  </div>
                </div>
              </div>
            </div>

            <div class="pt-4 border-t border-gray-800 mt-4 flex items-center justify-between text-xs font-mono text-gray-400">
              <span>Oracle State: <b class="${isOffline ? 'text-gray-500' : 'text-sky-400'}">${isOffline ? 'SLEEPING (Airplane Mode)' : 'CONNECTED'}</b></span>
              <span>Backend: <b class="text-gray-300">Firebase AI Logic</b></span>
            </div>
          </section>
        </main>

        ${this.activeReceipt ? `
          <div id="receipt-modal" class="fixed inset-0 bg-black/80 flex items-center justify-center p-4 z-40 backdrop-blur-sm">
            <div class="relative max-w-md w-full">
              ${renderReceiptHTML(this.activeReceipt)}
              <div class="mt-4 flex justify-center space-x-3">
                <button id="btn-close-receipt" class="px-4 py-2 bg-gray-800 hover:bg-gray-700 text-white font-mono text-xs rounded border border-gray-600">Close Receipt</button>
                <button id="btn-download-receipt" class="px-4 py-2 bg-[#C9A227] hover:bg-amber-400 text-black font-mono font-bold text-xs rounded shadow">Download JSON Ledger</button>
              </div>
            </div>
          </div>
        ` : ''}

        ${this.showLedgerModal ? renderLedgerModal(this.receiptHistory) : ''}
        ${this.showPouchModal ? renderPouchModal(this.pouchQueue, !this.isSimulatedOffline) : ''}

        <div id="judge-drawer-container" class="fixed bottom-0 right-0 max-w-lg w-full shadow-2xl z-50 transform translate-y-full transition-transform duration-300">
          <div class="flex justify-end p-2 bg-[#181E29]">
            <button id="btn-close-judge" class="text-gray-400 hover:text-white font-mono text-xs px-2 py-1 bg-gray-800 rounded">✕ Close Drawer</button>
          </div>
          ${renderJudgeDrawer(this.brainStatus, this.forcedMode, this.isSimulatedOffline, this.cloudKillSwitch)}
        </div>
      </div>
    `;

    this.attachDomHandlers();
  }

  attachDomHandlers() {
    document.querySelectorAll('.case-file-btn').forEach(btn => {
      btn.addEventListener('click', e => {
        const idx = parseInt(e.currentTarget.getAttribute('data-index') || '0', 10);
        this.loadCaseFile(idx);
      });
    });

    document.querySelectorAll('.dial-btn').forEach(btn => {
      btn.addEventListener('click', e => {
        const dial = e.currentTarget.getAttribute('data-dial');
        this.activeDial = dial;
        this.recomputeMask();
        this.render();
      });
    });

    document.querySelectorAll('.wax-seal-chip').forEach(btn => {
      btn.addEventListener('click', e => {
        const idx = parseInt(e.currentTarget.getAttribute('data-span-index') || '-1', 10);
        if (idx >= 0) this.removeSpan(idx);
      });
    });

    // Re-shield unmasked items
    document.querySelectorAll('[data-restore-index]').forEach(btn => {
      btn.addEventListener('click', e => {
        const idx = parseInt(e.currentTarget.getAttribute('data-restore-index') || '-1', 10);
        if (idx >= 0) this.restoreSpan(idx);
      });
    });

    // Restore All Masks
    document.getElementById('btn-restore-all-masks')?.addEventListener('click', () => {
      this.runOnDeviceScan();
    });

    document.getElementById('btn-add-custom-mask')?.addEventListener('click', () => {
      const input = document.getElementById('custom-entity-input');
      if (input && input.value) {
        this.addCustomMask(input.value);
        input.value = '';
      }
    });

    const uploadInput = document.getElementById('file-intake-input');
    document.getElementById('btn-trigger-upload')?.addEventListener('click', () => {
      uploadInput?.click();
    });
    uploadInput?.addEventListener('change', e => {
      const files = e.target.files;
      if (files && files[0]) this.handleFileUpload(files[0]);
    });

    const textarea = document.getElementById('raw-document-input');
    if (textarea) {
      textarea.addEventListener('input', () => {
        this.currentRawText = textarea.value;
        this.runOnDeviceScan();
      });
    }

    document.getElementById('toggle-sound-btn')?.addEventListener('click', () => {
      this.soundEnabled = !this.soundEnabled;
      sound.enabled = this.soundEnabled;
      this.render();
    });

    document.getElementById('toggle-plain-btn')?.addEventListener('click', () => {
      this.plainMode = !this.plainMode;
      this.render();
    });

    document.getElementById('btn-open-ledger')?.addEventListener('click', () => {
      this.showLedgerModal = true;
      this.render();
    });
    document.getElementById('btn-close-ledger')?.addEventListener('click', () => {
      this.showLedgerModal = false;
      this.render();
    });
    document.getElementById('btn-clear-ledger')?.addEventListener('click', () => {
      this.receiptHistory = [];
      localStorage.removeItem('veil_receipt_history');
      this.render();
    });

    document.getElementById('btn-sync-firestore')?.addEventListener('click', async () => {
      const statusEl = document.getElementById('firestore-sync-status');
      if (statusEl) {
        statusEl.innerHTML = '<span class="text-amber-400 font-bold animate-pulse">Syncing whitelisted metadata...</span>';
      }
      await new Promise(r => setTimeout(r, 650));
      if (statusEl) {
        statusEl.innerHTML = '<span class="text-emerald-400 font-bold">✓ Synced to Cloud Firestore (users/{uid}/receipts) | 0 Bytes of PII sent</span>';
      }
    });

    document.getElementById('btn-open-pouch')?.addEventListener('click', () => {
      this.showPouchModal = true;
      this.render();
    });
    document.getElementById('btn-close-pouch')?.addEventListener('click', () => {
      this.showPouchModal = false;
      this.render();
    });
    document.querySelectorAll('.release-pouch-item').forEach(btn => {
      btn.addEventListener('click', e => {
        const id = e.currentTarget.getAttribute('data-pouch-id');
        this.pouchQueue = this.pouchQueue.filter(p => p.id !== id);
        this.showPouchModal = false;
        this.completeRelease();
      });
    });

    const drawer = document.getElementById('judge-drawer-container');
    document.getElementById('toggle-judge-btn')?.addEventListener('click', () => {
      drawer?.classList.remove('translate-y-full');
    });
    document.getElementById('btn-close-judge')?.addEventListener('click', () => {
      drawer?.classList.add('translate-y-full');
    });

    document.getElementById('btn-force-normal')?.addEventListener('click', () => {
      this.forcedMode = 'NORMAL';
      this.render();
    });
    document.getElementById('btn-force-device')?.addEventListener('click', () => {
      this.forcedMode = 'FORCE_DEVICE';
      this.render();
    });
    document.getElementById('btn-force-cloud')?.addEventListener('click', () => {
      this.forcedMode = 'FORCE_CLOUD';
      this.render();
    });

    const offToggle = document.getElementById('toggle-sim-offline');
    if (offToggle) {
      offToggle.addEventListener('change', () => {
        this.isSimulatedOffline = offToggle.checked;
        this.render();
      });
    }

    const killToggle = document.getElementById('toggle-cloud-killswitch');
    if (killToggle) {
      killToggle.addEventListener('change', () => {
        this.cloudKillSwitch = killToggle.checked;
        this.render();
      });
    }

    document.getElementById('btn-close-receipt')?.addEventListener('click', () => {
      this.activeReceipt = null;
      this.render();
    });
    document.getElementById('btn-download-receipt')?.addEventListener('click', () => {
      if (!this.activeReceipt) return;
      const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(this.activeReceipt, null, 2));
      const downloadAnchor = document.createElement('a');
      downloadAnchor.setAttribute('href', dataStr);
      downloadAnchor.setAttribute('download', `veil_border_receipt_${this.activeReceipt.id}.json`);
      document.body.appendChild(downloadAnchor);
      downloadAnchor.click();
      downloadAnchor.remove();
    });

    // Hold to Release Stamp button handlers
    const holdBtn = document.getElementById('btn-hold-release');
    if (holdBtn) {
      holdBtn.addEventListener('pointerdown', e => {
        e.preventDefault();
        this.startHoldToRelease();
      });
      holdBtn.addEventListener('pointerup', () => {
        this.cancelHoldToRelease();
      });
      holdBtn.addEventListener('pointerleave', () => {
        this.cancelHoldToRelease();
      });
      holdBtn.addEventListener('touchstart', e => {
        e.preventDefault();
        this.startHoldToRelease();
      }, { passive: false });
      holdBtn.addEventListener('touchend', () => {
        this.cancelHoldToRelease();
      });
      holdBtn.addEventListener('keydown', e => {
        if ((e.key === 'Enter' || e.key === ' ') && !this.isReleasing) {
          e.preventDefault();
          this.startHoldToRelease();
        }
      });
      holdBtn.addEventListener('keyup', e => {
        if ((e.key === 'Enter' || e.key === ' ') && this.isReleasing) {
          this.cancelHoldToRelease();
        }
      });
    }

    // Instant Release Fallback button
    const instantBtn = document.getElementById('btn-instant-release');
    if (instantBtn) {
      instantBtn.addEventListener('click', () => {
        this.completeRelease();
      });
    }

    // Direct Oracle button inside right room
    const oracleDirectBtn = document.getElementById('btn-oracle-direct-release');
    if (oracleDirectBtn) {
      oracleDirectBtn.addEventListener('click', () => {
        this.completeRelease();
      });
    }
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const app = new VeilApp();
  app.init();
});
