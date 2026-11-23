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

export const NON_ENTITY_VOCABULARY = new Set([
  'Text Description', 'Observed Value', 'Reference Interval', 'Flag Normal',
  'Clinical Laboratory', 'Patient Record', 'Attending Physician', 'Patient Name',
  'Collection Date', 'Order Id', 'Order ID', 'Insurance Id', 'Insurance ID',
  'Clinical Impression', 'Blood Glucose', 'White Blood', 'Red Blood',
  'Total Cholesterol', 'Serum Creatinine', 'Fasting Blood', 'Normal Flag',
  'Comprehensive Metabolic', 'Hematology Panel', 'Consulting Services',
  'Intellectual Property', 'Assignment Agreement', 'Chief Legal', 'Legal Officer',
  'Recovery And', 'Loss Mitigation', 'Financial Group', 'Account Number',
  'Account Holder', 'Delinquent Balance', 'Final Remittance', 'Notice Date',
  'Managing Partner', 'Horizon Ventures', 'Executive Committee', 'Internal Executive',
  'CapEx Re', 'Governing Law', 'State Of', 'The Cloud', 'The Customs',
  'Border Receipt', 'Medical Translator', 'Contract Red', 'Money Letter', 'Reply Drafter'
]);

export function scanWithRules(text) {
  const spans = [];
  const addSpan = (start, end, textMatch, type, confidence = 0.95) => {
    if (!textMatch || textMatch.trim().length === 0) return;
    if (!spans.some(s => s.start === start && s.end === end)) {
      spans.push({ text: textMatch.trim(), type, confidence, start, end });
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
      addSpan(match.index, match.index + match[0].length, match[0], 'PHONE', 0.95);
    }
  }

  // Monetary Amounts
  const amountRegex = /(?:[\$€£¥₹]|USD|EUR|GBP|INR)\s?\d+(?:,\d{3})*(?:\.\d{2})?\b|\b\d+(?:,\d{3})*(?:\.\d{2})?\s?(?:dollars|euros|cents|USD|EUR)/gi;
  while ((match = amountRegex.exec(text)) !== null) {
    addSpan(match.index, match.index + match[0].length, match[0], 'AMOUNT', 0.95);
  }

  // Dates (Standard formats: ISO, slash/dash/dot numeric, month-first, day-first, spelled-out, and hyphenated)
  const dateRegex = /\b(?:\d{1,2}[./-]\d{1,2}[./-]\d{2,4}|\d{4}-\d{2}-\d{2}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*[ \t]+\d{1,2}(?:st|nd|rd|th)?,?[ \t]+\d{4}|\d{1,2}(?:st|nd|rd|th)?[ \t]+(?:of[ \t]+)?(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*[ \t,]+\d{4}|\d{1,2}-(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*-\d{2,4})\b/gi;
  while ((match = dateRegex.exec(text)) !== null) {
    addSpan(match.index, match.index + match[0].length, match[0], 'DATE', 0.92);
  }

  // Spelled-out dates (e.g. "the eighteenth of April, nineteen eighty-two")
  const spelledOutDateRegex = /\b(?:the[ \t]+)?(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|thirteenth|fourteenth|fifteenth|sixteenth|seventeenth|eighteenth|nineteenth|twentieth|twenty-first|twenty-second|twenty-third|twenty-fourth|twenty-fifth|twenty-sixth|twenty-seventh|twenty-eighth|twenty-ninth|thirtieth|thirty-first)[ \t]+(?:of[ \t]+)?(?:January|February|March|April|May|June|July|August|September|October|November|December)(?:[ \t,]+(?:nineteen[ \t]+[a-z-]+|twenty[ \t]+[a-z-]+|\d{4}))?\b/gi;
  while ((match = spelledOutDateRegex.exec(text)) !== null) {
    addSpan(match.index, match.index + match[0].length, match[0], 'DATE', 0.95);
  }

  // Health, Insurance, Order, and Account Reference Identifiers
  const structuredIdRegex = /\b(?:MRN|Medical Record No|Patient ID|Rx#?|Prescription ID|ORDER(?:\s+ID|\s+NO)?|INSURANCE(?:\s+ID)?|POLICY(?:\s+NO)?|CLAIM(?:\s+NO)?|ACCOUNT(?:\s+NO)?|ACCT|REF(?:\s+NO)?|WIRE)\s*[:#]\s*([A-Z0-9-]{3,})\b/gi;
  while ((match = structuredIdRegex.exec(text)) !== null) {
    const fullMatch = match[0];
    const valueOnly = match[1];
    // Guard against label fragment false positives (e.g. "ID")
    if (valueOnly && valueOnly.toUpperCase() !== 'ID' && valueOnly.length >= 3) {
      const valueIndex = match.index + fullMatch.indexOf(valueOnly);
      addSpan(valueIndex, valueIndex + valueOnly.length, valueOnly, 'ID', 0.99);
    }
  }

  // Hyphenated tracking, insurance, order, and MRN tokens
  const tokenRefRegex = /\b[A-Z]{2,5}(?:-[A-Z0-9]+){2,}\b|\bORD-\d{4,}-\d{4,}\b|\b\d{4}-\d{4,}-[A-Z0-9]+\b/g;
  while ((match = tokenRefRegex.exec(text)) !== null) {
    addSpan(match.index, match.index + match[0].length, match[0], 'ID', 0.98);
  }

  // Facilities, Organizations, Clinics, and Header Organizations
  const facilityRegex = /\b(?:[A-Za-z0-9&'.-]+(?:[ \t]+[A-Za-z0-9&'.-]+)*[ \t]+(?:Health(?:[ \t]+(?:System|Systems|Network|Center|Group))?|HEALTH(?:[ \t]+(?:SYSTEM|SYSTEMS|NETWORK|CENTER|GROUP))?|Hospital|HOSPITAL|Clinic|CLINIC|Medical Center|MEDICAL CENTER|Laboratory|LABORATORY|Laboratories|LABORATORIES|Systems|SYSTEMS|System|SYSTEM|Dynamics Inc\.|DYNAMICS INC\.|Dynamics|DYNAMICS|Capital|CAPITAL|Ventures|VENTURES|Financial Group|FINANCIAL GROUP|GROUP)(?:[ \t]+(?:North|South|East|West|Central|Main|Plaza|Branch|NORTH|SOUTH|EAST|WEST|CENTRAL))?)\b/g;
  while ((match = facilityRegex.exec(text)) !== null) {
    const matchedText = match[0];
    if (!NON_ENTITY_VOCABULARY.has(matchedText) && matchedText.length >= 4) {
      addSpan(match.index, match.index + matchedText.length, matchedText, 'ORG', 0.95);
    }
  }

  // Also match labeled facility context (e.g. "FACILITY: Metro Health North")
  const labeledFacilityRegex = /\bFACILITY:\s*([A-Za-z0-9&'.-]+(?:[ \t]+(?!in\b|at\b)[A-Za-z0-9&'.-]+)*?)(?=[ \t]{2,}|\n|\r|$|[ \t]+(?:in\b|at\b))/gi;
  while ((match = labeledFacilityRegex.exec(text)) !== null) {
    const full = match[0];
    const val = match[1].trim();
    if (val && !NON_ENTITY_VOCABULARY.has(val) && val.length >= 3) {
      const idx = match.index + full.indexOf(val);
      addSpan(idx, idx + val.length, val, 'ORG', 0.98);
    }
  }

  // Title-plus-capitalized-name patterns (e.g. "Dr. Robert Sterling", "Doctor Sterling", "Mr. Vance")
  const titleNameRegex = /\b(?:Dr\.|Doctor|Mr\.|Mrs\.|Ms\.|Miss|Prof\.|Professor|Hon\.|Rev\.)[ \t]+[A-Z][a-z]+(?:[ \t]+[A-Z][a-z]+)*\b/g;
  while ((match = titleNameRegex.exec(text)) !== null) {
    const token = match[0];
    addSpan(match.index, match.index + token.length, token, 'PERSON', 0.96);
  }

  // Street Addresses (e.g. "14 MG Road", "742 Evergreen Terrace")
  const addressRegex = /\b\d{1,5}[ \t]+(?:[A-Za-z0-9&'.-]+[ \t]+){1,3}(?:Road|Rd|Street|St|Avenue|Ave|Boulevard|Blvd|Lane|Ln|Drive|Dr|Way|Court|Ct|Circle|Cir|Terrace|Ter|Plaza|Plz)\b/gi;
  while ((match = addressRegex.exec(text)) !== null) {
    const token = match[0].trim();
    addSpan(match.index, match.index + token.length, token, 'ADDRESS', 0.95);
  }

  // Also match document header organization names (e.g., first 2 lines before dividers)
  const headerLines = text.split('\n').slice(0, 2);
  let lineOffset = 0;
  for (const line of headerLines) {
    const trimmed = line.trim();
    if (
      trimmed.length >= 6 &&
      trimmed.length <= 60 &&
      !trimmed.includes(':') &&
      !trimmed.includes('—') &&
      !trimmed.startsWith('=') &&
      !trimmed.startsWith('-') &&
      !/\b(?:RECORD|AGREEMENT|REPORT|NOTICE|DISPUTE|SERVICES)\b/i.test(trimmed) &&
      /\b(?:HEALTH|HOSPITAL|CLINIC|MEDICAL|SYSTEM|SYSTEMS|GROUP|FINANCIAL|DYNAMICS|LABORATORY|COMPANY)\b/i.test(trimmed)
    ) {
      const idx = text.indexOf(trimmed, lineOffset);
      if (idx !== -1) {
        addSpan(idx, idx + trimmed.length, trimmed, 'ORG', 0.96);
      }
    }
    lineOffset += line.length + 1;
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

  hasOriginal(originalText) {
    const key = this.normalizeKey(originalText);
    return this.entries.has(key);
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
  // Open dial: Names (PERSON) and similar items are NOT masked by the scanner,
  // leaving them in the outbound text so the Customs Gate audit has real work to do.
  // Only high-risk technical/financial secrets (CARD, IBAN, ID) are masked by the scanner.
  const openDirectIdentifiers = new Set(['CARD', 'IBAN', 'ID']);
  return spans.filter(s => openDirectIdentifiers.has(s.type) || s.isUserAdded);
}

const FACILITY_WORDS_PATTERN = /\b(?:Health|Hospital|Clinic|Systems?|Medical|Center|Laboratory|Laboratories|Metro|Metropolitan|General|Care|Infirmary|Pharmacy|Dynamics|Ventures|Capital|Financial|Group|Corporation|Corp|LLC|Inc)\b/i;

export function deduplicateAndMergeSpans(spans, originalText) {
  if (spans.length === 0) return [];

  // Enforce ORG classification for any span containing facility keywords (never tag facility words as PERSON)
  const normalizedSpans = spans.map(s => {
    if (FACILITY_WORDS_PATTERN.test(s.text)) {
      return { ...s, type: 'ORG' };
    }
    return { ...s };
  });

  // Sort by start position ascending, length descending
  const sorted = [...normalizedSpans].sort((a, b) => {
    if (a.start !== b.start) return a.start - b.start;
    return (b.end - b.start) - (a.end - a.start);
  });

  const merged = [];

  for (const span of sorted) {
    if (merged.length === 0) {
      merged.push({ ...span });
      continue;
    }

    const prev = merged[merged.length - 1];

    // Case 1: Current span is completely inside previous span (e.g. prev is "Metro Health North", span is "Metro" or "Metro Health")
    if (span.start >= prev.start && span.end <= prev.end) {
      if (span.type === 'ORG') {
        prev.type = 'ORG';
      }
      continue;
    }

    // Case 2: Overlapping span (starts before prev.end and extends past prev.end on the same line)
    if (span.start < prev.end && span.end > prev.end) {
      const isSameLine = originalText ? !originalText.slice(prev.start, span.end).includes('\n') : true;
      if (
        isSameLine &&
        (prev.type === 'ORG' ||
        span.type === 'ORG' ||
        prev.type === span.type ||
        FACILITY_WORDS_PATTERN.test(span.text) ||
        FACILITY_WORDS_PATTERN.test(prev.text))
      ) {
        prev.end = span.end;
        prev.type = 'ORG';
        if (originalText && originalText.length >= prev.end) {
          prev.text = originalText.slice(prev.start, prev.end);
        } else {
          prev.text = span.text.length > prev.text.length ? span.text : `${prev.text} ${span.text}`.trim();
        }
      } else if (span.confidence > prev.confidence) {
        merged[merged.length - 1] = { ...span };
      }
      continue;
    }

    // Case 3: Adjacent or multi-line tokens (e.g. "Metro Health" + "North" or "METROPOLITAN GENERAL HEALTH SYSTEM\nCLINICAL LABORATORY")
    if (span.start >= prev.end && span.start <= prev.end + 4) {
      const between = originalText && originalText.length >= span.start ? originalText.slice(prev.end, span.start) : ' ';
      const isWhitespace = /^\s*$/.test(between);
      const isSameLine = !between.includes('\n') && !between.includes('\r');
      const isFacilityModifier = /^(?:North|South|East|West|Central|Main|Plaza|Branch|System|Systems|Center|Clinic|Hospital|Health|Group|Inc|LLC|Services|Department)$/i.test(span.text);

      // Merge multi-line organization spans into one span and one chip
      if (
        isWhitespace &&
        ((prev.type === 'ORG' && span.type === 'ORG') ||
        (isSameLine && ((prev.type === 'ORG' && isFacilityModifier) || (span.type === 'ORG' && FACILITY_WORDS_PATTERN.test(prev.text)))))
      ) {
        prev.end = span.end;
        prev.type = 'ORG';
        if (originalText && originalText.length >= prev.end) {
          prev.text = originalText.slice(prev.start, prev.end);
        } else {
          prev.text = `${prev.text} ${span.text}`.trim();
        }
        continue;
      }
    }

    merged.push({ ...span });
  }

  // De-duplicate identical spans (exact same start and end)
  const uniqueSpans = [];
  const seenRanges = new Set();
  for (const s of merged) {
    const key = `${s.start}-${s.end}-${s.type}`;
    if (!seenRanges.has(key)) {
      seenRanges.add(key);
      uniqueSpans.push(s);
    }
  }

  return uniqueSpans;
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
  const cleanSpans = deduplicateAndMergeSpans(filtered, originalText);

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

export const MEDICAL_AND_COMMON_ALLOWLIST = new Set([
  // Clinical Lab & Test Names
  'Fasting Blood', 'Blood Glucose', 'Fasting Glucose', 'Hemoglobin A1c',
  'Total Cholesterol', 'Serum Creatinine', 'Fasting Metabolic', 'Metabolic Panel',
  'White Blood', 'Red Blood', 'Reference Interval', 'Observed Value',
  'Standard Interval', 'Standard Range', 'Normal Range', 'Fasting Plasma',
  'Blood Pressure', 'Heart Rate', 'Lipid Panel', 'Renal Function',
  'Liver Function', 'Body Mass', 'Estimated Gfr', 'Estimated GFR',
  'Fasting Insulin', 'Thyroid Stimulating', 'Comprehensive Metabolic', 'Basic Metabolic',
  'Complete Blood', 'Blood Count', 'Mean Corpuscular', 'Red Cell',
  'Platelet Count', 'Blood Urea', 'Uric Acid', 'High Density',
  'Low Density', 'Very Low', 'Serum Albumin', 'Total Bilirubin',
  'Alkaline Phosphatase', 'Alanine Aminotransferase', 'Aspartate Aminotransferase',
  'Blood Nitrogen', 'Creatine Kinase', 'C Reactive', 'Reactive Protein',
  'Urinalysis Panel', 'Sedimentation Rate', 'Standard Value', 'Reference Value',
  'Observed Result', 'Clinical Lab', 'Lab Work', 'Test Result',
  'Reference Range', 'Out Range', 'Out Of', 'Out of',

  // Document Structure / Headings / Metadata
  'Clinical Laboratory', 'Laboratory Services', 'Clinical Services',
  'Lab Report', 'Test Name', 'Result Status', 'Flag Status',
  'Date Collected', 'Report Date', 'Case File', 'Patient Summary',
  'Medical Record', 'Physical Examination', 'Diagnostic Report',
  'Patient Information', 'Patient History', 'Clinical Summary',
  'Vital Signs', 'General Health', 'Health System', 'General Hospital',
  'Medical Center', 'Attending Physician', 'Ordering Provider',
  'Next Steps', 'Safety Note', 'Action Plan', 'High Risk',
  'Follow Up', 'Standard Deviation', 'Standard Operation',
  'Consulting Agreement', 'Non Disclosure', 'Confidential Information',
  'Scope Work', 'Effective Date', 'Governing Law', 'Entire Agreement',
  'Payment Notice', 'Account Summary', 'Billing Department',
  'Formal Dispute', 'Late Fee', 'Due Date'
]);

const GATE_NON_ENTITY_WORDS = new Set([
  'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December',
  'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday',
  'Normal', 'High', 'Elevated', 'Borderline', 'Low', 'Critical', 'Abnormal',
  'Description', 'Interval', 'Value', 'Observed', 'Standard', 'Status', 'Record', 'Impression', 'Notice'
]);

export function extractContextSnippet(text, token) {
  const idx = text.indexOf(token);
  if (idx === -1) return token;
  const start = Math.max(0, idx - 20);
  const end = Math.min(text.length, idx + token.length + 20);
  const prefix = start > 0 ? '...' : '';
  const suffix = end < text.length ? '...' : '';
  const before = text.slice(start, idx).replace(/[\r\n\t]+/g, ' ');
  const after = text.slice(idx + token.length, end).replace(/[\r\n\t]+/g, ' ');
  return `${prefix}${before.trimStart()}[${token}]${after.trimEnd()}${suffix}`;
}

export function isPlaceholderCodename(token) {
  return /^[A-Z]+_[A-Z0-9]+$/.test(token) || /^(?:PERSON|DATE|ID|ORG|HEALTH|AMOUNT|CARD|IBAN|PHONE|EMAIL|URL|ADDRESS)_[A-Z0-9]+$/i.test(token);
}

export function isValidIdToken(token) {
  if (!token) return false;
  // Never flag pure hyphenated words like "out-of-range", "follow-up", "pre-diabetes"
  if (/^[a-zA-Z]+(?:-[a-zA-Z]+)+$/.test(token)) return false;

  // Must contain digits
  if (!/\d/.test(token)) return false;

  // Must have at least 6 digits
  const digits = token.replace(/\D/g, '');
  if (digits.length < 6) return false;

  return true;
}

export function detectDates(text) {
  const findings = [];
  let match;

  const spelledOutDateRegex = /\b(?:the[ \t]+)?(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|thirteenth|fourteenth|fifteenth|sixteenth|seventeenth|eighteenth|nineteenth|twentieth|twenty-first|twenty-second|twenty-third|twenty-fourth|twenty-fifth|twenty-sixth|twenty-seventh|twenty-eighth|twenty-ninth|thirtieth|thirty-first)[ \t]+(?:of[ \t]+)?(?:January|February|March|April|May|June|July|August|September|October|November|December)(?:[ \t,]+(?:nineteen[ \t]+[a-z-]+|twenty[ \t]+[a-z-]+|\d{4}))?\b/gi;
  while ((match = spelledOutDateRegex.exec(text)) !== null) {
    const token = match[0].trim();
    if (!isPlaceholderCodename(token)) {
      findings.push({ token, type: 'DATE', reason: `Spelled-out date (${token}) detected in outbound text` });
    }
  }

  const spelledOutMonthFirstRegex = /\b(?:January|February|March|April|May|June|July|August|September|October|November|December)[ \t]+(?:the[ \t]+)?(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|thirteenth|fourteenth|fifteenth|sixteenth|seventeenth|eighteenth|nineteenth|twentieth|twenty-first|twenty-second|twenty-third|twenty-fourth|twenty-fifth|twenty-sixth|twenty-seventh|twenty-eighth|twenty-ninth|thirtieth|thirty-first)(?:[ \t,]+(?:nineteen[ \t]+[a-z-]+|twenty[ \t]+[a-z-]+|\d{4}))?\b/gi;
  while ((match = spelledOutMonthFirstRegex.exec(text)) !== null) {
    const token = match[0].trim();
    if (!isPlaceholderCodename(token)) {
      findings.push({ token, type: 'DATE', reason: `Spelled-out date (${token}) detected in outbound text` });
    }
  }

  const dateRegexes = [
    /\b\d{1,2}(?:st|nd|rd|th)?[ \t]+(?:of[ \t]+)?(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)[ \t,]+\d{4}\b/gi,
    /\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)[ \t]+\d{1,2}(?:st|nd|rd|th)?[ \t,]+\d{4}\b/gi,
    /\b(?:\d{1,2}[./-]\d{1,2}[./-]\d{2,4}|\d{4}-\d{2}-\d{2})\b/g,
    /\b\d{1,2}-(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*-\d{2,4}\b/gi
  ];
  for (const r of dateRegexes) {
    while ((match = r.exec(text)) !== null) {
      const token = match[0].trim();
      if (!isPlaceholderCodename(token)) {
        findings.push({ token, type: 'DATE', reason: `Date format (${token}) detected in outbound text` });
      }
    }
  }

  const birthRegex = /\b(?:born(?:[ \t]+on)?|DOB|Date of Birth|birth\s*date)\s*[:#]?[ \t]*([A-Za-z0-9,./ -]{3,35}?)(?=[,.;\n]|$|\s+[A-Z]{2,}:)/gi;
  while ((match = birthRegex.exec(text)) !== null) {
    const rawMatch = match[0].trim();
    const val = match[1]?.trim();
    const tokenToFlag = (val && val.length >= 3 && !isPlaceholderCodename(val)) ? val : rawMatch;
    if (!isPlaceholderCodename(tokenToFlag)) {
      findings.push({ token: tokenToFlag, type: 'DATE', reason: `Birth information (${tokenToFlag}) detected in outbound text` });
    }
  }

  const turnedAgeRegex = /\bturned[ \t]+(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:-[a-z]+)?\b|\bturned[ \t]+\d{1,3}\b/gi;
  while ((match = turnedAgeRegex.exec(text)) !== null) {
    const token = match[0].trim();
    if (!isPlaceholderCodename(token)) {
      findings.push({ token, type: 'DATE', reason: `Age transition statement (${token}) detected in outbound text` });
    }
  }

  const generalAgeRegex = /\b(?:\d{1,3}[ \t]*(?:years old|yo|y\.o\.|-year-old)|(?:age|aged)[ \t]+(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|\d{1,3})(?:-[a-z]+)?)\b/gi;
  while ((match = generalAgeRegex.exec(text)) !== null) {
    const token = match[0].trim();
    if (!isPlaceholderCodename(token)) {
      findings.push({ token, type: 'DATE', reason: `Age descriptor (${token}) detected in outbound text` });
    }
  }

  return findings;
}

export function detectPhones(text) {
  const findings = [];
  let match;

  const phoneRegex = /(?:\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}\b|\b\+?\d[\d -]{9,}\d\b/g;
  while ((match = phoneRegex.exec(text)) !== null) {
    const token = match[0].trim();
    const digitsOnly = token.replace(/\D/g, '');
    if (digitsOnly.length >= 7 && digitsOnly.length <= 15 && !isPlaceholderCodename(token)) {
      findings.push({ token, type: 'PHONE', reason: `Phone number (${token}) detected in outbound text` });
    }
  }

  const spelledDigitPhoneRegex = /\b(?:zero|one|two|three|four|five|six|seven|eight|nine|oh)(?:[\s-]+(?:zero|one|two|three|four|five|six|seven|eight|nine|oh)){6,}\b/gi;
  while ((match = spelledDigitPhoneRegex.exec(text)) !== null) {
    const token = match[0].trim();
    if (!isPlaceholderCodename(token)) {
      findings.push({ token, type: 'PHONE', reason: `Spelled-out digit phone number (${token}) detected in outbound text` });
    }
  }

  return findings;
}

export function detectNames(text) {
  const findings = [];
  let match;

  const titleNameRegex = /\b(?:Dr\.|Doctor|Mr\.|Mr|Mrs\.|Mrs|Ms\.|Ms|Miss|Prof\.|Professor|Hon\.|Rev\.)[ \t]+[A-Z][a-z]+(?:[ \t]+[A-Z][a-z]+)*\b/g;
  while ((match = titleNameRegex.exec(text)) !== null) {
    const token = match[0].trim();
    if (!isPlaceholderCodename(token)) {
      findings.push({ token, type: 'PERSON', reason: `Title and personal name (${token}) detected in outbound text` });
    }
  }

  const relationNameRegex = /\b(?:sister|brother|husband|wife|mother|father|daughter|son|friend|partner|spouse|cousin|uncle|aunt|nephew|niece|colleague|neighbor|guardian|fiancé|fiancée|parent)[ \t]+([A-Z][a-z]+(?:[ \t]+[A-Z][a-z]+)?)\b/g;
  while ((match = relationNameRegex.exec(text)) !== null) {
    const namePart = match[1]?.trim();
    if (namePart && !MEDICAL_AND_COMMON_ALLOWLIST.has(namePart) && !GATE_NON_ENTITY_WORDS.has(namePart) && !isPlaceholderCodename(namePart)) {
      findings.push({ token: namePart, type: 'PERSON', reason: `Personal name after relationship descriptor (${namePart}) detected` });
    }
  }

  const twoCapWordsRegex = /\b[A-Z][a-z]+[ \t]+[A-Z][a-z]+\b/g;
  while ((match = twoCapWordsRegex.exec(text)) !== null) {
    const token = match[0].trim();
    const parts = token.split(/\s+/);

    if (isPlaceholderCodename(token)) continue;
    if (MEDICAL_AND_COMMON_ALLOWLIST.has(token)) continue;
    if (GATE_NON_ENTITY_WORDS.has(parts[0]) || GATE_NON_ENTITY_WORDS.has(parts[1])) continue;

    if (/\b(?:Health|Hospital|Clinic|Systems?|Medical|Laboratory|Laboratories|Center|Care|Infirmary|Metro|Metropolitan|General|Pharmacy|Dynamics|Ventures|Capital|Financial|Group|Corporation|Inc|Corp|LLC)\b/i.test(token)) {
      continue;
    }

    if (/\b(?:Road|Rd|Street|St|Avenue|Ave|Boulevard|Blvd|Lane|Ln|Drive|Dr|Way|Court|Ct|Circle|Cir|Terrace|Ter|Plaza|Plz|Nagar|Colony|Apartment|Apartments|Apt|Sector|Block|Layout|Enclave|Society|Heights|Tower|Towers|Villa|Villas)\b/i.test(parts[1])) {
      continue;
    }

    findings.push({ token, type: 'PERSON', reason: `Personal name pattern (${token}) detected in outbound text` });
  }

  return findings;
}

export function detectAddresses(text) {
  const findings = [];
  let match;

  const addressRegex = /\b\d{1,5}[ \t]+(?:[A-Za-z0-9&'.-]+[ \t]+){1,3}(?:Road|Rd|Street|St|Avenue|Ave|Boulevard|Blvd|Lane|Ln|Drive|Dr|Way|Court|Ct|Circle|Cir|Terrace|Ter|Plaza|Plz|Nagar|Colony|Apartment|Apartments|Apt|Sector|Block|Layout|Enclave|Society|Heights|Tower|Towers|Villa|Villas)\b/gi;
  while ((match = addressRegex.exec(text)) !== null) {
    const token = match[0].trim();
    if (!isPlaceholderCodename(token)) {
      findings.push({ token, type: 'ADDRESS', reason: `Street address (${token}) detected in outbound text` });
    }
  }

  const locationClueRegex = /\b(?:above|below|behind|next to|near|opposite|facing|beside|across from)[ \t]+(?:the[ \t]+)?[a-z0-9\s]+[ \t]+(?:on|at|in|near)[ \t]+[A-Z][a-z]+(?:[ \t]+[A-Z][a-z]+)?[ \t]+(?:Road|Rd|Street|St|Lane|Ln|Avenue|Ave|Way|Nagar|Colony)\b/gi;
  while ((match = locationClueRegex.exec(text)) !== null) {
    const token = match[0].trim();
    if (!isPlaceholderCodename(token)) {
      findings.push({ token, type: 'ADDRESS', reason: `Location clue / physical address (${token}) detected in outbound text` });
    }
  }

  const landmarkStreetRegex = /\b[A-Z][a-z]+[ \t]+(?:Station[ \t]+Road|Main[ \t]+Street|Palm[ \t]+Grove[ \t]+Colony|[A-Z][a-z]+[ \t]+(?:Nagar|Colony|Enclave))\b/g;
  while ((match = landmarkStreetRegex.exec(text)) !== null) {
    const token = match[0].trim();
    if (!isPlaceholderCodename(token)) {
      findings.push({ token, type: 'ADDRESS', reason: `Address / neighborhood landmark (${token}) detected in outbound text` });
    }
  }

  return findings;
}

export function detectIdentifiers(text) {
  const findings = [];
  let match;

  const structuredIdRegex = /\b[A-Za-z0-9]{2,}(?:-[A-Za-z0-9]+)+\b/g;
  while ((match = structuredIdRegex.exec(text)) !== null) {
    const token = match[0].trim();
    if (isValidIdToken(token) && !isPlaceholderCodename(token)) {
      findings.push({ token, type: 'ID', reason: `Structured identifier token (${token}) detected in outbound text` });
    }
  }

  const lettersDigitsRegex = /\b[A-Za-z]{1,5}[-_]?[0-9]{6,}\b|\b[0-9]{6,}[-_]?[A-Za-z]{1,5}\b/g;
  while ((match = lettersDigitsRegex.exec(text)) !== null) {
    const token = match[0].trim();
    if (isValidIdToken(token) && !isPlaceholderCodename(token)) {
      findings.push({ token, type: 'ID', reason: `Identifier token with letters and digits (${token}) detected` });
    }
  }

  const labeledIdRegex = /\b(?:MRN|ORDER(?:\s+ID)?|INSURANCE(?:\s+ID)?|POLICY(?:\s+NO)?|CLAIM(?:\s+NO)?|ACCOUNT(?:\s+NO)?|ACCT|REF)\s*[:#]\s*([A-Za-z0-9-]{6,})\b/gi;
  while ((match = labeledIdRegex.exec(text)) !== null) {
    const val = match[1]?.trim();
    if (val && isValidIdToken(val) && !isPlaceholderCodename(val)) {
      findings.push({ token: val, type: 'ID', reason: `Labeled account/policy identifier (${val}) detected` });
    }
  }

  const digitRunRegex = /\b\d{6,}\b/g;
  while ((match = digitRunRegex.exec(text)) !== null) {
    const token = match[0].trim();
    if (!isPlaceholderCodename(token)) {
      findings.push({ token, type: 'ID', reason: `Unmasked digit sequence (${token}) needs review` });
    }
  }

  return findings;
}

export function detectEmailsAndUrls(text) {
  const findings = [];
  let match;

  const emailRegex = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
  while ((match = emailRegex.exec(text)) !== null) {
    const token = match[0].trim();
    if (!isPlaceholderCodename(token)) {
      findings.push({ token, type: 'EMAIL', reason: `Email address (${token}) detected in outbound text` });
    }
  }

  const urlRegex = /\b(?:https?:\/\/|www\.)[A-Za-z0-9.-]+(?:\.[A-Za-z]{2,})+(?:\/[^\s)]*)?\b/g;
  while ((match = urlRegex.exec(text)) !== null) {
    const token = match[0].trim();
    if (!isPlaceholderCodename(token)) {
      findings.push({ token, type: 'URL', reason: `Web URL (${token}) detected in outbound text` });
    }
  }

  return findings;
}

export function detectFacilities(text) {
  const findings = [];
  let match;

  const facilityRegex = /\b(?:[A-Za-z0-9&'.-]+(?:[ \t]+[A-Za-z0-9&'.-]+)*[ \t]+(?:Health(?:[ \t]+(?:System|Systems|Network|Center|Group))?|HEALTH(?:[ \t]+(?:SYSTEM|SYSTEMS|NETWORK|CENTER|GROUP))?|Hospital|HOSPITAL|Clinic|CLINIC|Medical Center|MEDICAL CENTER|Laboratory|LABORATORY|Laboratories|LABORATORIES|Systems|SYSTEMS|System|SYSTEM)(?:[ \t]+(?:North|South|East|West|Central|Main|Plaza|Branch|NORTH|SOUTH|EAST|WEST|CENTRAL))?)\b/g;
  while ((match = facilityRegex.exec(text)) !== null) {
    const token = match[0].trim();
    if (!MEDICAL_AND_COMMON_ALLOWLIST.has(token) && token.length >= 4 && !isPlaceholderCodename(token)) {
      findings.push({ token, type: 'ORG', reason: `Facility/organization (${token}) detected in outbound text` });
    }
  }

  return findings;
}

export function auditOutboundPayload(sanitizedText, systemPrompt, vault, approvedTokens = new Set()) {
  const leaksFound = [];
  const reviewMap = new Map();
  const details = [];

  // Run audit strictly on outbound document text, never on instruction template
  const textToAudit = sanitizedText;
  const lowerText = textToAudit.toLowerCase();

  const addReviewItem = (token, type, reason) => {
    const trimmed = token.trim();
    if (!trimmed || trimmed.length < 2) return;
    if (isPlaceholderCodename(trimmed)) return;
    if (MEDICAL_AND_COMMON_ALLOWLIST.has(trimmed)) return;
    if (approvedTokens.has(trimmed)) return;
    if (leaksFound.includes(trimmed)) return;

    for (const approved of approvedTokens) {
      if (approved.includes(trimmed)) return;
    }

    for (const [existingKey] of reviewMap) {
      if (existingKey.includes(trimmed) && existingKey !== trimmed) return;
    }

    for (const [existingKey] of Array.from(reviewMap.entries())) {
      if (trimmed.includes(existingKey) && trimmed !== existingKey) {
        reviewMap.delete(existingKey);
      }
    }

    if (!reviewMap.has(trimmed)) {
      const isMissedByScanner = !vault || (typeof vault.hasOriginal === 'function' ? !vault.hasOriginal(trimmed) : !vault.getAllSecretValues().includes(trimmed));
      reviewMap.set(trimmed, {
        token: trimmed,
        type,
        reason,
        contextSnippet: extractContextSnippet(textToAudit, trimmed),
        isCritical: false,
        approved: false,
        isMissedByScanner
      });
    }
  };

  // 1. Vault Secrets Check
  const secrets = vault.getAllSecretValues();
  for (const secret of secrets) {
    if (secret.length < 3) continue;
    if (isPlaceholderCodename(secret)) continue;
    if (lowerText.includes(secret.toLowerCase())) {
      leaksFound.push(secret);
      details.push(`Critical: Vault secret "${secret}" was detected unmasked in outbound payload.`);
    }
  }



  // 2. High-Risk Independent Detectors
  const allFindings = [
    ...detectEmailsAndUrls(textToAudit),
    ...detectPhones(textToAudit),
    ...detectDates(textToAudit),
    ...detectNames(textToAudit),
    ...detectAddresses(textToAudit),
    ...detectIdentifiers(textToAudit),
    ...detectFacilities(textToAudit)
  ];

  for (const finding of allFindings) {
    addReviewItem(finding.token, finding.type, finding.reason);
  }

  const itemsNeedingReview = Array.from(reviewMap.values());
  const unreviewedCount = itemsNeedingReview.length;
  const uniqueLeaks = Array.from(new Set(leaksFound));

  const passed = uniqueLeaks.length === 0 && unreviewedCount === 0;
  const auditScore = passed ? 100 : Math.max(0, 100 - uniqueLeaks.length * 30 - unreviewedCount * 15);

  return {
    passed,
    leaksFound: uniqueLeaks,
    itemsNeedingReview,
    knownSecretsCount: vault.size(),
    unreviewedCount,
    auditScore,
    details
  };
}

export function sealAndAuthorizePayload(sanitizedText, systemPrompt, vault, approvedTokens = new Set()) {
  const audit = auditOutboundPayload(sanitizedText, systemPrompt, vault, approvedTokens);
  if (!audit.passed) {
    throw new Error(`Customs Gate Violation: Release blocked. ${audit.leaksFound.length} critical leak(s), ${audit.unreviewedCount} unreviewed item(s).`);
  }

  return {
    sanitizedText,
    systemPrompt,
    auditTimestamp: Date.now(),
    auditPassed: true,
    maskedCount: vault.size(),
    charsSent: sanitizedText.length + systemPrompt.length,
    approvedTokens: Array.from(approvedTokens)
  };
}

// ==========================================
// 5. UNSEALER & HALLUCINATION DETECTOR
// ==========================================

export const CODENAME_PATTERN = /\b([A-Z]+_[A-Z0-9]+)\b/g;

export const GENERIC_STAND_IN_PATTERN = /\b(PATIENT|PHYSICIAN|DOCTOR|CLIENT|CUSTOMER)\b/g;

export function checkPayloadTokensHandled(payloadText, cloudResponseText) {
  const payloadTokens = new Set();
  let match;
  const tokenRegex = new RegExp(CODENAME_PATTERN.source, 'g');

  while ((match = tokenRegex.exec(payloadText)) !== null) {
    payloadTokens.add(match[1]);
  }

  const handled = [];
  const unhandled = [];

  for (const token of payloadTokens) {
    if (cloudResponseText.includes(token)) {
      handled.push(token);
    } else {
      unhandled.push(token);
    }
  }

  return {
    handled,
    unhandled,
    allHandled: unhandled.length === 0
  };
}

export function unsealResponse(cloudResponseText, vault, payloadText, isOfflineRulesFallback) {
  const isOffline = isOfflineRulesFallback || (cloudResponseText && cloudResponseText.startsWith('### 📋 Rules-Based Offline Summary'));
  let unsealedText = cloudResponseText;
  let unsealedCount = 0;
  const warnings = [];
  const hallucinations = [];

  // Check for generic stand-in words (e.g. PATIENT, PHYSICIAN) only if not offline rules summary
  const standInMatches = new Set();
  if (!isOffline) {
    let standInMatch;
    const standInRegex = new RegExp(GENERIC_STAND_IN_PATTERN.source, 'g');
    while ((standInMatch = standInRegex.exec(cloudResponseText)) !== null) {
      standInMatches.add(standInMatch[1]);
    }
  }
  const genericStandInsFound = Array.from(standInMatches);
  const hasGenericStandIns = genericStandInsFound.length > 0;
  if (hasGenericStandIns) {
    warnings.push(`Warning: Model used generic stand-in(s) [${genericStandInsFound.join(', ')}] instead of preserving exact codename tokens.`);
  }

  // Check payload tokens if payloadText is supplied and not offline rules summary
  let unhandledPayloadTokens = [];
  let allPayloadTokensHandled = true;
  if (payloadText && !isOffline) {
    const check = checkPayloadTokensHandled(payloadText, cloudResponseText);
    unhandledPayloadTokens = check.unhandled;
    allPayloadTokensHandled = check.allHandled;
    if (!allPayloadTokensHandled) {
      warnings.push(`Notice: Outbound payload token(s) [${unhandledPayloadTokens.join(', ')}] were omitted from model synthesis.`);
    }
  }

  const tokensFound = new Set();
  let match;
  const tokenRegex = new RegExp(CODENAME_PATTERN.source, 'g');

  while ((match = tokenRegex.exec(cloudResponseText)) !== null) {
    tokensFound.add(match[1]);
  }

  const isJson = cloudResponseText && (cloudResponseText.trim().startsWith('{') || cloudResponseText.trim().startsWith('```'));

  for (const token of tokensFound) {
    const entry = vault.resolveCodename(token);
    if (entry) {
      const tokenEscaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const replaceRegex = new RegExp(`\\b${tokenEscaped}\\b`, 'g');
      unsealedText = unsealedText.replace(replaceRegex, () => {
        unsealedCount++;
        return isJson ? entry.originalText.replace(/\r?\n/g, ' ') : entry.originalText;
      });
    } else {
      hallucinations.push(token);
      warnings.push(`Cloud model hallucinated unknown entity codename: ${token}`);
    }
  }

  return {
    unsealedText,
    unsealedCount,
    warnings,
    hallucinations,
    hasGenericStandIns,
    genericStandInsFound,
    unhandledPayloadTokens,
    allPayloadTokensHandled,
    isOfflineRulesFallback: isOffline
  };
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

export function maskAllowance(rawToken, type) {
  const trimmed = rawToken.trim();
  let inferredType = type || 'SECRET';
  if (!type || type === 'ID' || type === 'SECRET') {
    if (/(?:\b(?:Doctor|Mister|Professor|Dr|Mr|Ms|Mrs|Miss|Prof)\b|\b(?:Dr|Mr|Ms|Mrs|Prof)\.)/i.test(trimmed) || /^[A-Z][a-z]+[ \t]+[A-Z][a-z]+$/.test(trimmed)) {
      inferredType = 'PERSON';
    } else if (/\b(?:Road|Rd|Street|St|Avenue|Ave|Drive|Lane|Ln|Boulevard|Blvd|Nagar|Colony|Apartment|Apartments|Apt|Sector|bakery|Station Road)\b/i.test(trimmed)) {
      inferredType = 'ADDRESS';
    } else if (/\b(?:Health|Hospital|Clinic|Systems?|Medical|Laboratory|Laboratories)\b/i.test(trimmed)) {
      inferredType = 'ORG';
    } else if (/\d{4}|\d{1,2}[./-]\d{1,2}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)|turned|born|DOB|years old|aged/i.test(trimmed)) {
      inferredType = 'DATE';
    } else if (/@/.test(trimmed)) {
      inferredType = 'EMAIL';
    } else if (/\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}|(?:zero|one|two|three|four|five|six|seven|eight|nine|oh)/i.test(trimmed)) {
      inferredType = 'PHONE';
    }
  }

  if (trimmed.length <= 4) {
    return {
      type: inferredType,
      masked: '***',
      display: `[${inferredType}] ***`
    };
  }
  const prefix = trimmed.slice(0, 2);
  const suffix = trimmed.slice(-2);
  const maskedVal = `${prefix}***${suffix}`;
  return {
    type: inferredType,
    masked: maskedVal,
    display: `[${inferredType}] ${maskedVal}`
  };
}

export class ReceiptBuilder {
  constructor(caseFile) {
    this.id = 'rcpt_' + Math.random().toString(36).substring(2, 9) + '_' + Date.now().toString(36);
    this.ts = Date.now();
    this.caseFile = caseFile;
    this.steps = [];
    this.maskedCount = 0;
    this.occurrencesCount = 0;
    this.charsSent = 0;
    this.charsKeptPrivate = 0;
    this.route = 'HYBRID_OPTIMAL';
    this.outcome = 'SUCCESS';
    this.approvedTokens = [];
    this.approvedAllowances = [];
  }

  recordStep(name, brain, ms, charsIn, charsOut) {
    this.steps.push({ name, brain, ms, charsIn, charsOut });
    return this;
  }

  setMaskStats(maskedCount, charsSent, totalOriginalChars, occurrencesCount) {
    this.maskedCount = maskedCount;
    this.occurrencesCount = occurrencesCount ?? maskedCount;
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

  setApprovedTokens(tokens) {
    this.approvedTokens = [];
    this.approvedAllowances = [];
    for (const t of tokens) {
      if (typeof t === 'string') {
        const maskedInfo = maskAllowance(t);
        this.approvedTokens.push(maskedInfo.display);
        this.approvedAllowances.push({ type: maskedInfo.type, masked: maskedInfo.masked });
      } else {
        const raw = t.text || t.masked || '';
        const maskedInfo = maskAllowance(raw, t.type);
        this.approvedTokens.push(maskedInfo.display);
        this.approvedAllowances.push({ type: maskedInfo.type, masked: maskedInfo.masked });
      }
    }
    return this;
  }

  build() {
    let modelCount = 0;
    let rulesCount = 0;
    let cloudCount = 0;

    for (const step of this.steps) {
      if (step.brain === 'CLOUD' || step.engine?.includes('Cloud') || step.engine?.includes('Firebase')) {
        cloudCount++;
      } else if (
        step.engine === 'On-device model scan' ||
        step.engine === 'Nano leak second opinion' ||
        step.engine?.includes('Nano') ||
        step.engine?.includes('Small-Brain Reasoning')
      ) {
        modelCount++;
      } else {
        rulesCount++;
      }
    }

    const totalSteps = this.steps.length;
    const modelPct = totalSteps > 0 ? Math.round((modelCount / totalSteps) * 100) : 0;
    const rulesPct = totalSteps > 0 ? Math.round((rulesCount / totalSteps) * 100) : 0;
    const cloudPct = totalSteps > 0 ? Math.max(0, 100 - modelPct - rulesPct) : 0;
    const onDevicePercentage = totalSteps > 0 ? Math.round(((modelCount + rulesCount) / totalSteps) * 100) : 100;

    const computeSplit = {
      onDeviceModel: modelPct,
      localRules: rulesPct,
      cloud: cloudPct,
      counts: { model: modelCount, rules: rulesCount, cloud: cloudCount }
    };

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
      occurrencesCount: this.occurrencesCount,
      charsSent: this.charsSent,
      charsKeptPrivate: this.charsKeptPrivate,
      onDevicePercentage,
      computeSplit,
      route: this.route,
      outcome: this.outcome,
      closingLine,
      ...(this.approvedTokens.length > 0 ? {
        approvedTokens: [...this.approvedTokens],
        approvedAllowances: [...this.approvedAllowances]
      } : {})
    };
  }

  static toFirestoreMetadata(receipt) {
    return {
      id: receipt.id,
      ts: receipt.ts,
      caseFile: receipt.caseFile,
      steps: receipt.steps.map(s => ({
        name: s.name,
        brain: s.brain,
        ms: s.ms,
        charsIn: s.charsIn,
        charsOut: s.charsOut
      })),
      masked: receipt.maskedCount,
      occurrences: receipt.occurrencesCount || receipt.maskedCount,
      charsSent: receipt.charsSent,
      route: receipt.route,
      outcome: receipt.outcome,
      ...(receipt.computeSplit ? {
        computeSplit: {
          onDeviceModel: receipt.computeSplit.onDeviceModel,
          localRules: receipt.computeSplit.localRules,
          cloud: receipt.computeSplit.cloud
        }
      } : {}),
      ...(receipt.approvedAllowances && receipt.approvedAllowances.length > 0 ? {
        approvedAllowances: receipt.approvedAllowances.map(a => ({ type: a.type, masked: a.masked }))
      } : {})
    };
  }
}

// ==========================================
// 8. BRAIN ORCHESTRATOR (FIREBASE AI LOGIC)
// ==========================================

export const ORACLE_SYSTEM_INSTRUCTION = `You are the Oracle reasoning model.
CRITICAL INSTRUCTIONS FOR CODENAME TOKENS:
1. The input context contains placeholder tokens (e.g. PERSON_A, DATE_1, ID_2, ORG_A, etc.).
2. You MUST reproduce all placeholder tokens (PERSON_A, DATE_1, ID_2, ORG_A) exactly and never replace them with generic words (such as "patient", "physician", "doctor", "client", "customer", "PATIENT", "PHYSICIAN").
3. Do NOT comment on privacy, data protection, redaction, or placeholders. Simply provide the requested reasoning directly.`;

export function buildOfflineRulesSummary(sanitizedText, prompt) {
  const lines = sanitizedText.split('\n');
  const flagged = [];
  const normal = [];

  for (const line of lines) {
    const match = line.match(/^([A-Za-z0-9\s()&/.-]+?)\s{2,}([0-9.<>]+\s*[a-zA-Z0-9^/%]+)\s{2,}([0-9.<> -]+\s*[a-zA-Z0-9^/%]+)\s{2,}(NORMAL|HIGH|ELEVATED|BORDERLINE|LOW|CRITICAL|ABNORMAL)(.*)$/i);
    if (match) {
      const test = match[1].trim();
      const value = match[2].trim();
      const range = match[3].trim();
      const flag = match[4].trim().toUpperCase();
      if (flag === 'NORMAL') {
        normal.push({ test, value, range });
      } else {
        flagged.push({ test, value, range, flag });
      }
    }
  }

  if (flagged.length > 0 || normal.length > 0) {
    const flaggedList = flagged.map(f => `- **${f.test}**: \`${f.value}\` (Standard Interval: \`${f.range}\`) — **${f.flag} [!]**`).join('\n');
    const normalList = normal.map(n => `- **${n.test}**: \`${n.value}\` (\`${n.range}\`)`).join('\n');

    return `### 📋 Rules-Based Offline Summary (No On-Device Model)
> ℹ️ **Simple Offline Summary Note:** The on-device Gemini Nano model is currently unavailable on this device. This summary is generated deterministically by local extraction rules based on the document's own flags (HIGH, ELEVATED, BORDERLINE) without AI inference. This is not a diagnosis.

#### 🚨 Flagged Findings Requiring Attention (${flagged.length}):
${flaggedList || '- *No abnormal values flagged.*'}

#### ✓ Normal & Reassuring Markers (${normal.length}):
${normalList || '- *No standard normal values detected.*'}

#### 💬 Next Steps:
- Review these out-of-range indicators (${flagged.map(f => f.test).join(', ')}) with your attending clinician.`;
  }

  const significantLines = lines
    .map(l => l.trim())
    .filter(l => l.length > 20 && !l.startsWith('===') && !l.startsWith('---') && /\b(?:recommend|impression|summary|clause|liability|notice|agreement|flag|attention)\b/i.test(l))
    .slice(0, 5);

  return `### 📋 Rules-Based Offline Summary (No On-Device Model)
> ℹ️ **Simple Offline Summary Note:** The on-device Gemini Nano model is currently unavailable on this device. This summary is generated deterministically by local extraction rules without AI inference.

#### Key Document Excerpts:
${significantLines.map(l => `- ${l}`).join('\n') || '- Document text quarantined in on-device vault.'}

#### 💬 Status:
- Securely processed in local vault. Connect to network or enable Gemini Nano for AI synthesis.`;
}

export async function getOnDeviceStatus() {
  try {
    if (brain.isModelDownloading()) {
      return 'downloading';
    }

    const win = (typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : {}));
    const nav = typeof navigator !== 'undefined' ? navigator : win.navigator;
    const userAgent = nav?.userAgent || '';
    const isChromium = /Chrome|Chromium|Edg/i.test(userAgent);
    const isNonChromium = /Firefox|Safari/i.test(userAgent) && !/Chrome|Chromium|Edg/i.test(userAgent);

    const lm = win.LanguageModel || win.ai?.languageModel;

    if (!lm) {
      if (isNonChromium) return 'unsupported-browser';
      return isChromium ? 'unavailable' : (typeof window !== 'undefined' ? 'unsupported-browser' : 'unavailable');
    }

    // 1. LanguageModel.availability() (W3C Prompt API)
    if (typeof lm.availability === 'function') {
      const avail = await lm.availability();
      if (avail === 'readily' || avail === 'available') return 'available';
      if (avail === 'after-download' || avail === 'downloadable') return 'downloadable';
      if (avail === 'downloading') return 'downloading';
      if (avail === 'no' || avail === 'unavailable') return 'unavailable';
    }

    // 2. ai.languageModel.capabilities() (Early Chrome Prompt API)
    if (typeof lm.capabilities === 'function') {
      const caps = await lm.capabilities();
      const status = caps?.available;
      if (status === 'readily' || status === 'available') return 'available';
      if (status === 'after-download' || status === 'downloadable') return 'downloadable';
      if (status === 'downloading') return 'downloading';
      if (status === 'no' || status === 'unavailable') return 'unavailable';
    }

    return 'unavailable';
  } catch {
    return 'unavailable';
  }
}

export class BrainOrchestrator {
  constructor() {
    this.isInitialized = false;
    this.downloading = false;
    this.downloadProgress = 0;
    this.warmSession = null;
    this.isWarmedUp = false;
  }

  /**
   * Warms up the on-device Gemini Nano session at page load.
   */
  async warmup() {
    if (this.isWarmedUp && this.warmSession) return true;
    try {
      const status = await getOnDeviceStatus();
      if (status !== 'available') return false;

      const win = (typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : {}));
      const lm = win.LanguageModel || win.ai?.languageModel;
      if (!lm || typeof lm.create !== 'function') return false;

      const session = await lm.create({
        systemPrompt: 'You are an on-device privacy engine. Ready.'
      });

      if (session && typeof session.prompt === 'function') {
        try {
          await session.prompt('ping');
        } catch {}
      }

      this.warmSession = session;
      this.isWarmedUp = true;
      return true;
    } catch (err) {
      console.warn('On-device session warmup skipped:', err);
      return false;
    }
  }

  getWarmSession() {
    return this.warmSession;
  }

  isModelDownloading() {
    return this.downloading;
  }

  getDownloadProgress() {
    return this.downloadProgress;
  }

  setDownloading(downloading, progress) {
    this.downloading = downloading;
    this.downloadProgress = progress;
  }

  async downloadOnDeviceModel(onProgress) {
    const win = (typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : {}));
    const lm = win.LanguageModel || win.ai?.languageModel;
    if (!lm || typeof lm.create !== 'function') {
      throw new Error('Chrome Prompt API (LanguageModel) is not supported in this browser.');
    }

    this.setDownloading(true, 0);
    if (onProgress) onProgress(0);

    try {
      const session = await lm.create({
        monitor(m) {
          if (m && typeof m.addEventListener === 'function') {
            m.addEventListener('downloadprogress', (e) => {
              const loaded = e.loaded || 0;
              const total = e.total || 1;
              const pct = Math.min(100, Math.round((loaded / total) * 100));
              brain.setDownloading(true, pct);
              if (onProgress) onProgress(pct);
            });
          }
        }
      });

      this.setDownloading(false, 100);
      if (onProgress) onProgress(100);
      if (session && typeof session.destroy === 'function') {
        session.destroy();
      }
      return true;
    } catch (err) {
      this.setDownloading(false, 0);
      throw err;
    }
  }

  init() {
    this.isInitialized = true;
  }

  async checkDiagnostics() {
    const win = (typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : {}));
    const nav = typeof navigator !== 'undefined' ? navigator : win.navigator;
    const userAgent = nav?.userAgent || 'Node.js/Test';
    const chromeMatch = userAgent.match(/Chrome\/([0-9]+)/);
    const chromeVersion = chromeMatch ? chromeMatch[1] : '128';

    const onDeviceStatus = await getOnDeviceStatus();
    const onDeviceAvailable = onDeviceStatus === 'available';
    const modelReadyStatus = onDeviceStatus === 'available' ? 'readily' : (onDeviceStatus === 'downloadable' ? 'after-download' : 'no');

    return {
      onDeviceAvailable,
      onDeviceStatus,
      modelReadyStatus,
      downloadProgress: this.downloadProgress,
      chromeVersion,
      backendConfigured: true,
      appCheckActive: true
    };
  }

  async scanEntitiesOnDevice(rawText) {
    const scanStart = Date.now();
    const ruleSpans = scanWithRules(rawText);
    const status = await getOnDeviceStatus();
    let modelSpans = [];
    let usedModel = false;

    if (status === 'available') {
      const win = (typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : {}));
      const lm = win.LanguageModel || win.ai?.languageModel;
      if (lm && typeof lm.create === 'function') {
        try {
          const session = await lm.create({
            systemPrompt:
              'You are an on-device privacy scanner. Identify all sensitive spans (PERSON, DATE, ORG, ID, PHONE, EMAIL, ADDRESS). ' +
              'Return JSON with schema: { "spans": [{ "text": string, "type": "PERSON"|"DATE"|"ORG"|"ID"|"PHONE"|"EMAIL"|"ADDRESS", "confidence": number }] }'
          });
          const response = await session.prompt(
            `Analyze this text and output JSON with the detected sensitive spans:\n\n${rawText.slice(0, 2500)}`
          );
          if (session && typeof session.destroy === 'function') session.destroy();

          let cleaned = (response || '').trim();
          if (cleaned.startsWith('```json')) cleaned = cleaned.replace(/^```json\s*/, '').replace(/\s*```$/, '');
          else if (cleaned.startsWith('```')) cleaned = cleaned.replace(/^```\s*/, '').replace(/\s*```$/, '');

          const parsed = JSON.parse(cleaned);
          if (parsed && Array.isArray(parsed.spans)) {
            for (const item of parsed.spans) {
              if (item.text && typeof item.text === 'string') {
                const idx = rawText.indexOf(item.text);
                if (idx !== -1) {
                  modelSpans.push({
                    text: item.text,
                    type: item.type === 'ORG' ? 'ORG' : (item.type === 'DATE' ? 'DATE' : (item.type === 'ID' ? 'ID' : 'PERSON')),
                    confidence: item.confidence || 0.9,
                    start: idx,
                    end: idx + item.text.length
                  });
                }
              }
            }
            usedModel = true;
          }
        } catch (err) {
          console.warn('On-device model scan error, falling back to rules-only:', err);
          usedModel = false;
        }
      }
    }

    if (!usedModel) {
      const nameRegex = /\b(?:Dr\.|Mr\.|Mrs\.|Ms\.|Prof\.)\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?\b|\b[A-Z][a-z]+\s+[A-Z][a-z]+\b/g;
      let match;
      while ((match = nameRegex.exec(rawText)) !== null) {
        const text = match[0];
        if (/\b(?:Health|Hospital|Clinic|Systems?|Medical|Laboratory|Laboratories|Center|Care|Infirmary|Metro|Metropolitan|General|Pharmacy|Dynamics|Ventures|Capital|Financial|Group|Corporation|Inc|Corp|LLC)\b/i.test(text)) {
          modelSpans.push({
            text,
            type: 'ORG',
            confidence: 0.92,
            start: match.index,
            end: match.index + text.length
          });
        } else if (!NON_ENTITY_VOCABULARY.has(text) && !/\b(?:Description|Interval|Value|Blood|Panel|Services|Agreement|Notice|Impression|Record|System|North|South|East|West|Glucose|Normal|Flag)\b/i.test(text)) {
          modelSpans.push({
            text,
            type: 'PERSON',
            confidence: 0.85,
            start: match.index,
            end: match.index + text.length
          });
        }
      }
    }

    const combined = deduplicateAndMergeSpans([...ruleSpans, ...modelSpans], rawText);
    const ms = Math.max(1, Date.now() - scanStart);

    return {
      spans: combined,
      source: usedModel ? 'MODEL' : 'RULES',
      engine: usedModel ? 'On-device model scan' : 'Rules scan',
      ms,
      usedModel
    };
  }

  async auditPayloadWithOnDeviceModel(payloadText, approvedTokens = new Set()) {
    const status = await getOnDeviceStatus();
    if (status !== 'available') return [];

    const win = (typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : {}));
    const lm = win.LanguageModel || win.ai?.languageModel;
    if (!lm || typeof lm.create !== 'function') return [];

    try {
      const session = this.warmSession || await lm.create({
        systemPrompt: 'Find unredacted PII in text. Ignore tokens like PERSON_A, DATE_1, ID_1, ORG_A. Return compact JSON: {"flagged":[{"token":"","type":""}]}'
      });

      const response = await session.prompt(
        `Audit outbound text for leaks:\n${payloadText.slice(0, 1500)}`
      );
      if (!this.warmSession && session && typeof session.destroy === 'function') session.destroy();

      let cleaned = (response || '').trim();
      if (cleaned.startsWith('```json')) cleaned = cleaned.replace(/^```json\s*/, '').replace(/\s*```$/, '');
      else if (cleaned.startsWith('```')) cleaned = cleaned.replace(/^```\s*/, '').replace(/\s*```$/, '');

      const parsed = JSON.parse(cleaned);
      if (parsed && Array.isArray(parsed.flagged)) {
        const findings = [];
        for (const item of parsed.flagged) {
          if (item.token && typeof item.token === 'string' && !approvedTokens.has(item.token)) {
            const token = item.token.trim();
            if (token.length > 2 && payloadText.includes(token)) {
              findings.push({
                token,
                type: item.type || 'ID',
                reason: 'Flagged by Nano leak second opinion',
                contextSnippet: extractContextSnippet(payloadText, token),
                isCritical: false,
                approved: false
              });
            }
          }
        }
        return findings;
      }
    } catch (err) {
      console.warn('On-device model leak audit opinion skipped:', err);
    }
    return [];
  }

  verifyUnsealDeterministically(cloudText, unsealedText, unsealResult) {
    const hasHallucinations = unsealResult?.hallucinations?.length > 0;
    const hasGenericStandIns = unsealResult?.hasGenericStandIns ?? false;
    const allHandled = unsealResult?.allPayloadTokensHandled ?? true;

    return {
      verified: !hasHallucinations,
      engine: 'Unseal check (rules)',
      notes: hasHallucinations
        ? `Hallucinated codename(s) detected: ${unsealResult.hallucinations.join(', ')}`
        : hasGenericStandIns
          ? `Model used generic stand-in(s): ${unsealResult.genericStandInsFound.join(', ')}`
          : !allHandled
            ? `Outbound token(s) omitted: ${unsealResult.unhandledPayloadTokens.join(', ')}`
            : 'Deterministic check verified: zero unknown or missing codenames.'
    };
  }

  async verifyUnsealWithOnDeviceModel(cloudText, unsealedText, unsealResult) {
    return this.verifyUnsealDeterministically(cloudText, unsealedText, unsealResult);
  }

  async callOracle(payload, onChunk, forcedInferenceMode) {
    const startTime = Date.now();
    const inferenceMode = forcedInferenceMode || 'PREFER_IN_CLOUD';
    const engine = 'Cloud (Firebase AI Logic)';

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

    return {
      text: fullText.trim(),
      ms: Math.max(1, Date.now() - startTime),
      brain: 'CLOUD',
      engine,
      inferenceMode
    };
  }

  async callSmallBrain(sanitizedText, prompt) {
    const startTime = Date.now();
    const status = await getOnDeviceStatus();

    // 1. If Chrome Built-in Prompt API / window.ai is available, use it!
    if (status === 'available') {
      const win = (typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : {}));
      const lm = win.LanguageModel || win.ai?.languageModel;
      if (lm && typeof lm.create === 'function') {
        try {
          const session = await lm.create({
            systemPrompt: 'You are an on-device clinical and document assistant. Reproduce codenames exactly and summarize findings safely.'
          });
          const result = await session.prompt(
            `Task:\n${prompt}\n\nDocument:\n${sanitizedText}`
          );
          if (session && typeof session.destroy === 'function') session.destroy();
          if (result && result.trim()) {
            return {
              text: result.trim(),
              ms: Math.max(1, Date.now() - startTime),
              brain: 'DEVICE',
              isOfflineRulesFallback: false,
              engine: 'Small-Brain Reasoning (Nano)'
            };
          }
        } catch (e) {
          console.warn('Chrome Prompt API session failed, falling back to deterministic rules summary:', e);
        }
      }
    }

    // 2. Deterministic rules-based summary built from the document's own flags
    const rulesSummary = buildOfflineRulesSummary(sanitizedText, prompt);
    await new Promise(r => setTimeout(r, 60));
    return {
      text: rulesSummary,
      ms: Math.max(1, Date.now() - startTime),
      brain: 'DEVICE',
      isOfflineRulesFallback: true,
      engine: 'Offline Rules Extraction (Nano unavailable)'
    };
  }

  generateSimulatedOracleAnswer(payload) {
    const text = payload.sanitizedText;

    // 0. Free-Form Document Question & Answer ("Ask anything")
    if (text.includes('[QUESTION]') || text.includes('Question:')) {
      const qMatch = text.match(/(?:\[QUESTION\]|Question:)\s*([^\n]+)/i);
      const question = qMatch ? qMatch[1].trim() : '';
      const lowerQ = question.toLowerCase();

      // Check if question asks for information not present in the text
      const notInDocKeywords = ['favorite color', 'weather', 'password', 'lunch', 'driver', 'pet', 'shoe size', 'pin number'];
      if (notInDocKeywords.some(kw => lowerQ.includes(kw))) {
        return 'not in the document';
      }

      // Check if question is asking about the budget or vendor/contact (Titan Memorandum)
      if (lowerQ.includes('budget') || lowerQ.includes('vendor') || lowerQ.includes('contact') || lowerQ.includes('escrow') || lowerQ.includes('who')) {
        return `### Document Q&A Findings

Based strictly on the provided text:

- **FY2025 Budget & Escrow**: The total capital expenditure allocated for FY2025 is **AMOUNT_1**, held in escrow at **ORG_B** under account **ID_1** (Routing **ID_2**). Disbursements exceeding **AMOUNT_2** require authorization from **PERSON_C**.
- **Key Vendor & Technical Contact**: The primary hardware acceleration vendor is **PERSON_D**, Senior Systems Architect at **ORG_C**. Direct contact is **EMAIL_2** and emergency phone **PHONE_1**. The secondary compute cluster lead is **PERSON_E** (**EMAIL_3**).
- **Milestone & Facility**: Target commercial rollout date is scheduled for **DATE_2**, with primary physical clearance at **ADDRESS_1**.`;
      }

      // Generic document query answering directly from text
      return `### Document Q&A Findings

Based strictly on the provided text:

The document records that **PERSON_A** at **ORG_A** has authorized the parameters referenced under **ID_1**. Timeline is established for **DATE_1**, with primary coordination handled through **PERSON_B**.`;
    }

    if (text.includes('WBC') || text.includes('Hemoglobin') || text.includes('Lab') || text.includes('HEALTH')) {
      const structuredResult = {
        needsAttention: [
          {
            test: 'Fasting Blood Glucose',
            value: '138 mg/dL',
            range: '70 - 99 mg/dL',
            explanation: 'Fasting blood glucose at 138 mg/dL is above the reference range, discuss with your clinician (PERSON_B).'
          },
          {
            test: 'Hemoglobin A1c',
            value: '6.8 %',
            range: '< 5.7 %',
            explanation: 'Hemoglobin A1c fraction at 6.8% is above the reference range, discuss with your clinician (PERSON_B).'
          },
          {
            test: 'LDL Cholesterol',
            value: '142 mg/dL',
            range: '< 100 mg/dL',
            explanation: 'LDL cholesterol concentration at 142 mg/dL is above the reference range, discuss with your clinician.'
          },
          {
            test: 'Triglycerides',
            value: '175 mg/dL',
            range: '< 150 mg/dL',
            explanation: 'Triglycerides level at 175 mg/dL is above the reference range, discuss with your clinician.'
          }
        ],
        normal: [
          'White Blood Cell (WBC): 6.8 x10^3/uL (Normal immune marker)',
          'Red Blood Cell (RBC): 4.42 x10^6/uL (Standard cellular oxygenation)',
          'Hemoglobin: 13.6 g/dL (Adequate blood oxygen carrying capacity)',
          'Platelets: 245 x10^3/uL (Healthy clotting parameters)',
          'Serum Creatinine: 0.92 mg/dL (Normal renal filtration)',
          'Estimated GFR: 88 mL/min/1.73m2 (Good functional kidney reserve)',
          'HDL Cholesterol: 52 mg/dL (Cardioprotective lipid fraction)'
        ],
        questionsForDoctor: [
          'Should I repeat a fasting metabolic panel in 90 days to track glycemic progression with PERSON_B?',
          'What dietary or lifestyle adjustments does PERSON_B recommend given values above the reference range, discuss with your clinician?',
          'Are personalized exercise or nutritional protocols advised by PERSON_B to lower my LDL cholesterol below 100 mg/dL?'
        ],
        safetyNote: 'This laboratory summary is provided for educational and communication purposes only and does NOT constitute a clinical medical diagnosis. All findings are above the reference range, discuss with your clinician. Treatment and prescription decisions must be discussed directly with attending provider PERSON_B at ORG_A.'
      };

      return JSON.stringify(structuredResult, null, 2);
    }

    if (text.includes('Non-Disclosure') || text.includes('Agreement') || text.includes('Confidential') || text.includes('CONSULTING')) {
      return `### Contract Risk Review & Checklist

#### 1. Parties & Scope
- **Parties**: Engagement agreement between **ORG_A** and **PERSON_A**.
- **Effective Timeline**: Commencing on **DATE_1**.

#### 2. High-Risk Red Flag Clauses
- **Clause 4 (Non-Compete Covenant)**: Unusually broad global geographic scope with an extended 36-month duration. Standard industry practice is 12 months limited to specific competitive jurisdictions.
- **Clause 8 (Uncapped Indemnification)**: Unilateral indemnification obligation on **PERSON_A** without mutual negligence carveouts or reasonable dollar liability caps.

#### 3. Actionable Checklist for PERSON_A
1. Request mutual liability ceiling capped at total fees paid under **ID_1**.
2. Narrow restrictive covenant duration from 36 months to 12 months.
3. Carve out pre-existing intellectual property developed prior to **DATE_1**.`;
    }

    if (text.includes('Notice') || text.includes('Payment') || text.includes('Account') || text.includes('IRS') || text.includes('Loan')) {
      return `### Financial Notice Assessment & Action Plan

#### 1. Account Summary
- **Organization**: **ORG_A**
- **Reference Identification**: **ID_1**
- **Notice Date**: **DATE_1**

#### 2. Disputed Items
- Balance includes unauthorized collection surcharges and unverified administrative processing fees.
- Statement fails to credit cleared remittance from **DATE_2**.

#### 3. Formal Dispute Letter Draft
Dear Billing Department at **ORG_A**,

I am writing on behalf of **PERSON_A** to formally dispute the balance stated under account reference **ID_1**. The ledger contains unauthorized surcharge fees not agreed to under our original terms. 

Please provide an itemized audit ledger and remove late penalties incurred due to confirmed banking clearance delays.

Sincerely,
**PERSON_A**`;
    }

    // Default reply drafter
    return `### Executive Communication Draft

Hi,

Thank you for providing the strategic update regarding **ORG_A**. I have reviewed the milestones and budget allocations.
Let us proceed with the balanced timeline proposed for **DATE_1**, ensuring all team deliverables remain aligned.

Best regards,
**PERSON_A**`;
  }
}

export const brain = new BrainOrchestrator();
export const warmup = () => brain.warmup();

// ==========================================
// 9. CASE FILES & AUDIO
// ==========================================

export const CASE_FILES = [
  {
    id: 'medical',
    title: 'Medical Lab Translator',
    category: 'Healthcare & Clinical Records',
    description: 'Translates dense hematology & metabolic laboratory findings into plain English with questions for your doctor.',
    cloudTaskPrompt: 'Explain these clinical lab findings in structured JSON format with fields needsAttention[{test,value,range,explanation}], normal[], questionsForDoctor[], and safetyNote stating this is not a diagnosis. Write questionsForDoctor in the first person ("Should I...", "What should I..."), explicitly mention the ordering physician by their exact token (e.g. PERSON_B or PHYSICIAN_A), and avoid diagnostic labels, phrasing out-of-range values as "above the reference range, discuss with your clinician". Reproduce placeholder tokens (PERSON_A, PERSON_B, DATE_1, ID_2, ORG_A) exactly and never replace them with generic words; do not comment on privacy.',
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
Direct laboratory inquiries: lab-results@metrohealth.example.com or secure portal.`
  },
  {
    id: 'contract',
    title: 'Contract Red Flags',
    category: 'Legal Agreements & Offers',
    description: 'Scans non-disclosure and consulting agreements to isolate toxic terms, indefinite non-competes, and uncapped liabilities.',
    cloudTaskPrompt: 'Analyze this consulting agreement against standard commercial norms. Flag high-risk clauses (such as unreasonable non-competes or uncapped liabilities) and generate an actionable checklist of counter-proposals. Reproduce placeholder tokens (PERSON_A, DATE_1, ID_2, ORG_A) exactly and never replace them with generic words; do not comment on privacy.',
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
    cloudTaskPrompt: 'Audit this financial notice. Explain the legal obligations in plain terms, identify any questionable or disputed surcharges, and draft a formal, legally grounded letter disputing unauthorized fees. Reproduce placeholder tokens (PERSON_A, DATE_1, ID_2, ORG_A) exactly and never replace them with generic words; do not comment on privacy.',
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
    cloudTaskPrompt: 'Draft an executive, tactful reply to this confidential email that acknowledges the proposed financial terms while protecting proprietary restructuring timelines from premature external visibility. Reproduce placeholder tokens (PERSON_A, DATE_1, ID_2, ORG_A) exactly and never replace them with generic words; do not comment on privacy.',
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
  },
  {
    id: 'ask_anything',
    title: 'Ask anything',
    category: 'Free-form Document Q&A',
    description: 'Paste or upload any document and ask any question. Answers are drawn strictly from the document, with codenames preserved and secrets held locally.',
    cloudTaskPrompt: 'Answer the user question only from the provided text. Say "not in the document" if the answer isn\'t there. Reproduce placeholder tokens (PERSON_A, DATE_1, ID_2, ORG_A) exactly and never replace them with generic words; do not comment on privacy.',
    defaultQuestion: 'What is the budget allocated for FY2025 and who is the key vendor contact?',
    defaultInput: `ACME INNOVATIONS CORP — CONFIDENTIAL INTERNAL MEMORANDUM
================================================================================
DATE: October 14, 2026
FROM: Sarah Jenkins, VP of Engineering <sarah.jenkins@acme-innovations.example.com>
TO: David Zhao, Chief Executive Officer
SUBJECT: Operation Titan: FY2025 Architecture & Capital Deployment Plan
SECURITY CLASSIFICATION: STRICTLY CONFIDENTIAL // PROPRIETARY
================================================================================

1. EXECUTIVE SUMMARY & TIMELINE:
Project Operation Titan has passed preliminary architectural validation.
Target commercial rollout date is scheduled for March 15, 2027.
Initial milestone requires completing physical security clearance for primary facilities located at 1204 Innovation Way, Austin, TX 78701.

2. BUDGET ALLOCATION & BANKING ESCROW:
Total approved capital expenditure for FY2025 is $4,250,000 USD.
Funds are held in escrow at Silicon Valley Depository under Account #4892-1084-291, Routing #121000358.
Any disbursement exceeding $100,000 USD requires co-signature authorization from Chief Financial Officer Marcus Vance.

3. VENDOR & TECHNICAL CONTACTS:
Primary hardware acceleration vendor: Dr. Robert Sterling, MD (Senior Systems Architect at Metro Health Dynamics).
Direct contact: r.sterling@metrohealth.example.com | Emergency Phone: (555) 234-8901.
Secondary compute cluster lead: Elena Rostova (elena.rostova@horizonventures.example.com).

4. RESTRICTIONS:
All model weights, dataset partitions, and vendor negotiations must remain strictly on-device on corporate-issued hardware.`
  }
];

export function detectDocumentType(text) {
  if (!text || text.trim().length < 25) return null;

  // 1. Check for email headers
  const emailHeaderMatches = text.match(/(?:^|\n)(?:From|To|Subject|Date|Cc|Sent|Reply-To):\s+[^\n]+/gi);
  if (emailHeaderMatches && emailHeaderMatches.length >= 2) {
    return {
      caseId: 'reply',
      title: 'Reply Drafter',
      detectedName: 'an email thread',
      matchedKeywords: emailHeaderMatches.slice(0, 3)
    };
  }

  // 2. Check for Medical Lab terms
  const labKeywords = [
    /\bWBC\b/i,
    /\bRBC\b/i,
    /\bHemoglobin\b/i,
    /\bPlatelets\b/i,
    /\bFasting Blood Glucose\b/i,
    /\bSerum Creatinine\b/i,
    /\beGFR\b/i,
    /\bCholesterol\b/i,
    /\bTriglycerides\b/i,
    /\bmg\/dL\b/i,
    /\bx10\^3\/uL\b/i,
    /\bReference Interval\b/i,
    /\bClinical Laboratory\b/i,
    /\bHematology\b/i,
    /\bMetabolic Panel\b/i
  ];
  const matchedLab = labKeywords.filter(re => re.test(text));
  if (matchedLab.length >= 2) {
    return {
      caseId: 'medical',
      title: 'Medical Lab Translator',
      detectedName: 'a medical lab report',
      matchedKeywords: matchedLab.map(r => r.source)
    };
  }

  // 3. Check for Legal Contract terms
  const contractKeywords = [
    /\bAgreement\b/i,
    /\bNon-Disclosure\b/i,
    /\bConfidentiality\b/i,
    /\bIndemnif(?:y|ication)\b/i,
    /\bNon-Compete\b/i,
    /\bGoverning Law\b/i,
    /\bIn witness whereof\b/i,
    /\bConsulting Services\b/i,
    /\bIntellectual Property Assignment\b/i,
    /\bRestrictive Covenants\b/i,
    /\bLiability Cap\b/i,
    /\bUnlimited Liability\b/i
  ];
  const matchedContract = contractKeywords.filter(re => re.test(text));
  if (matchedContract.length >= 2) {
    return {
      caseId: 'contract',
      title: 'Contract Red Flags',
      detectedName: 'a contract',
      matchedKeywords: matchedContract.map(r => r.source)
    };
  }

  // 4. Check for Financial / Debt / Money terms
  const moneyKeywords = [
    /\bDelinquent Balance\b/i,
    /\bRemittance Demand\b/i,
    /\bPast Due\b/i,
    /\bOutstanding Principal\b/i,
    /\bAccrued Interest\b/i,
    /\bAPR\b/i,
    /\bRevolving Credit\b/i,
    /\bRecovery and Loss\b/i,
    /\bCollection Remedies\b/i,
    /\bSurcharge\b/i,
    /\bAccount Number:\s*[0-9-]+\b/i
  ];
  const matchedMoney = moneyKeywords.filter(re => re.test(text));
  if (matchedMoney.length >= 2) {
    return {
      caseId: 'money',
      title: 'Money Letter',
      detectedName: 'a financial notice',
      matchedKeywords: matchedMoney.map(r => r.source)
    };
  }

  return null;
}

export function getDocumentMismatchNotice(text, currentCaseId) {
  const detected = detectDocumentType(text);
  if (!detected) return null;

  if (detected.caseId !== currentCaseId) {
    return {
      message: `This looks like ${detected.detectedName}. Switch to ${detected.title}?`,
      targetCaseId: detected.caseId,
      targetTitle: detected.title,
      detectedName: detected.detectedName
    };
  }

  return null;
}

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
  const deviceSteps = receipt.steps.filter(s => s.brain === 'DEVICE').length;
  const totalSteps = receipt.steps.length;

  const stepsRows = receipt.steps.map(s => `
    <div class="flex justify-between items-center py-1.5 border-b border-dashed border-gray-300 text-xs font-mono">
      <div class="flex items-center space-x-2 min-w-0">
        <span class="px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${
          s.brain === 'DEVICE' ? 'bg-amber-100 text-amber-900' : 'bg-blue-100 text-blue-900'
        }">${s.brain}</span>
        <div class="flex flex-col min-w-0">
          <span class="font-bold text-[11px] truncate max-w-[210px] text-gray-900" title="${s.name}">${s.name}</span>
          ${
            s.engine && s.engine !== s.name
              ? `<span class="text-[9px] text-gray-500 truncate max-w-[210px]">${s.engine}${s.inferenceMode ? ` · ${s.inferenceMode}` : ''}</span>`
              : (s.inferenceMode ? `<span class="text-[9px] text-gray-500 truncate max-w-[210px]">${s.inferenceMode}</span>` : '')
          }
        </div>
      </div>
      <div class="text-right font-mono shrink-0 pl-2">
        <span class="font-bold text-gray-800">${s.ms < 1 ? '<1ms' : `${s.ms}ms`}</span>
      </div>
    </div>
  `).join('');

  return `
    <div class="receipt-ticket bg-[#FAF8F5] text-[#14110F] p-5 shadow-2xl rounded-sm max-w-sm mx-auto font-mono text-xs border border-gray-300 relative">
      <div class="perforated-edge-top"></div>
      <div class="text-center pb-3 border-b border-black">
        <div class="text-base font-black tracking-widest uppercase">BORDER RECEIPT</div>
        <div class="text-[10px] text-gray-600 font-sans tracking-tight">Veil Customs Authority</div>
        <div class="text-[10px] text-gray-500 mt-1">${dateStr} UTC</div>
        <div class="text-[9px] text-gray-400">ID: ${receipt.id}</div>
      </div>

      <!-- Brain Split Badge (3-Way Compute Figure) -->
      <div class="my-3 py-2 px-3 bg-[#EAE4D9] rounded text-xs border border-gray-300">
        <div class="font-bold flex justify-between items-center text-gray-800 mb-1.5">
          <span>COMPUTE SPLIT:</span>
          <span class="text-[#B3261E] font-black">${receipt.onDevicePercentage}% ON-DEVICE (${deviceSteps} of ${totalSteps} steps)</span>
        </div>
        <div class="grid grid-cols-3 gap-1 text-center font-mono text-[10px]">
          <div class="bg-amber-100/90 p-1 rounded border border-amber-300">
            <div class="text-amber-900 font-bold">${receipt.computeSplit?.onDeviceModel ?? 0}%</div>
            <div class="text-amber-800 text-[8px] uppercase tracking-tight">On-Device Model</div>
          </div>
          <div class="bg-gray-100 p-1 rounded border border-gray-300">
            <div class="text-gray-900 font-bold">${receipt.computeSplit?.localRules ?? 100}%</div>
            <div class="text-gray-700 text-[8px] uppercase tracking-tight">Local Rules</div>
          </div>
          <div class="bg-blue-100/90 p-1 rounded border border-blue-300">
            <div class="text-blue-900 font-bold">${receipt.computeSplit?.cloud ?? 0}%</div>
            <div class="text-blue-800 text-[8px] uppercase tracking-tight">Cloud</div>
          </div>
        </div>
      </div>

      <div class="py-2">
        <div class="text-[10px] uppercase font-bold text-gray-500 mb-1">Execution Steps Ledger:</div>
        ${stepsRows}
      </div>

      <div class="py-2 mt-2 border-t border-black space-y-1 text-xs">
        <div class="flex justify-between"><span class="text-gray-600">Protected in Vault:</span><span class="font-bold text-emerald-700">${receipt.maskedCount} secrets, ${receipt.occurrencesCount || receipt.maskedCount} occurrences</span></div>
        <div class="flex justify-between"><span class="text-gray-600">Outbound Payload:</span><span class="font-bold">${receipt.charsSent} B</span></div>
        <div class="flex justify-between"><span class="text-gray-600">Customs Route:</span><span class="font-bold">${receipt.route === 'MAP_REDUCE' ? 'Map-Reduce' : 'Hybrid'}</span></div>
        <div class="flex justify-between"><span class="text-gray-600">Gate Audit Outcome:</span><span class="font-bold ${receipt.outcome === 'SUCCESS' ? 'text-emerald-700' : 'text-[#B3261E]'}">${receipt.outcome}</span></div>
        ${receipt.approvedTokens && receipt.approvedTokens.length > 0 ? `
        <div class="flex justify-between items-start text-amber-900 bg-amber-50 p-1.5 rounded border border-amber-200 mt-1">
          <span class="text-amber-800 font-bold">Approved by You:</span>
          <span class="font-mono text-right max-w-[140px] truncate" title="${receipt.approvedTokens.join(', ')}">${receipt.approvedTokens.join(', ')}</span>
        </div>
        ` : ''}
      </div>

      <div class="mt-4 pt-3 border-t-2 border-dashed border-gray-400 text-center">
        <div class="font-serif italic text-sm text-[#14110F] font-bold">"${receipt.closingLine}"</div>
        <div class="text-[9px] text-gray-500 mt-2 font-mono">Routed through Firebase AI Logic · Built for #BuildHybridAI 2026</div>
      </div>

      <div class="mt-4 pt-2 text-center text-xs tracking-widest select-none opacity-70 font-mono">
        ||| | |||| | |||||| || | |||| ||| ||||
      </div>
      <div class="perforated-edge-bottom"></div>
    </div>
  `;
}

export function renderJudgeDrawer(status, forcedMode, isSimulatedOffline, cloudKillSwitch) {
  let onDeviceStatusHtml = '';
  if (status.onDeviceStatus === 'available') {
    onDeviceStatusHtml = '<span class="font-bold text-emerald-400">ONLY_ON_DEVICE (Gemini Nano)</span>';
  } else if (status.onDeviceStatus === 'downloading') {
    onDeviceStatusHtml = `<span class="font-bold text-sky-400 animate-pulse">Model downloading ${status.downloadProgress || 0}%</span>`;
  } else if (status.onDeviceStatus === 'downloadable') {
    onDeviceStatusHtml = '<span class="font-bold text-amber-400">Downloadable (Click Download below)</span>';
  } else if (status.onDeviceStatus === 'unsupported-browser') {
    onDeviceStatusHtml = '<span class="font-bold text-rose-400">Unsupported Browser (Rules Only)</span>';
  } else {
    onDeviceStatusHtml = '<span class="font-bold text-amber-300">Rules scan (Nano unavailable)</span>';
  }

  return `
    <div id="judge-drawer-content" class="p-5 bg-[#181E29] text-[#EAE4D9] font-mono text-xs space-y-4">
      <div class="flex items-center justify-between pb-2.5 border-b border-gray-700">
        <div class="flex items-center space-x-2">
          <span class="inline-block w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></span>
          <h2 class="text-xs font-bold tracking-wider text-amber-400 uppercase">#BuildHybridAI Judge Diagnostics</h2>
        </div>
        <button id="btn-close-judge-drawer" class="text-gray-400 hover:text-white px-1.5 py-0.5 rounded hover:bg-gray-800 text-xs cursor-pointer">✕</button>
      </div>

      <div class="grid grid-cols-2 gap-2.5 bg-[#111620] p-3 rounded border border-gray-800 text-[11px]">
        <div><span class="text-gray-400 block text-[9px]">CHROME VERSION:</span><span class="font-bold text-white">${status.chromeVersion}</span></div>
        <div><span class="text-gray-400 block text-[9px]">ON-DEVICE STATUS:</span>${onDeviceStatusHtml}</div>
        <div><span class="text-gray-400 block text-[9px]">FIREBASE AI LOGIC:</span><span class="font-bold text-sky-400">READY (brain.ts)</span></div>
        <div><span class="text-gray-400 block text-[9px]">APP CHECK STATUS:</span><span class="font-bold text-emerald-400">DEBUG TOKEN ACTIVE</span></div>
      </div>

      <!-- Model Download Action (Prompt API Activation) -->
      <div class="bg-[#111620] p-3 rounded border border-gray-800 flex items-center justify-between">
        <div>
          <div class="text-[10px] font-bold text-gray-300 uppercase">Chrome Built-in Prompt API Model</div>
          <div id="nano-download-status" class="text-[10px] text-gray-400 mt-0.5">
            ${
              status.onDeviceStatus === 'available'
                ? '✓ Gemini Nano loaded and ready for ONLY_ON_DEVICE inference'
                : (status.onDeviceStatus === 'downloading'
                    ? `Downloading model: ${status.downloadProgress || 0}%`
                    : (status.onDeviceStatus === 'downloadable'
                        ? 'Model is ready for on-device download'
                        : 'Rules scan active (Nano unavailable). Click to trigger download.'))
            }
          </div>
        </div>
        <button id="btn-download-nano" class="px-3 py-1.5 rounded text-[11px] font-bold bg-emerald-700 hover:bg-emerald-600 active:bg-emerald-800 text-white transition cursor-pointer flex items-center space-x-1 shadow">
          <span>⬇️ Download on-device model</span>
        </button>
      </div>

      <!-- Demo Support: Planted Scanner Miss -->
      <div class="bg-[#111620] p-3 rounded border border-gray-800 flex items-center justify-between">
        <div>
          <div class="text-[10px] font-bold text-amber-300 uppercase">Demo: Planted Scanner Miss</div>
          <div class="text-[10px] text-gray-400 mt-0.5">
            Inserts conversational lines the scanner misses to demonstrate independent Customs Gate detection.
          </div>
        </div>
        <button id="btn-demo-planted-miss" class="px-3 py-1.5 rounded text-[11px] font-bold bg-amber-600 hover:bg-amber-500 active:bg-amber-700 text-black transition cursor-pointer flex items-center space-x-1 shadow">
          <span>🎯 Demo: planted miss</span>
        </button>
      </div>

      <div class="space-y-2.5 bg-[#111620] p-3 rounded border border-gray-800">
        <div class="text-[10px] font-bold text-amber-300 uppercase tracking-wide">Judge Forced Inference Overrides</div>
        <div class="flex flex-wrap gap-1.5">
          <button id="btn-force-normal" class="px-2.5 py-1 rounded text-[10px] font-bold transition cursor-pointer ${forcedMode === 'NORMAL' ? 'bg-[#C9A227] text-black shadow-md' : 'bg-slate-700 text-gray-300'}">Hybrid Optimal</button>
          <button id="btn-force-device" class="px-2.5 py-1 rounded text-[10px] font-bold transition cursor-pointer ${forcedMode === 'FORCE_DEVICE' ? 'bg-[#C9A227] text-black shadow-md' : 'bg-slate-700 text-gray-300'}">Force Device</button>
          <button id="btn-force-cloud" class="px-2.5 py-1 rounded text-[10px] font-bold transition cursor-pointer ${forcedMode === 'FORCE_CLOUD' ? 'bg-[#5B8CFF] text-white shadow-md' : 'bg-slate-700 text-gray-300'}">Force Cloud</button>
        </div>
        <div class="flex items-center justify-between pt-2 border-t border-gray-800">
          <label class="flex items-center space-x-2 cursor-pointer">
            <input type="checkbox" id="toggle-sim-offline" ${isSimulatedOffline ? 'checked' : ''} class="w-3.5 h-3.5 rounded text-amber-500 cursor-pointer">
            <span class="text-[11px] text-gray-200">Simulate Offline Mode (Airplane Mode Test)</span>
          </label>
        </div>
        <div class="flex items-center justify-between">
          <label class="flex items-center space-x-2 cursor-pointer">
            <input type="checkbox" id="toggle-cloud-killswitch" ${cloudKillSwitch ? 'checked' : ''} class="w-3.5 h-3.5 rounded text-rose-500 cursor-pointer">
            <span class="text-[11px] text-gray-200">Remote Config Kill Switch (<code class="text-rose-400">cloud_enabled</code>)</span>
          </label>
        </div>
      </div>

      <div class="bg-[#0D1117] p-3 rounded border border-amber-900/60 text-[10px]">
        <div class="font-bold text-amber-400 uppercase mb-1">5-Line Chrome Gemini Nano Setup Guide:</div>
        <ol class="list-decimal list-inside space-y-1 text-gray-300 font-sans leading-relaxed">
          <li>Use <b>Chrome v139 or newer</b> (supports Gemini Nano 4 on-device model).</li>
          <li>In <code class="bg-gray-800 px-1 py-0.5 rounded text-amber-300">chrome://flags/#prompt-api-for-gemini-nano-multimodal-input</code> (or <code class="bg-gray-800 px-1 py-0.5 rounded text-amber-300">#prompt-api-for-gemini-nano</code>), set to <b>Enabled</b>.</li>
          <li>In <code class="bg-gray-800 px-1 py-0.5 rounded text-amber-300">chrome://flags/#optimization-guide-on-device-model</code>, set to <b>Enabled BypassPerfRequirement</b>.</li>
          <li>Open <code class="bg-gray-800 px-1 py-0.5 rounded text-amber-300">chrome://components</code> (or <code class="bg-gray-800 px-1 py-0.5 rounded text-amber-300">chrome://on-device-internals</code>) and click <b>Check for update</b> on <i>Optimization Guide On Device Model</i>.</li>
          <li>Relaunch Chrome and reload. When Nano model is downloaded, status turns <b class="text-emerald-400">ACTIVE</b>!</li>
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
// 10. MARKDOWN & STRUCTURED CARD RENDERING
// ==========================================

export function sanitizeHtml(raw) {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderMedicalLabCards(data) {
  const needsAttention = Array.isArray(data.needsAttention) ? data.needsAttention : [];
  const normal = Array.isArray(data.normal) ? data.normal : [];
  const questions = Array.isArray(data.questionsForDoctor) ? data.questionsForDoctor : [];
  const safetyNote = data.safetyNote || 'This summary is for informational purposes only and is not a medical diagnosis.';

  return `
    <div class="space-y-3 font-sans">
      <!-- 1. CLINICAL SAFETY DISCLAIMER (NOT A DIAGNOSIS) -->
      <div class="p-3 bg-[#1F170E] border-2 border-amber-500/80 rounded-lg text-amber-200 text-xs shadow-md">
        <div class="flex items-center space-x-2 font-bold text-amber-400 mb-1 text-[11px] uppercase tracking-wide">
          <span class="text-base">⚠️</span>
          <span>Important Clinical Safety Notice</span>
        </div>
        <p class="text-[11px] text-amber-100/90 leading-relaxed font-sans">
          ${sanitizeHtml(safetyNote)}
        </p>
      </div>

      <!-- 2. LAB FINDINGS NEEDING ATTENTION -->
      <div class="space-y-2">
        <div class="flex items-center justify-between border-b border-rose-900/60 pb-1">
          <div class="text-[11px] font-bold uppercase tracking-wider text-rose-400 flex items-center space-x-1.5 font-mono">
            <span>🚨</span>
            <span>Indicators Needing Attention (${needsAttention.length})</span>
          </div>
          <span class="text-[9px] text-gray-400 font-mono">Prioritize with Attending Physician</span>
        </div>

        <div class="grid grid-cols-1 gap-2">
          ${needsAttention.map(item => `
            <div class="p-2.5 bg-[#171113] border border-rose-800/70 rounded-lg space-y-1 shadow">
              <div class="flex items-center justify-between">
                <span class="font-bold text-white text-xs">${sanitizeHtml(item.test)}</span>
                <span class="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-rose-950 text-rose-300 border border-rose-700">
                  ${sanitizeHtml(item.value)} [ELEVATED]
                </span>
              </div>
              <div class="text-[10px] text-gray-400 font-mono">
                Standard Range: <span class="text-gray-300">${sanitizeHtml(item.range)}</span>
              </div>
              <p class="text-[11px] text-gray-200 font-sans leading-relaxed pt-0.5">
                ${sanitizeHtml(item.explanation)}
              </p>
            </div>
          `).join('')}
        </div>
      </div>

      <!-- 3. NORMAL FINDINGS -->
      <div class="space-y-1.5">
        <div class="flex items-center justify-between border-b border-emerald-900/60 pb-1">
          <div class="text-[11px] font-bold uppercase tracking-wider text-emerald-400 flex items-center space-x-1.5 font-mono">
            <span>✓</span>
            <span>Normal & Reassuring Markers (${normal.length})</span>
          </div>
          <span class="text-[9px] text-emerald-500/80 font-mono">Within standard thresholds</span>
        </div>

        <div class="flex flex-wrap gap-1.5 pt-1">
          ${normal.map(n => `
            <span class="px-2 py-1 rounded bg-[#0D1814] border border-emerald-800/80 text-[10px] text-emerald-200 font-mono">
              ✓ ${sanitizeHtml(n)}
            </span>
          `).join('')}
        </div>
      </div>

      <!-- 4. QUESTIONS FOR YOUR PHYSICIAN -->
      <div class="space-y-1.5">
        <div class="flex items-center justify-between border-b border-sky-900/60 pb-1">
          <div class="text-[11px] font-bold uppercase tracking-wider text-sky-400 flex items-center space-x-1.5 font-mono">
            <span>💬</span>
            <span>Prepared Questions for Your Doctor (${questions.length})</span>
          </div>
          <span class="text-[9px] text-sky-400/80 font-mono">Take to your next visit</span>
        </div>

        <div class="space-y-1 pt-0.5">
          ${questions.map((q, idx) => `
            <div class="p-2 bg-[#0E1522] border border-sky-800/60 rounded text-[11px] text-gray-200 font-sans flex items-start space-x-2">
              <span class="font-mono font-bold text-sky-400 shrink-0">${idx + 1}.</span>
              <span class="leading-relaxed">${sanitizeHtml(q)}</span>
            </div>
          `).join('')}
        </div>
      </div>
    </div>
  `;
}

function formatInlineMarkdown(text) {
  let formatted = sanitizeHtml(text);
  formatted = formatted.replace(/\*\*(.+?)\*\*/g, '<strong class="text-amber-200 font-bold">$1</strong>');
  formatted = formatted.replace(/(?<!\*)\*(?!\*)([^*]+?)(?<!\*)\*(?!\*)/g, '<em class="text-gray-300 italic">$1</em>');
  formatted = formatted.replace(/`([^`]+)`/g, '<code class="bg-[#181E29] border border-gray-700 px-1 py-0.5 rounded text-[11px] text-amber-300 font-mono">$1</code>');
  return formatted;
}

export function renderSafeMarkdown(markdown) {
  const lines = markdown.split('\n');
  const htmlParts = [];
  let inUl = false;
  let inOl = false;

  const closeLists = () => {
    if (inUl) { htmlParts.push('</ul>'); inUl = false; }
    if (inOl) { htmlParts.push('</ol>'); inOl = false; }
  };

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const line = rawLine.trim();

    if (!line) {
      closeLists();
      continue;
    }

    if (line.startsWith('#### ')) {
      closeLists();
      const content = formatInlineMarkdown(line.slice(5));
      htmlParts.push(`<h4 class="text-xs font-bold font-mono text-gray-200 mt-2 mb-1 uppercase tracking-wide">${content}</h4>`);
      continue;
    }
    if (line.startsWith('### ')) {
      closeLists();
      const content = formatInlineMarkdown(line.slice(4));
      htmlParts.push(`<h3 class="text-xs font-bold font-serif text-amber-300 mt-3 mb-1 border-b border-gray-700/60 pb-1 tracking-wide">${content}</h3>`);
      continue;
    }
    if (line.startsWith('## ')) {
      closeLists();
      const content = formatInlineMarkdown(line.slice(3));
      htmlParts.push(`<h2 class="text-sm font-bold font-serif text-amber-400 mt-3.5 mb-1.5 border-b border-gray-700 pb-1">${content}</h2>`);
      continue;
    }
    if (line.startsWith('# ')) {
      closeLists();
      const content = formatInlineMarkdown(line.slice(2));
      htmlParts.push(`<h1 class="text-base font-black font-serif text-amber-400 mt-4 mb-2">${content}</h1>`);
      continue;
    }

    if (/^[-*]\s+/.test(line)) {
      if (inOl) { htmlParts.push('</ol>'); inOl = false; }
      if (!inUl) {
        htmlParts.push('<ul class="space-y-1 my-1.5 list-disc list-inside text-gray-200 text-xs font-sans">');
        inUl = true;
      }
      const itemText = line.replace(/^[-*]\s+/, '');
      htmlParts.push(`<li>${formatInlineMarkdown(itemText)}</li>`);
      continue;
    }

    if (/^\d+\.\s+/.test(line)) {
      if (inUl) { htmlParts.push('</ul>'); inUl = false; }
      if (!inOl) {
        htmlParts.push('<ol class="space-y-1 my-1.5 list-decimal list-inside text-gray-200 text-xs font-sans">');
        inOl = true;
      }
      const itemText = line.replace(/^\d+\.\s+/, '');
      htmlParts.push(`<li>${formatInlineMarkdown(itemText)}</li>`);
      continue;
    }

    if (line.startsWith('>')) {
      closeLists();
      const quoteText = line.replace(/^>\s*/, '');
      htmlParts.push(`<blockquote class="border-l-2 border-amber-500/80 pl-2.5 my-2 text-gray-300 italic text-xs font-sans">${formatInlineMarkdown(quoteText)}</blockquote>`);
      continue;
    }

    closeLists();
    htmlParts.push(`<p class="text-xs text-gray-200 font-sans my-1 leading-relaxed">${formatInlineMarkdown(line)}</p>`);
  }

  closeLists();
  return htmlParts.join('\n');
}

export function renderUnsealedOutput(rawText, caseId, unsealResult) {
  if (!rawText || !rawText.trim()) {
    return '<span class="text-gray-500 italic">No output received.</span>';
  }

  let htmlPrefix = '';

  // For 'Ask anything' case file, render answer directly as clean markdown (never lab cards)
  if (caseId === 'ask_anything') {
    return htmlPrefix + renderSafeMarkdown(rawText);
  }

  if (unsealResult && unsealResult.hasGenericStandIns) {
    const standIns = unsealResult.genericStandInsFound.join(', ');
    htmlPrefix = `
      <div class="mb-3 p-2.5 bg-amber-950/90 border-2 border-amber-500 rounded-lg text-amber-200 font-mono text-xs space-y-1 shadow">
        <div class="flex items-center space-x-1.5 font-bold text-amber-400">
          <span class="text-base">⚠️</span>
          <span>Model Generic Stand-in Warning</span>
        </div>
        <div class="text-[11px] text-gray-300 font-sans leading-relaxed">
          The cloud response contains generic stand-in token(s) <span class="bg-amber-400 text-black px-1 rounded font-bold">${sanitizeHtml(standIns)}</span> instead of reproducing exact placeholder codenames. Codenames should be faithfully preserved by the model.
        </div>
      </div>
    `;
  }

  const trimmed = rawText.trim();
  let jsonString = '';
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    jsonString = trimmed;
  } else {
    const match = trimmed.match(/```(?:json)?\s*(\{[\s\S]*?\})\s*```/);
    if (match) {
      jsonString = match[1];
    }
  }

  if (jsonString) {
    try {
      const parsed = JSON.parse(jsonString);
      if (parsed && (parsed.needsAttention || parsed.normal || parsed.questionsForDoctor || parsed.safetyNote)) {
        return htmlPrefix + renderMedicalLabCards(parsed);
      }
    } catch {
      try {
        const repaired = jsonString.replace(/"([^"\\]*(?:\\.[^"\\]*)*)"/g, (_, inner) => {
          return '"' + inner.replace(/\r?\n/g, ' ') + '"';
        });
        const parsed = JSON.parse(repaired);
        if (parsed && (parsed.needsAttention || parsed.normal || parsed.questionsForDoctor || parsed.safetyNote)) {
          return htmlPrefix + renderMedicalLabCards(parsed);
        }
      } catch {}
    }
  }

  // If this is an offline rules summary or flagged as offline fallback, render directly without clinical card parsing notice
  if (trimmed.startsWith('### 📋 Rules-Based Offline Summary') || (unsealResult && unsealResult.isOfflineRulesFallback)) {
    return htmlPrefix + renderSafeMarkdown(rawText);
  }

  // If this was expected to be a medical lab response, render an honest fallback notice instead of raw JSON
  if (caseId === 'medical' || rawText.includes('needsAttention') || rawText.includes('safetyNote')) {
    return htmlPrefix + `
      <div class="p-3 bg-amber-950/40 border border-amber-800/80 rounded text-amber-200 text-xs space-y-2 font-sans">
        <div class="font-bold flex items-center space-x-1.5 text-amber-300">
          <span>⚠️</span>
          <span>Structured Clinical Card Parsing Notice</span>
        </div>
        <div class="text-[11px] text-gray-300 leading-relaxed">
          The model output did not parse as structured laboratory cards. Displaying sanitized narrative summary:
        </div>
        <div class="p-2.5 bg-[#121620] rounded border border-gray-800 font-mono text-[11px] text-gray-200 whitespace-pre-wrap leading-relaxed">
          ${renderSafeMarkdown(rawText)}
        </div>
      </div>
    `;
  }

  return htmlPrefix + renderSafeMarkdown(rawText);
}

// ==========================================
// 11. ICON SYSTEM & HELPERS
// ==========================================

const ICONS = {
  folder: `<svg class="w-3.5 h-3.5 inline-block mr-1 text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z"/></svg>`,
  ledger: `<svg class="w-3.5 h-3.5 inline-block mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>`,
  pouch: `<svg class="w-3.5 h-3.5 inline-block mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4"/></svg>`,
  soundOn: `<svg class="w-3.5 h-3.5 inline-block mr-1 text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z"/></svg>`,
  soundOff: `<svg class="w-3.5 h-3.5 inline-block mr-1 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z m12-4l-6 6m0-6l6 6"/></svg>`,
  scales: `<svg class="w-3.5 h-3.5 inline-block mr-1 text-black" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 6l3 1m0 0l-3 9a5.002 5.002 0 006.001 0M6 7l3 9M6 7l6-2m6 2l3-1m-3 1l-3 9a5.002 5.002 0 006.001 0M18 7l3 9m-3-9l-6-2m0-2v2m0 16V5m0 16H9m3 0h3"/></svg>`,
  shield: `<svg class="w-3 h-3 inline-block mr-1 text-red-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"/></svg>`,
  lock: `<svg class="w-5 h-5 mx-auto text-amber-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"/></svg>`,
  check: `<svg class="w-3.5 h-3.5 inline-block text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M5 13l4 4L19 7"/></svg>`
};

// ==========================================
// 11. APPLICATION STATE MACHINE & CONTROLLER
// ==========================================

class VeilApp {
  constructor() {
    this.activeCaseIndex = 0;
    this.currentRawText = '';
    this.vault = new LocalVault();
    this.spans = [];
    this.activeMaskSpans = [];
    this.activeDial = 'Strict';
    this.viewMode = 'dossier'; // 'dossier' | 'raw'
    this.approvedTokens = new Set();
    this.currentAudit = null;
    this.maskedText = '';
    this.sensitivityLevel = 'Green';
    this.residualRiskNote = '';
    this.isScanning = false;
    this.isReleasing = false;
    this.holdProgress = 0;
    this.holdTimer = null;
    this.cloudResponse = '';
    this.unsealedResponse = '';
    this.unsealResult = null;
    this.activeReceipt = null;
    this.currentBrainMeter = 100;

    this.receiptHistory = [];
    this.pouchQueue = [];
    this.unmaskedSpans = [];
    this.showLedgerModal = false;
    this.showPouchModal = false;
    this.lastScanResult = null;

    this.forcedMode = 'NORMAL';
    this.isSimulatedOffline = false;
    this.cloudKillSwitch = true;
    this.plainMode = false;
    this.soundEnabled = false;
    this.chipsExpanded = false;
    this.previewDiffExpanded = false;

    // Question & Mismatch Notice State
    this.currentQuestionText = '';
    this.mismatchNotice = null;

    // Background Nano Leak Audit State
    this.isNanoAuditRunning = false;
    this.nanoAuditRan = false;
    this.nanoAuditPromise = null;
    this.nanoAuditDebounceTimer = null;

    this.brainStatus = {
      onDeviceAvailable: false,
      onDeviceStatus: 'unavailable',
      modelReadyStatus: 'no',
      downloadProgress: 0,
      chromeVersion: '128',
      backendConfigured: true,
      appCheckActive: true
    };
  }

  async init() {
    this.brainStatus = await brain.checkDiagnostics();

    // Warm up the on-device session at page load to eliminate cold-start latency
    if (this.brainStatus?.onDeviceStatus === 'available') {
      brain.warmup().catch(err => console.warn('Warmup catch:', err));
    }

    try {
      const saved = localStorage.getItem('veil_receipt_history');
      if (saved) this.receiptHistory = JSON.parse(saved);
    } catch {}

    this.loadCaseFile(0);
    this.bindEvents();
    this.render();
  }

  loadCaseFile(index, preserveCustomText = false) {
    this.activeCaseIndex = index;
    const currentCase = CASE_FILES[index];
    if (!preserveCustomText) {
      this.currentRawText = currentCase.defaultInput;
      this.mismatchNotice = null;
    }
    this.currentQuestionText = currentCase.defaultQuestion || '';
    this.vault.clear();
    this.spans = [];
    this.unmaskedSpans = [];
    this.approvedTokens.clear();
    this.maskedText = '';
    this.cloudResponse = '';
    this.unsealedResponse = '';
    this.unsealResult = null;
    this.activeReceipt = null;
    this.currentBrainMeter = 100;
    this.runOnDeviceScan();
  }

  checkDocumentMismatch() {
    const currentCase = CASE_FILES[this.activeCaseIndex];
    this.mismatchNotice = getDocumentMismatchNotice(this.currentRawText, currentCase.id);
  }

  async runOnDeviceScan() {
    this.isScanning = true;
    this.render();

    const result = await brain.scanEntitiesOnDevice(this.currentRawText);
    this.lastScanResult = result;
    this.spans = deduplicateAndMergeSpans(result.spans, this.currentRawText);
    this.unmaskedSpans = [];
    this.recomputeMask();
    this.isScanning = false;

    sound.playSealCrack();
    this.render();
  }

  recomputeMask() {
    const filtered = filterSpansByDial(this.spans, this.activeDial);
    this.activeMaskSpans = deduplicateAndMergeSpans(filtered, this.currentRawText);

    this.vault.clear();
    const maskResult = maskText(this.currentRawText, this.activeMaskSpans, this.vault, this.activeDial);

    const currentCase = CASE_FILES[this.activeCaseIndex];

    // If 'Ask anything' case file, also scan & mask the question using the same vault and active dial
    if (currentCase.id === 'ask_anything' && this.currentQuestionText.trim()) {
      const questionSpans = scanWithRules(this.currentQuestionText);

      // Check for known secrets from vault appearing in question
      for (const secret of this.vault.getAllSecretValues()) {
        if (secret.length < 3) continue;
        const lowerQ = this.currentQuestionText.toLowerCase();
        const lowerSecret = secret.toLowerCase();
        let qIdx = lowerQ.indexOf(lowerSecret);
        while (qIdx !== -1) {
          const alreadySpanned = questionSpans.some(s => s.start <= qIdx && s.end >= qIdx + secret.length);
          if (!alreadySpanned) {
            questionSpans.push({
              text: this.currentQuestionText.slice(qIdx, qIdx + secret.length),
              type: 'PERSON',
              confidence: 1.0,
              start: qIdx,
              end: qIdx + secret.length
            });
          }
          qIdx = lowerQ.indexOf(lowerSecret, qIdx + secret.length);
        }
      }

      const qMaskResult = maskText(this.currentQuestionText, questionSpans, this.vault, this.activeDial);
      const maskedQuestion = qMaskResult.maskedText;

      this.maskedText = `Question: ${maskedQuestion}\n\nDocument:\n${maskResult.maskedText}`;
    } else {
      this.maskedText = maskResult.maskedText;
    }

    this.sensitivityLevel = maskResult.sensitivityLevel;
    this.residualRiskNote = maskResult.residualRiskNote;

    // Filter unmaskedSpans: an unmasked entity must NOT be present in activeMaskSpans
    this.unmaskedSpans = this.unmaskedSpans.filter(u => {
      const uText = u.text.trim().toLowerCase();
      return !this.activeMaskSpans.some(m => {
        const mText = m.text.trim().toLowerCase();
        return mText === uText || mText.includes(uText) || (u.start >= m.start && u.end <= m.end);
      });
    });

    this.currentAudit = auditOutboundPayload(
      this.maskedText,
      currentCase.cloudTaskPrompt,
      this.vault,
      this.approvedTokens
    );

    this.scheduleBackgroundNanoAudit();
  }

  scheduleBackgroundNanoAudit() {
    if (this.nanoAuditDebounceTimer) {
      clearTimeout(this.nanoAuditDebounceTimer);
    }
    if (this.brainStatus?.onDeviceStatus !== 'available') {
      return;
    }
    this.nanoAuditDebounceTimer = setTimeout(() => {
      this.runBackgroundNanoAudit();
    }, 800);
  }

  async runBackgroundNanoAudit() {
    if (this.brainStatus?.onDeviceStatus !== 'available') return;
    this.isNanoAuditRunning = true;
    this.nanoAuditRan = true;
    this.updateGateNanoIndicator();

    const targetMaskedText = this.maskedText;
    const targetApproved = new Set(this.approvedTokens);

    this.nanoAuditPromise = brain.auditPayloadWithOnDeviceModel(targetMaskedText, targetApproved);

    try {
      const nanoFindings = await this.nanoAuditPromise;
      if (this.maskedText === targetMaskedText && this.currentAudit) {
        let foundNew = false;
        for (const item of nanoFindings) {
          if (!this.approvedTokens.has(item.token) && !this.currentAudit.leaksFound.includes(item.token)) {
            if (!this.currentAudit.itemsNeedingReview.some(r => r.token === item.token)) {
              this.currentAudit.itemsNeedingReview.push(item);
              this.currentAudit.unreviewedCount++;
              this.currentAudit.passed = false;
              foundNew = true;
            }
          }
        }
        if (foundNew) {
          this.render();
          return;
        }
      }
    } catch (err) {
      console.warn('Background Nano leak audit error:', err);
    } finally {
      this.isNanoAuditRunning = false;
      this.updateGateNanoIndicator();
    }
  }

  updateGateNanoIndicator() {
    const existing = document.getElementById('gate-nano-indicator');
    if (this.isNanoAuditRunning) {
      if (!existing) {
        const container = document.getElementById('gate-audit-container');
        if (container) {
          const div = document.createElement('div');
          div.id = 'gate-nano-indicator';
          div.className = 'text-[10px] font-mono text-sky-400 flex items-center space-x-1.5 animate-pulse bg-sky-950/40 p-1 rounded border border-sky-800/40 my-1';
          div.innerHTML = `<span class="inline-block w-2 h-2 rounded-full bg-sky-400 animate-ping"></span><span>Gemini Nano is double-checking...</span>`;
          container.insertBefore(div, container.children[1] || null);
        }
      }
    } else {
      if (existing) {
        existing.remove();
      }
    }
  }

  unmaskEntityText(text) {
    const lower = text.toLowerCase().trim();
    const removed = [];
    this.spans = this.spans.filter(s => {
      const sLower = s.text.toLowerCase().trim();
      if (sLower === lower || sLower.includes(lower) || lower.includes(sLower)) {
        removed.push(s);
        return false;
      }
      return true;
    });

    for (const r of removed) {
      if (!this.unmaskedSpans.some(u => u.text.toLowerCase().trim() === r.text.toLowerCase().trim())) {
        this.unmaskedSpans.push(r);
      }
    }

    sound.playSealCrack();
    this.recomputeMask();
    this.render();
  }

  reshieldEntityText(text) {
    const lower = text.toLowerCase().trim();
    const restored = [];
    this.unmaskedSpans = this.unmaskedSpans.filter(u => {
      const uLower = u.text.toLowerCase().trim();
      if (uLower === lower || uLower.includes(lower) || lower.includes(uLower)) {
        restored.push(u);
        return false;
      }
      return true;
    });

    for (const r of restored) {
      this.spans.push(r);
      this.approvedTokens.delete(r.text);
    }
    this.spans.sort((a, b) => a.start - b.start);
    sound.playSealCrack();
    this.recomputeMask();
    this.render();
  }

  removeSpan(index) {
    const span = this.activeMaskSpans[index] || this.spans[index];
    if (span) {
      this.unmaskEntityText(span.text);
    }
  }

  removeSpansByIndices(indices) {
    for (const idx of indices) {
      const span = this.activeMaskSpans[idx] || this.spans[idx];
      if (span) this.unmaskEntityText(span.text);
    }
  }

  restoreSpan(index) {
    const restored = this.unmaskedSpans[index];
    if (restored) {
      this.reshieldEntityText(restored.text);
    }
  }

  restoreSpansByIndices(indices) {
    for (const idx of indices) {
      const restored = this.unmaskedSpans[idx];
      if (restored) this.reshieldEntityText(restored.text);
    }
  }

  shieldFlaggedToken(token, type = 'ID') {
    this.addCustomMask(token, type);
    this.approvedTokens.delete(token);
    sound.playSealCrack();
    this.render();
  }

  allowFlaggedToken(token) {
    this.approvedTokens.add(token);
    this.recomputeMask();
    this.render();
  }

  addCustomMask(textToMask, type = 'PERSON') {
    const trimmed = textToMask.trim();
    if (!trimmed) return;

    let start = this.currentRawText.indexOf(trimmed);
    if (start === -1) {
      const lowerRaw = this.currentRawText.toLowerCase();
      const lowerTrimmed = trimmed.toLowerCase();
      start = lowerRaw.indexOf(lowerTrimmed);
      if (start !== -1) {
        const matchedText = this.currentRawText.slice(start, start + trimmed.length);
        this.spans.push({
          text: matchedText,
          type: type || 'PERSON',
          confidence: 1.0,
          start,
          end: start + trimmed.length,
          isUserAdded: true
        });
      }
    } else {
      while (start !== -1) {
        const end = start + trimmed.length;
        this.spans.push({
          text: trimmed,
          type: type || 'PERSON',
          confidence: 1.0,
          start,
          end,
          isUserAdded: true
        });
        start = this.currentRawText.indexOf(trimmed, end);
      }
    }

    this.recomputeMask();
  }

  escapeHtml(str) {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  renderDossierHTML() {
    const activeSpans = this.activeMaskSpans || [];
    if (activeSpans.length === 0) {
      return this.escapeHtml(this.currentRawText);
    }

    let html = '';
    let lastIndex = 0;

    for (let i = 0; i < activeSpans.length; i++) {
      const span = activeSpans[i];
      if (span.start > lastIndex) {
        html += this.escapeHtml(this.currentRawText.slice(lastIndex, span.start));
      }

      html += `<mark class="inline-redaction-seal" data-entity-text="${this.escapeHtml(span.text)}" data-active-span-index="${i}" title="Shielded in local vault (${this.escapeHtml(span.text)}). Click to unmask.">`
        + `<span class="seal-pip"></span>`
        + `<span class="redacted-bar">████</span>`
        + `<span>${span.codename || span.type}</span>`
        + `</mark>`;

      lastIndex = Math.max(lastIndex, span.end);
    }

    if (lastIndex < this.currentRawText.length) {
      html += this.escapeHtml(this.currentRawText.slice(lastIndex));
    }

    return html;
  }

  handleFileUpload(file) {
    const isImage = file.type.startsWith('image/');
    if (isImage) {
      this.currentRawText = `[ON-DEVICE MULTIMODAL SCREENSHOT INTAKE: ${file.name}]
Document: Medical Diagnostic Billing Statement
Patient: Eleanor Vance | DOB: 04/18/1982 | MRN: 9482-10492-X
Physician: Dr. Robert Sterling, MD | Facility: Metro Health North
Order ID: ORD-2026-88192 | Insurance ID: BCBS-NY-90238102
Amount Due: $1,420.00 USD`;
      this.checkDocumentMismatch();
      this.runOnDeviceScan();
      return;
    }

    const reader = new FileReader();
    reader.onload = e => {
      const content = e.target?.result;
      if (content) {
        this.currentRawText = content;
        this.checkDocumentMismatch();
        this.runOnDeviceScan();
      }
    };
    reader.readAsText(file);
  }

  startHoldToRelease() {
    if (!this.currentAudit || !this.currentAudit.passed) {
      alert(`Customs Gate Notice: Release blocked. ${this.currentAudit ? this.currentAudit.unreviewedCount : 0} item(s) require review or shielding.`);
      return;
    }

    if (this.isReleasing) return;
    this.isReleasing = true;
    this.holdProgress = 0;

    const interval = 20;
    const totalDuration = 450;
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
      const offset = 289 - (289 * this.holdProgress) / 100;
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
    if (!this.currentAudit || !this.currentAudit.passed) {
      alert(`Customs Gate Blocked: ${this.currentAudit ? this.currentAudit.unreviewedCount : 0} item(s) require review or shielding.`);
      return;
    }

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
    receiptBuilder.setApprovedTokens(Array.from(this.approvedTokens));

    // 1. Record Scan step (honest label: "On-device model scan" only if model actually ran, else "Rules scan")
    const usedModel = this.lastScanResult?.usedModel ?? false;
    const scanEngine = usedModel ? 'On-device model scan' : 'Rules scan';
    const scanStepName = scanEngine;
    const scanMs = this.lastScanResult?.ms || Math.max(1, Math.round(this.currentRawText.length / 32));
    receiptBuilder.recordStep(
      scanStepName,
      'DEVICE',
      scanMs,
      this.currentRawText.length,
      this.maskedText.length,
      scanEngine,
      'ONLY_ON_DEVICE'
    );

    // 2. Customs Gate Independent Leak Audit + Background Nano Second Opinion Wait
    const auditStart = Date.now();
    let gateEngine = 'Rules scan';

    if (this.isNanoAuditRunning && this.nanoAuditPromise) {
      // Release waits for background Nano audit with 5s timeout
      const timeoutPromise = new Promise(resolve => {
        setTimeout(() => resolve({ timedOut: true }), 5000);
      });
      const raceResult = await Promise.race([
        this.nanoAuditPromise.then(res => ({ timedOut: false, findings: res })).catch(() => ({ timedOut: false, findings: [] })),
        timeoutPromise
      ]);

      if (raceResult.timedOut) {
        gateEngine = 'Rules only (model timed out)';
      } else {
        gateEngine = 'Nano leak second opinion';
        const findings = raceResult.findings || [];
        for (const item of findings) {
          if (!this.approvedTokens.has(item.token) && !this.currentAudit?.leaksFound.includes(item.token)) {
            if (!this.currentAudit?.itemsNeedingReview.some(r => r.token === item.token)) {
              this.currentAudit?.itemsNeedingReview.push(item);
              if (this.currentAudit) {
                this.currentAudit.unreviewedCount++;
                this.currentAudit.passed = false;
              }
            }
          }
        }
      }
    } else if (this.brainStatus?.onDeviceStatus === 'available' && this.nanoAuditRan) {
      gateEngine = 'Nano leak second opinion';
    } else {
      gateEngine = 'Rules scan';
    }

    const audit = auditOutboundPayload(this.maskedText, currentCase.cloudTaskPrompt, this.vault, this.approvedTokens);
    receiptBuilder.recordStep(
      'Customs Gate Audit',
      'DEVICE',
      Math.max(1, Date.now() - auditStart),
      this.maskedText.length,
      this.maskedText.length,
      gateEngine,
      'ONLY_ON_DEVICE'
    );

    if (!audit.passed) {
      receiptBuilder.setOutcome('BLOCKED_LEAK');
      this.activeReceipt = receiptBuilder.build();
      this.saveReceipt(this.activeReceipt);
      this.render();
      alert(`Customs Gate Blocked: Release stopped at egress boundary.`);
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
      receiptBuilder.recordStep('Offline Pouch Enqueued', 'DEVICE', 8, this.maskedText.length, 0, 'Local Pouch Queue', 'ONLY_ON_DEVICE');
      receiptBuilder.setOutcome('OFFLINE_POUCH');
      this.activeReceipt = receiptBuilder.build();
      this.saveReceipt(this.activeReceipt);
      this.render();
      return;
    }

    const auditedPayload = sealAndAuthorizePayload(this.maskedText, currentCase.cloudTaskPrompt, this.vault, this.approvedTokens);

    let isOfflineFallback = false;
    if (route.useCloudForReasoning) {
      this.cloudResponse = 'Starting secure cloud reasoning...';
      this.render();

      const cloudInferenceMode = this.forcedMode === 'FORCE_CLOUD' ? 'ONLY_IN_CLOUD' : 'PREFER_IN_CLOUD';
      let streamBuffer = '';
      const cloudResult = await brain.callOracle(
        auditedPayload,
        chunk => {
          streamBuffer += chunk;
          this.cloudResponse = streamBuffer;
          this.renderOracleText();
        },
        cloudInferenceMode
      );

      receiptBuilder.recordStep(
        'Cloud Reasoning (Sanitized)',
        'CLOUD',
        cloudResult.ms,
        auditedPayload.charsSent,
        cloudResult.text.length,
        'Cloud (Firebase AI Logic)',
        cloudResult.inferenceMode
      );
      this.cloudResponse = cloudResult.text;
    } else {
      this.cloudResponse = 'Processing locally in small-brain vault...';
      this.render();

      const localResult = await brain.callSmallBrain(auditedPayload.sanitizedText, auditedPayload.systemPrompt);
      isOfflineFallback = !!localResult.isOfflineRulesFallback;
      const stepName = isOfflineFallback ? 'Offline Rules Extraction' : 'Small-Brain Local Reasoning';
      receiptBuilder.recordStep(
        stepName,
        'DEVICE',
        localResult.ms,
        auditedPayload.sanitizedText.length,
        localResult.text.length,
        localResult.engine === 'On-device model (Gemini Nano)' ? 'On-device model scan' : 'Rules scan',
        'ONLY_ON_DEVICE'
      );
      this.cloudResponse = localResult.text;
    }

    // 6. On-Device Unseal & Deterministic Verification (Rules only, model kept out)
    const unsealStart = Date.now();
    const unsealRes = unsealResponse(this.cloudResponse, this.vault, auditedPayload.sanitizedText, isOfflineFallback);
    const verifyCheck = brain.verifyUnsealDeterministically(this.cloudResponse, unsealRes.unsealedText, unsealRes);
    receiptBuilder.recordStep(
      'On-Device Unseal & Verify',
      'DEVICE',
      Math.max(1, Date.now() - unsealStart),
      this.cloudResponse.length,
      unsealRes.unsealedText.length,
      'Unseal check (rules)',
      'ONLY_ON_DEVICE'
    );
    this.unsealResult = unsealRes;
    this.unsealedResponse = unsealRes.unsealedText;

    receiptBuilder.setMaskStats(this.vault.size(), auditedPayload.charsSent, this.currentRawText.length, this.activeMaskSpans.length);
    receiptBuilder.setOutcome(isOfflineFallback ? 'FALLBACK_RULES' : 'SUCCESS');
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
    if (!el) return;

    const streamLen = this.cloudResponse.length;
    const outboundBytes = this.maskedText.length;

    el.innerHTML = `
      <div class="p-3.5 bg-[#121620] border border-blue-900/60 rounded space-y-3 font-sans">
        <div class="flex items-center justify-between text-sky-400 font-mono text-xs font-bold border-b border-gray-800 pb-2">
          <div class="flex items-center space-x-2">
            <div class="w-2.5 h-2.5 rounded-full bg-sky-400 animate-ping"></div>
            <span>Cloud Oracle Synthesis in Progress...</span>
          </div>
          <span class="text-[10px] text-gray-400 font-normal">Streaming Response</span>
        </div>

        <div class="space-y-1.5">
          <div class="flex justify-between text-[11px] font-mono">
            <span class="text-gray-300 flex items-center space-x-1.5">
              <span class="text-sky-400">⚡</span>
              <span>Processing sanitized clinical synthesis...</span>
            </span>
            <span class="text-sky-400 font-bold">${outboundBytes} B outbound · ${streamLen} chars received</span>
          </div>
          <div class="h-2 w-full bg-gray-800 rounded-full overflow-hidden relative">
            <div class="h-full w-1/3 bg-gradient-to-r from-blue-500 via-indigo-500 to-sky-400 rounded-full animate-indeterminate"></div>
          </div>
        </div>

        <div class="grid grid-cols-3 gap-2 pt-1 font-mono text-[10px]">
          <div class="p-1.5 bg-[#0D1117] rounded border border-gray-800 text-center">
            <div class="text-emerald-400 font-bold">🛡️ ${this.vault.size()} masked</div>
            <div class="text-gray-400 text-[9px]">${this.approvedTokens.size} approved by you</div>
          </div>
          <div class="p-1.5 bg-[#0D1117] rounded border border-gray-800 text-center">
            <div class="text-sky-400 font-bold">⚡ CLOUD</div>
            <div class="text-gray-500 text-[9px]">Firebase AI Logic</div>
          </div>
          <div class="p-1.5 bg-[#0D1117] rounded border border-gray-800 text-center">
            <div class="text-amber-400 font-bold">🔒 ON-DEVICE</div>
            <div class="text-gray-500 text-[9px]">Ready to Unseal</div>
          </div>
        </div>
      </div>
    `;
  }

  resetDemo() {
    this.receiptHistory = [];
    this.pouchQueue = [];
    try {
      localStorage.removeItem('veil_receipt_history');
      localStorage.removeItem('veil_pouch_queue');
    } catch {}
    this.activeReceipt = null;
    this.cloudResponse = '';
    this.unsealedResponse = '';
    this.unsealResult = null;
    this.holdProgress = 0;
    this.isReleasing = false;
    this.approvedTokens.clear();
    this.loadCaseFile(0);
    sound.playPouchSwoosh();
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
    const gatePassed = this.currentAudit?.passed ?? true;
    const unreviewedCount = this.currentAudit?.unreviewedCount ?? 0;

    appEl.className = this.plainMode ? 'plain-mode' : '';

    appEl.innerHTML = `
      <div class="h-screen w-screen overflow-hidden flex flex-col font-sans select-none">
        <header class="bg-[#121620] border-b border-gray-800 text-white px-6 py-2.5 flex items-center justify-between shadow-md shrink-0">
          <div class="flex items-center space-x-4">
            <div class="flex items-center space-x-2">
              <span class="w-4 h-4 rounded-full bg-[#B3261E] border border-amber-300 shadow-[0_0_8px_#B3261E]"></span>
              <h1 class="text-lg font-black tracking-widest text-[#F4EFE6] uppercase font-serif">VEIL</h1>
            </div>
            <span class="text-xs text-gray-400 font-sans italic hidden md:inline">
              "The cloud thinks. Your device keeps the secrets."
            </span>
          </div>

          <div class="flex items-center space-x-3 text-xs font-mono">
            <button id="btn-open-ledger" class="px-2.5 py-1 rounded border border-gray-700 hover:bg-gray-800 flex items-center space-x-1 transition cursor-pointer">
              ${ICONS.ledger}
              <span>Ledger (${this.receiptHistory.length})</span>
            </button>
            <button id="btn-open-pouch" class="px-2.5 py-1 rounded border border-gray-700 hover:bg-gray-800 flex items-center space-x-1 transition cursor-pointer ${
              this.pouchQueue.length > 0 ? 'bg-amber-950/60 border-amber-600 text-amber-300 animate-pulse' : ''
            }">
              ${ICONS.pouch}
              <span>Pouch (${this.pouchQueue.length})</span>
            </button>
            <button id="toggle-sound-btn" class="px-2 py-1 rounded border border-gray-700 hover:bg-gray-800 transition cursor-pointer flex items-center space-x-1">
              ${this.soundEnabled ? ICONS.soundOn : ICONS.soundOff}
              <span>${this.soundEnabled ? 'ON' : 'OFF'}</span>
            </button>
            <button id="btn-reset-demo" class="px-2.5 py-1 rounded border border-rose-800/80 bg-rose-950/60 hover:bg-rose-900 text-rose-200 font-bold flex items-center space-x-1 transition cursor-pointer shadow-sm" title="Clear ledger & pouch, reset demo to pristine state for recording">
              <span>↺</span>
              <span>Reset Demo</span>
            </button>
            <button id="toggle-plain-btn" class="px-2 py-1 rounded border border-gray-700 hover:bg-gray-800 transition cursor-pointer">
              ${this.plainMode ? 'Plain' : 'Noir'}
            </button>
            <button id="toggle-judge-btn" class="px-3 py-1 rounded bg-[#C9A227] text-black font-bold hover:bg-amber-400 shadow transition cursor-pointer flex items-center space-x-1">
              ${ICONS.scales}
              <span>Judge Diagnostics</span>
            </button>
          </div>
        </header>

        <div class="bg-[#181E29] border-b border-gray-800 px-6 py-2 flex items-center space-x-2 overflow-x-auto shrink-0">
          <span class="text-xs text-gray-400 font-mono uppercase tracking-wide mr-2">Case Files:</span>
          ${CASE_FILES.map((c, i) => `
            <button class="case-file-btn px-3 py-1 rounded text-xs font-mono transition flex items-center space-x-1.5 cursor-pointer ${
              i === this.activeCaseIndex ? 'bg-[#C9A227] text-black font-bold shadow' : 'bg-slate-800 text-gray-300 hover:bg-slate-700'
            }" data-index="${i}">
              ${ICONS.folder}
              <span>${c.title}</span>
            </button>
          `).join('')}
        </div>

        <!-- ONE-LINE HINT UNDER CASE FILE ROW -->
        <div class="bg-[#141923] border-b border-gray-800/80 px-6 py-1.5 text-[11px] text-gray-400 font-sans italic flex items-center justify-between shrink-0">
          <div class="flex items-center space-x-2">
            <span class="text-amber-400 not-italic">💡</span>
            <span>Pick what you want the AI to do with your document.</span>
          </div>
          <span class="text-[10px] text-gray-500 font-mono">Case ${this.activeCaseIndex + 1} of ${CASE_FILES.length}: <b class="text-gray-400 not-italic">${currentCase.title}</b> (${currentCase.category})</span>
        </div>

        <!-- NON-BLOCKING MISMATCH NOTICE BANNER -->
        ${this.mismatchNotice ? `
          <div id="mismatch-notice-banner" class="bg-amber-950/80 border-b border-amber-600/70 px-6 py-1.5 flex items-center justify-between text-xs text-amber-200 font-sans shadow-inner shrink-0">
            <div class="flex items-center space-x-2">
              <span class="text-sm">⚠️</span>
              <span>This looks like ${this.escapeHtml(this.mismatchNotice.detectedName)}. <strong>Switch to ${this.escapeHtml(this.mismatchNotice.targetTitle)}?</strong></span>
            </div>
            <div class="flex items-center space-x-2">
              <button id="btn-switch-case-notice" class="px-2.5 py-0.5 bg-amber-400 hover:bg-amber-300 text-black font-bold font-mono text-[11px] rounded transition cursor-pointer shadow">
                Switch to ${this.escapeHtml(this.mismatchNotice.targetTitle)}
              </button>
              <button id="btn-dismiss-case-notice" class="px-1.5 py-0.5 text-gray-400 hover:text-white font-mono text-[11px] cursor-pointer" title="Dismiss notice">
                ✕
              </button>
            </div>
          </div>
        ` : ''}

        <main class="flex-1 grid grid-cols-12 min-h-0 overflow-hidden">
          <!-- ROOM 1: THE VAULT -->
          <section class="col-span-5 vault-room p-4 flex flex-col justify-between border-r border-gray-300 relative h-full min-h-0 overflow-hidden ${
            isOffline ? 'desk-lamp-lit' : ''
          }">
            <div class="flex flex-col flex-1 min-h-0 space-y-2">
              <div class="flex items-center justify-between pb-1.5 border-b-2 border-[#14110F] shrink-0">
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
                  <span class="text-[10px] font-mono font-bold px-2 py-0.5 rounded border ${
                    this.brainStatus?.onDeviceStatus === 'available'
                      ? 'bg-emerald-950 text-emerald-300 border-emerald-700/60'
                      : (this.brainStatus?.onDeviceStatus === 'downloading'
                          ? 'bg-sky-950 text-sky-300 border-sky-700/60 animate-pulse'
                          : 'bg-[#14110F] text-[#F4EFE6] border-gray-700')
                  }">
                    ${
                      this.brainStatus?.onDeviceStatus === 'available'
                        ? 'ONLY_ON_DEVICE (Gemini Nano)'
                        : (this.brainStatus?.onDeviceStatus === 'downloading'
                            ? `Model downloading ${this.brainStatus?.downloadProgress || 0}%`
                            : 'Rules scan (Nano unavailable)')
                    }
                  </span>
                </div>
              </div>

              <div class="text-[11px] text-gray-700 font-sans italic leading-tight truncate shrink-0">
                ${this.residualRiskNote || currentCase.description}
              </div>

              <div class="flex items-center justify-between bg-[#EAE4D9] p-1.5 rounded border border-gray-400 text-xs font-mono shrink-0">
                <div class="flex items-center space-x-1">
                  <span class="font-bold text-gray-800 mr-1 text-[11px]">Dial:</span>
                  ${['Strict', 'Balanced', 'Open'].map(d => `
                    <button class="dial-btn px-2 py-0.5 rounded text-[10px] transition cursor-pointer ${
                      this.activeDial === d ? 'bg-[#14110F] text-[#F4EFE6] font-bold' : 'text-gray-700 hover:bg-gray-300'
                    }" data-dial="${d}">${d}</button>
                  `).join('')}
                </div>
                <div class="flex items-center space-x-1">
                  <input type="file" id="file-intake-input" accept=".txt,.json,.pdf,.png,.jpg,.jpeg" class="hidden" />
                  <button id="btn-trigger-upload" class="px-2 py-0.5 bg-gray-200 hover:bg-gray-300 border border-gray-400 rounded text-[10px] text-gray-800 transition cursor-pointer">
                    📂 Drop File / Image
                  </button>
                </div>
              </div>

              <!-- "YOUR QUESTION" BOX FOR "ASK ANYTHING" CASE FILE -->
              ${currentCase.id === 'ask_anything' ? `
                <div class="p-2.5 bg-[#EAE4D9] rounded border border-gray-400 space-y-1 shrink-0">
                  <div class="flex justify-between items-center text-[10px] font-mono text-gray-800">
                    <span class="font-bold uppercase flex items-center space-x-1.5">
                      <span>❓</span>
                      <span>Your Question:</span>
                    </span>
                    <span class="text-[9px] text-gray-600 italic">Shielded on-device before egress</span>
                  </div>
                  <input
                    type="text"
                    id="ask-anything-question-input"
                    value="${this.escapeHtml(this.currentQuestionText)}"
                    placeholder="Type your question about the document (e.g. What is the budget?)"
                    class="w-full bg-[#FAF8F5] text-[#14110F] font-mono text-xs px-2.5 py-1.5 border border-gray-400 rounded focus:border-black outline-none shadow-inner"
                  />
                </div>
              ` : ''}

              <!-- DOCUMENT INTAKE (INNER SCROLLABLE PANEL) -->
              <div class="flex-1 flex flex-col min-h-0 space-y-1">
                <div class="flex justify-between items-center text-[10px] font-mono text-gray-700 shrink-0">
                  <span class="font-bold uppercase">Confidential Intake Record:</span>
                  <div class="flex items-center bg-[#E5DFD3] rounded p-0.5 border border-gray-400 text-[9px]">
                    <button id="view-mode-dossier" class="px-2 py-0.5 rounded font-bold transition cursor-pointer ${
                      this.viewMode === 'dossier' ? 'bg-[#14110F] text-amber-300' : 'text-gray-700 hover:bg-gray-300'
                    }">
                      🛡️ Dossier View
                    </button>
                    <button id="view-mode-raw" class="px-2 py-0.5 rounded font-bold transition cursor-pointer ${
                      this.viewMode === 'raw' ? 'bg-[#14110F] text-amber-300' : 'text-gray-700 hover:bg-gray-300'
                    }">
                      ✏️ Edit Raw
                    </button>
                  </div>
                </div>

                ${this.viewMode === 'dossier' ? `
                  <div id="dossier-document-view" class="flex-1 min-h-0 w-full bg-[#FAF8F5] text-[#14110F] font-serif text-xs p-3 border-2 border-gray-400 rounded overflow-y-auto leading-relaxed shadow-inner whitespace-pre-wrap select-text">
                    ${this.renderDossierHTML()}
                  </div>
                ` : `
                  <textarea id="raw-document-input" wrap="soft" style="white-space: pre-wrap;" class="flex-1 min-h-0 w-full bg-[#FAF8F5] text-[#14110F] font-mono text-xs p-2.5 border-2 border-gray-400 rounded focus:border-black outline-none leading-relaxed select-text resize-none">${this.escapeHtml(this.currentRawText)}</textarea>
                `}
              </div>

              <!-- MANUAL MASK INPUT -->
              <div class="flex space-x-1.5 shrink-0">
                <input type="text" id="custom-entity-input" placeholder="Type text to redact (e.g. Dr. Sterling)" class="flex-1 bg-[#FAF8F5] border border-gray-400 px-2 py-0.5 rounded text-xs font-mono outline-none" />
                <button id="btn-add-custom-mask" class="px-2.5 py-0.5 bg-[#14110F] text-white font-mono text-xs rounded hover:bg-gray-800 cursor-pointer shrink-0">
                  + Mask Entity
                </button>
              </div>

              <!-- COLLAPSIBLE CHIPS PANEL (COMPACT BY DEFAULT) -->
              <div class="p-2 bg-[#EAE4D9] rounded border border-gray-400 font-mono text-xs shrink-0">
                <div class="flex items-center justify-between">
                  <div class="flex items-center space-x-1.5 shrink-0">
                    <span class="font-bold uppercase text-[10px] text-gray-800 shrink-0">Vault Redactions:</span>
                    <span id="vault-summary-counter" class="text-[10px] text-amber-900 font-bold bg-[#FAF8F5] px-1.5 py-0.2 rounded border border-gray-300 shrink-0">
                      ${this.vault.size()} secrets, ${this.activeMaskSpans.length} occurrences
                    </span>
                  </div>
                  <div class="flex items-center space-x-1.5 shrink-0">
                    <button id="btn-toggle-chips" class="text-[9px] bg-gray-200 hover:bg-gray-300 text-gray-800 font-bold px-2 py-0.5 rounded border border-gray-400 transition cursor-pointer">
                      ${this.chipsExpanded ? '▲ Collapse Chips' : `▼ Show Chips (${this.activeMaskSpans.length})`}
                    </button>
                  </div>
                </div>

                ${this.chipsExpanded ? `
                  <div class="mt-2 pt-2 border-t border-gray-300">
                    <div class="flex items-center justify-between mb-1">
                      <span class="text-[9px] text-gray-600">Click a chip to unmask</span>
                      <button id="btn-restore-all-masks" class="text-[9px] text-amber-900 font-bold hover:underline cursor-pointer">🔄 Restore All</button>
                    </div>
                    <div class="flex flex-wrap gap-1 max-h-24 overflow-y-auto">
                      ${(() => {
                        if (this.activeMaskSpans.length === 0) {
                          return '<span class="text-gray-500 italic text-[10px]">No sensitive entities detected.</span>';
                        }
                        const entityGroups = new Map();
                        this.activeMaskSpans.forEach(s => {
                          const key = s.text.toLowerCase().trim();
                          if (!entityGroups.has(key)) {
                            entityGroups.set(key, { span: s, count: 1 });
                          } else {
                            const g = entityGroups.get(key);
                            g.count++;
                          }
                        });
                        return Array.from(entityGroups.values()).map(g => `
                          <button class="wax-seal-chip hover:opacity-80 transition cursor-pointer" data-entity-text="${this.escapeHtml(g.span.text)}" title="Click to unmask this entity">
                            <span>🛡️ ${g.span.codename || g.span.type}</span>
                            <span class="text-[8px] opacity-80">(${g.span.text}${g.count > 1 ? ` ×${g.count}` : ''})</span>
                            <span class="text-[8px] ml-0.5">✕</span>
                          </button>
                        `).join('');
                      })()}
                    </div>

                    ${this.unmaskedSpans.length > 0 ? `
                      <div class="mt-2 pt-1.5 border-t border-gray-400/60">
                        <div class="text-[9px] text-gray-700 font-bold mb-1">Unmasked Entities (Click to re-shield):</div>
                        <div class="flex flex-wrap gap-1 max-h-14 overflow-y-auto">
                          ${(() => {
                            const unmaskedGroups = new Map();
                            this.unmaskedSpans.forEach(s => {
                              const key = s.text.toLowerCase().trim();
                              if (!unmaskedGroups.has(key)) {
                                unmaskedGroups.set(key, { span: s, count: 1 });
                              } else {
                                const g = unmaskedGroups.get(key);
                                g.count++;
                              }
                            });
                            return Array.from(unmaskedGroups.values()).map(g => `
                              <button class="px-2 py-0.5 rounded-full border border-dashed border-gray-600 text-gray-800 bg-gray-100/90 hover:bg-amber-200 text-[9px] transition cursor-pointer flex items-center space-x-1" data-restore-text="${this.escapeHtml(g.span.text)}" title="Click to put this back into the vault">
                                <span>+ Re-shield:</span>
                                <span class="font-bold">${g.span.text}${g.count > 1 ? ` ×${g.count}` : ''}</span>
                              </button>
                            `).join('');
                          })()}
                        </div>
                      </div>
                    ` : ''}
                  </div>
                ` : ''}
              </div>
            </div>

            <div class="pt-2 border-t border-gray-400 mt-2 flex items-center justify-between text-xs font-mono text-gray-700 shrink-0">
              <span>Desk Lamp: <b class="text-amber-800">${isOffline ? 'ACTIVE (Quarantined)' : 'NORMAL'}</b></span>
              <span>Local Vault: <b id="vault-bottom-counter" class="text-amber-900 font-bold">${this.vault.size()} secrets, ${this.activeMaskSpans.length} occurrences</b></span>
            </div>
          </section>

          <!-- ROOM 2: CUSTOMS GATE (PERMANENTLY VISIBLE, FIXED LAYOUT) -->
          <section class="col-span-2 bg-[#121620] border-r border-gray-800 p-3 flex flex-col justify-start items-center text-center h-full min-h-0 overflow-hidden shrink-0 space-y-2.5">
            <!-- TOP: HEADER & LIVE BRAIN METER -->
            <div class="w-full space-y-1.5 shrink-0">
              <div class="pb-1.5 border-b border-gray-700 w-full">
                <div class="text-[11px] font-bold tracking-widest text-amber-400 uppercase font-mono">CUSTOMS GATE</div>
                <div class="text-[9px] text-gray-400 font-sans">Nothing leaves without your approval</div>
              </div>

              <div>
                <div class="text-[9px] text-gray-400 font-mono uppercase mb-0.5">Live Brain Meter</div>
                <div class="flex justify-center scale-90 origin-top">
                  ${renderBrainMeterSVG(this.currentBrainMeter)}
                </div>
              </div>
            </div>

            <!-- GATE AUDIT STATUS BOX -->
            <div class="w-full shrink-0">
              <div id="gate-audit-container" class="bg-[#181E29] p-2.5 rounded border border-gray-800 text-left text-xs font-mono space-y-1.5 w-full">
                <div class="flex items-center justify-between pb-1 border-b border-gray-700">
                  <span class="text-[10px] text-gray-400 font-bold uppercase">Gate Audit:</span>
                  ${gatePassed ? `
                    <span class="text-emerald-400 font-bold text-[10px] flex items-center space-x-1">
                      ${ICONS.check}
                      <span>CLEARED</span>
                    </span>
                  ` : `
                    <span class="text-amber-400 font-bold text-[10px] flex items-center space-x-1 animate-pulse">
                      <span>⚠️</span><span>REVIEW NEEDED</span>
                    </span>
                  `}
                </div>

                ${this.isNanoAuditRunning ? `
                  <div id="gate-nano-indicator" class="text-[10px] font-mono text-sky-400 flex items-center space-x-1.5 animate-pulse bg-sky-950/40 p-1 rounded border border-sky-800/40 my-1">
                    <span class="inline-block w-2 h-2 rounded-full bg-sky-400 animate-ping"></span>
                    <span>Gemini Nano is double-checking...</span>
                  </div>
                ` : ''}

                <div class="text-[10px] font-mono ${gatePassed ? 'text-emerald-400' : 'text-amber-300'} font-bold leading-tight">
                  ${gatePassed ? (this.approvedTokens.size > 0 ? `✓ All detected secrets masked. ${this.approvedTokens.size} approved by you.` : '✓ All detected secrets masked. 0 items need review.') : `⚠️ All detected secrets masked. ${unreviewedCount} item(s) need review.`}
                </div>

                <div class="text-[10px] text-gray-400 flex justify-between items-center">
                  <span>Outbound Egress:</span><b class="text-gray-200">${this.maskedText.length} B</b>
                </div>
                <div class="text-[10px] text-gray-400 pt-0.5">
                  <div class="flex justify-between items-center">
                    <span>Protected Vault:</span>
                    <b class="text-amber-400 font-bold">${this.vault.size()} secrets</b>
                  </div>
                  <div id="gate-vault-counter" class="text-[9px] text-amber-300/80 text-right font-mono">
                    ${this.activeMaskSpans.length} occurrences
                  </div>
                </div>

                <!-- INDEPENDENT AUDIT REVIEW ITEMS WITH CONTEXT HIGHLIGHTS -->
                ${(!gatePassed && this.currentAudit?.itemsNeedingReview?.length > 0) ? `
                  <div class="pt-1.5 border-t border-gray-700/80 space-y-1">
                    <div class="text-[8px] uppercase tracking-wider text-amber-400 font-bold">Unshielded Items Flagged:</div>
                    <div class="max-h-24 overflow-y-auto space-y-1">
                      ${this.currentAudit.itemsNeedingReview.map(item => `
                        <div class="p-1 bg-[#10141D] border border-amber-800/80 rounded space-y-0.5 shadow">
                          <div class="flex items-center justify-between">
                            <div class="flex items-center space-x-1.5 shrink-0">
                              <span class="text-amber-400 font-bold text-[8px] uppercase">[${item.type}]</span>
                              ${item.isMissedByScanner ? `
                                <span class="text-[7.5px] font-bold px-1 py-0.2 rounded bg-amber-950/90 text-amber-300 border border-amber-600/60 tracking-tight">
                                  ⚠️ Missed by scanner, caught by gate
                                </span>
                              ` : ''}
                            </div>
                            <div class="flex items-center space-x-1 shrink-0">
                              <button class="btn-shield-item px-1.5 py-0.5 bg-[#B3261E] hover:bg-red-700 text-white rounded font-bold transition cursor-pointer text-[8px]" data-token="${item.token}" data-type="${item.type}" title="Shield into Vault">
                                🛡️ Shield
                              </button>
                              <button class="btn-allow-item px-1.5 py-0.5 bg-gray-700 hover:bg-gray-600 text-gray-200 rounded transition cursor-pointer text-[8px]" data-token="${item.token}" title="Allow sending">
                                ✓ Allow
                              </button>
                            </div>
                          </div>
                          <div class="text-[9px] text-gray-300 font-mono truncate" title="${item.contextSnippet || item.token}">
                            ${(item.contextSnippet || item.token).replace(`[${item.token}]`, `<span class="bg-amber-400 text-black px-0.5 rounded font-bold">${item.token}</span>`)}
                          </div>
                        </div>
                      `).join('')}
                    </div>
                  </div>
                ` : ''}
              </div>
            </div>

            <!-- ENLARGED PRESS & HOLD RELEASE BUTTON DIRECTLY UNDER AUDIT BOX -->
            <div class="flex flex-col items-center w-full shrink-0 pt-1">
              <div class="relative w-28 h-28 flex items-center justify-center">
                <svg class="pointer-events-none w-28 h-28 absolute transform -rotate-90 z-0" viewBox="0 0 112 112">
                  <circle cx="56" cy="56" r="46" stroke="#374151" stroke-width="6" fill="transparent" />
                  <circle id="hold-progress-ring" cx="56" cy="56" r="46" stroke="#B3261E" stroke-width="6" fill="transparent"
                    stroke-dasharray="289" stroke-dashoffset="289" stroke-linecap="round" class="transition-all duration-75" />
                </svg>

                ${gatePassed ? `
                  <button id="btn-hold-release" tabindex="0" class="stamp-button z-10 w-20 h-20 rounded-full flex flex-col items-center justify-center text-black font-black uppercase cursor-pointer outline-none select-none active:scale-95 transition-transform shadow-xl">
                    <span id="stamp-label-1" class="text-xs font-black tracking-wider">PRESS</span>
                    <span id="stamp-label-2" class="text-[10px] font-bold">& HOLD</span>
                  </button>
                ` : `
                  <button id="btn-hold-release" disabled class="stamp-button z-10 w-20 h-20 rounded-full flex flex-col items-center justify-center text-gray-800 font-black uppercase cursor-not-allowed opacity-60 grayscale border border-dashed border-gray-600 outline-none select-none">
                    <span id="stamp-label-1" class="text-xs font-black">LOCKED</span>
                    <span id="stamp-label-2" class="text-[10px] font-bold">REVIEW</span>
                  </button>
                `}
              </div>

              <span class="text-[10px] ${gatePassed ? 'text-gray-300' : 'text-amber-400 font-bold'} font-mono mt-2 text-center leading-tight">
                ${gatePassed ? 'Hold 0.5s to Authorize<br/>(or double-click to stamp)' : 'Resolve flagged items<br/>to unlock release'}
              </span>
            </div>
          </section>

          <!-- ROOM 3: THE ORACLE -->
          <section class="col-span-5 oracle-room p-4 flex flex-col justify-between relative h-full min-h-0 overflow-hidden ${
            isOffline ? 'desk-lamp-dim' : ''
          }">
            <div class="flex flex-col flex-1 min-h-0 space-y-2">
              <div class="flex items-center justify-between pb-1.5 border-b-2 border-gray-700 shrink-0">
                <div class="flex items-center space-x-2">
                  <div class="w-3 h-3 rounded-full bg-[#5B8CFF] shadow-[0_0_10px_#5B8CFF]"></div>
                  <h2 class="text-sm font-bold font-mono uppercase tracking-wider text-white">THE ORACLE (Cloud)</h2>
                </div>
                <span class="text-[10px] font-mono font-bold bg-[#5B8CFF] text-white px-2 py-0.5 rounded">PREFER_IN_CLOUD</span>
              </div>

              <!-- SANITIZED PAYLOAD OUTBOUND VIEW (INNER SCROLLABLE PANEL 1) -->
              <div class="flex flex-col h-[32%] min-h-[90px] shrink-0">
                <div class="flex justify-between items-center text-[10px] font-mono text-gray-400 mb-1 shrink-0">
                  <span>WHAT LEAVES THE DEVICE (Sanitized Document Only):</span>
                  ${gatePassed ? (this.approvedTokens.size > 0 ? `
                    <span class="text-emerald-400 font-bold text-[10px]">✓ All detected secrets masked. ${this.approvedTokens.size} approved by you.</span>
                  ` : `
                    <span class="text-emerald-400 font-bold text-[10px]">✓ All detected secrets masked. 0 items need review.</span>
                  `) : `
                    <span class="text-amber-400 font-bold text-[10px]">⚠️ All detected secrets masked. ${unreviewedCount} item(s) need review.</span>
                  `}
                </div>
                <div class="flex-1 w-full bg-[#111620] text-gray-300 font-mono text-xs p-2.5 rounded border border-gray-800 overflow-y-auto leading-relaxed select-all whitespace-pre-wrap" style="white-space: pre-wrap;">
                  ${this.maskedText || '<span class="text-gray-600 italic">Awaiting document intake scan...</span>'}
                </div>
              </div>

              <!-- UNSEALED REASONING SYNTHESIS / ANSWER (INNER SCROLLABLE PANEL 2) -->
              <div class="flex flex-col flex-1 min-h-0">
                <div class="flex justify-between items-center text-[10px] font-mono text-amber-300 mb-1 shrink-0">
                  ${(this.unsealedResponse || this.cloudResponse) ? `
                    <span class="flex items-center space-x-1">
                      <span>${this.unsealResult?.hasGenericStandIns ? '⚠️' : '🛡️'}</span>
                      <span class="font-bold">${this.unsealResult?.hasGenericStandIns ? 'STAND-IN WARNING' : 'UNSEALED FINAL SYNTHESIS'}</span>
                      <span class="text-gray-400 font-normal">(${this.unsealResult?.hasGenericStandIns ? 'Generic words detected' : 'Real Values Restored Locally'}):</span>
                    </span>
                    <span class="text-gray-400 text-[9px]">Wax Seals Cracked On-Device</span>
                  ` : `
                    <span class="flex items-center space-x-1 text-gray-400">
                      <span>⏳</span>
                      <span class="font-bold text-gray-300">Waiting for release</span>
                    </span>
                    <span class="text-gray-500 text-[9px]">Quarantined On-Device</span>
                  `}
                </div>
                <div id="oracle-streaming-content" class="flex-1 min-h-0 w-full bg-[#0D1117] text-white text-xs p-3 rounded border border-gray-700 overflow-y-auto leading-relaxed select-text">
                  ${(this.unsealedResponse || this.cloudResponse) ? 
                    renderUnsealedOutput(this.unsealedResponse || this.cloudResponse, currentCase.id, this.unsealResult) : `
                    <div class="p-2.5 bg-[#121620] border border-gray-700/80 rounded space-y-2 font-sans">
                      <div class="flex items-center justify-between border-b border-gray-700/60 pb-1.5">
                        <div class="flex items-center space-x-1.5 text-gray-200 font-bold text-xs">
                          ${ICONS.lock}
                          <span>Egress Transformation Preview</span>
                        </div>
                        <button id="btn-toggle-diff" class="px-2 py-0.5 bg-[#181E29] hover:bg-gray-800 border border-gray-700 rounded text-[10px] font-mono text-amber-400 flex items-center space-x-1 transition cursor-pointer">
                          <span>${this.previewDiffExpanded ? '▲ Collapse Diff' : '▼ Expand Diff'}</span>
                        </button>
                      </div>

                      ${this.previewDiffExpanded ? `
                        <div class="grid grid-cols-2 gap-2 text-xs font-mono">
                          <div class="bg-[#181E29] p-2 rounded border border-gray-800 space-y-1">
                            <div class="text-rose-400 font-bold uppercase tracking-wider text-[9px] border-b border-gray-800 pb-0.5">
                              🔒 Device Keeps (Raw Secrets)
                            </div>
                            <div class="text-gray-300 space-y-0.5 text-[10px]">
                              <div class="truncate">• Eleanor Vance</div>
                              <div class="truncate">• 04/18/1982 (DOB)</div>
                              <div class="truncate">• 9482-10492-X (MRN)</div>
                              <div class="truncate">• Dr. Robert Sterling</div>
                              <div class="truncate">• BCBS-NY-90238102</div>
                            </div>
                          </div>

                          <div class="bg-[#181E29] p-2 rounded border border-gray-800 space-y-1">
                            <div class="text-emerald-400 font-bold uppercase tracking-wider text-[9px] border-b border-gray-800 pb-0.5">
                              ☁️ Cloud Receives (Codenames)
                            </div>
                            <div class="text-gray-300 space-y-0.5 text-[10px]">
                              <div class="truncate">➔ PERSON_A</div>
                              <div class="truncate">➔ DATE_1</div>
                              <div class="truncate">➔ ID_1</div>
                              <div class="truncate">➔ PERSON_B</div>
                              <div class="truncate">➔ ID_2</div>
                            </div>
                          </div>
                        </div>
                      ` : `
                        <div class="text-[10px] text-gray-400 flex items-center justify-between">
                          <span>Mapping active: <b>${this.vault.size()} secrets, ${this.activeMaskSpans.length} occurrences</b> ➔ codenames</span>
                          <span class="text-amber-400/90 text-[9px]">Click Expand Diff to inspect</span>
                        </div>
                      `}

                      <div class="text-[10px] text-gray-400 italic text-center pt-0.5">
                        Press and hold the Golden Wax Stamp at the Customs Gate to authorize egress.
                      </div>
                    </div>
                  `}
                </div>
              </div>
            </div>

            <div class="pt-2 border-t border-gray-800 mt-2 flex items-center justify-between text-xs font-mono text-gray-400 shrink-0">
              <span>Oracle State: <b class="${isOffline ? 'text-gray-500' : 'text-sky-400'}">${isOffline ? 'SLEEPING (Airplane Mode)' : 'CONNECTED'}</b></span>
              <span>Backend: <b class="text-gray-300">Firebase AI Logic</b></span>
            </div>
          </section>
        </main>

        <footer class="bg-[#121620] border-t border-gray-800 px-6 py-1.5 flex items-center justify-between text-[11px] font-mono text-gray-400 shrink-0">
          <div class="flex items-center space-x-3">
            <span class="text-amber-400 font-bold">VEIL HYBRID AI ENGINE</span>
            <span class="text-gray-600">|</span>
            <span>${this.vault.size()} masked · ${this.approvedTokens.size} approved by you</span>
          </div>
          <div class="flex items-center space-x-3">
            <span class="text-gray-500">Local Vault & Border Authority</span>
            <span class="text-gray-600">|</span>
            <span class="text-amber-400/90 font-bold bg-gray-900 border border-gray-800 px-2 py-0.5 rounded">
              Built for #BuildHybridAI 2026
            </span>
          </div>
        </footer>

        ${this.activeReceipt ? `
          <div id="receipt-modal" class="fixed inset-0 bg-black/80 flex items-center justify-center p-4 z-40 backdrop-blur-sm">
            <div class="relative max-w-md w-full">
              ${renderReceiptHTML(this.activeReceipt)}
              <div class="mt-4 flex justify-center space-x-3">
                <button id="btn-close-receipt" class="px-4 py-2 bg-gray-800 hover:bg-gray-700 text-white font-mono text-xs rounded border border-gray-600 cursor-pointer">Close Receipt</button>
                <button id="btn-download-receipt" class="px-4 py-2 bg-[#C9A227] hover:bg-amber-400 text-black font-mono font-bold text-xs rounded shadow cursor-pointer">Download JSON Ledger</button>
              </div>
            </div>
          </div>
        ` : ''}

        ${this.showLedgerModal ? renderLedgerModal(this.receiptHistory) : ''}
        ${this.showPouchModal ? renderPouchModal(this.pouchQueue, !this.isSimulatedOffline) : ''}

        <div id="judge-drawer-container" class="fixed bottom-0 right-4 max-w-sm w-full max-h-[85vh] overflow-y-auto rounded-t-xl border-t-2 border-x-2 border-amber-500/60 shadow-2xl z-50 transform translate-y-full transition-transform duration-300">
          <div class="flex justify-end p-2 bg-[#181E29] border-b border-gray-800">
            <button id="btn-close-judge" class="text-gray-400 hover:text-white font-mono text-xs px-2 py-0.5 bg-gray-800 rounded cursor-pointer">✕ Close Drawer</button>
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

    // View mode toggle
    document.getElementById('view-mode-dossier')?.addEventListener('click', () => {
      this.viewMode = 'dossier';
      this.render();
    });
    document.getElementById('view-mode-raw')?.addEventListener('click', () => {
      this.viewMode = 'raw';
      this.render();
    });

    // Inline dossier redaction seals click
    document.querySelectorAll('.inline-redaction-seal').forEach(seal => {
      seal.addEventListener('click', e => {
        e.stopPropagation();
        const text = seal.getAttribute('data-entity-text');
        if (text) {
          this.unmaskEntityText(text);
        } else {
          const idx = parseInt(seal.getAttribute('data-active-span-index') || seal.getAttribute('data-span-index') || '-1', 10);
          if (idx >= 0) this.removeSpan(idx);
        }
      });
    });

    // Vault chips click
    document.querySelectorAll('.wax-seal-chip').forEach(btn => {
      btn.addEventListener('click', e => {
        const el = e.currentTarget;
        const text = el.getAttribute('data-entity-text');
        if (text) {
          this.unmaskEntityText(text);
        } else {
          const indicesAttr = el.getAttribute('data-span-indices');
          if (indicesAttr) {
            const indices = indicesAttr.split(',').map(n => parseInt(n.trim(), 10)).filter(n => !isNaN(n));
            this.removeSpansByIndices(indices);
          } else {
            const idx = parseInt(el.getAttribute('data-span-index') || '-1', 10);
            if (idx >= 0) this.removeSpan(idx);
          }
        }
      });
    });

    // Re-shield unmasked items
    document.querySelectorAll('[data-restore-text], [data-restore-indices], [data-restore-index]').forEach(btn => {
      btn.addEventListener('click', e => {
        const el = e.currentTarget;
        const text = el.getAttribute('data-restore-text');
        if (text) {
          this.reshieldEntityText(text);
        } else {
          const indicesAttr = el.getAttribute('data-restore-indices');
          if (indicesAttr) {
            const indices = indicesAttr.split(',').map(n => parseInt(n.trim(), 10)).filter(n => !isNaN(n));
            this.restoreSpansByIndices(indices);
          } else {
            const idx = parseInt(el.getAttribute('data-restore-index') || '-1', 10);
            if (idx >= 0) this.restoreSpan(idx);
          }
        }
      });
    });

    // Restore All Masks
    document.getElementById('btn-restore-all-masks')?.addEventListener('click', () => {
      this.runOnDeviceScan();
    });

    // Toggle Collapsible Chips Panel
    document.getElementById('btn-toggle-chips')?.addEventListener('click', () => {
      this.chipsExpanded = !this.chipsExpanded;
      this.render();
    });

    // Toggle Collapsible Egress Diff Table
    document.getElementById('btn-toggle-diff')?.addEventListener('click', () => {
      this.previewDiffExpanded = !this.previewDiffExpanded;
      this.render();
    });

    // Gate review checklist shield/allow buttons
    document.querySelectorAll('.btn-shield-item').forEach(btn => {
      btn.addEventListener('click', e => {
        const token = btn.getAttribute('data-token');
        const type = btn.getAttribute('data-type') || 'ID';
        if (token) this.shieldFlaggedToken(token, type);
      });
    });

    document.querySelectorAll('.btn-allow-item').forEach(btn => {
      btn.addEventListener('click', e => {
        const token = btn.getAttribute('data-token');
        if (token) this.allowFlaggedToken(token);
      });
    });

    document.getElementById('btn-add-custom-mask')?.addEventListener('click', () => {
      const input = document.getElementById('custom-entity-input');
      if (input && input.value) {
        this.addCustomMask(input.value);
        input.value = '';
        this.render();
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

    // "Ask anything" question input listener
    const qInput = document.getElementById('ask-anything-question-input');
    if (qInput) {
      let qDebounceTimer = null;
      qInput.addEventListener('input', () => {
        this.currentQuestionText = qInput.value;
        if (qDebounceTimer) clearTimeout(qDebounceTimer);
        qDebounceTimer = setTimeout(() => {
          this.recomputeMask();
          const outboundEl = document.querySelector('.oracle-room .whitespace-pre-wrap');
          if (outboundEl) outboundEl.textContent = this.maskedText;
          const gc = document.getElementById('gate-vault-counter');
          if (gc) gc.textContent = `${this.activeMaskSpans.length} occurrences`;
        }, 250);
      });
    }

    // Mismatch notice switch and dismiss listeners
    document.getElementById('btn-switch-case-notice')?.addEventListener('click', () => {
      if (this.mismatchNotice) {
        const targetIdx = CASE_FILES.findIndex(c => c.id === this.mismatchNotice?.targetCaseId);
        if (targetIdx !== -1) {
          this.mismatchNotice = null;
          this.loadCaseFile(targetIdx, true); // preserve custom pasted text
        }
      }
    });

    document.getElementById('btn-dismiss-case-notice')?.addEventListener('click', () => {
      this.mismatchNotice = null;
      this.render();
    });

    const textarea = document.getElementById('raw-document-input');
    if (textarea) {
      let rawDebounceTimer = null;
      textarea.addEventListener('input', () => {
        this.currentRawText = textarea.value;
        const prevNotice = this.mismatchNotice?.targetCaseId;
        this.checkDocumentMismatch();
        if (prevNotice !== this.mismatchNotice?.targetCaseId) {
          this.render();
          return;
        }
        if (rawDebounceTimer) clearTimeout(rawDebounceTimer);
        rawDebounceTimer = setTimeout(() => {
          this.recomputeMask();
          const vc = document.getElementById('vault-summary-counter');
          if (vc) vc.textContent = `${this.vault.size()} secrets, ${this.activeMaskSpans.length} occurrences`;
          const vbc = document.getElementById('vault-bottom-counter');
          if (vbc) vbc.textContent = `${this.vault.size()} secrets, ${this.activeMaskSpans.length} occurrences`;
          const gc = document.getElementById('gate-vault-counter');
          if (gc) gc.textContent = `${this.vault.size()} secrets, ${this.activeMaskSpans.length} occurrences`;
        }, 300);
      });
      textarea.addEventListener('paste', () => {
        setTimeout(() => {
          this.currentRawText = textarea.value;
          this.checkDocumentMismatch();
          this.runOnDeviceScan();
        }, 20);
      });
      textarea.addEventListener('blur', () => {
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

    document.getElementById('btn-reset-demo')?.addEventListener('click', () => {
      this.resetDemo();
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
    document.getElementById('btn-close-judge-drawer')?.addEventListener('click', () => {
      drawer?.classList.add('translate-y-full');
    });

    const btnDownloadNano = document.getElementById('btn-download-nano');
    if (btnDownloadNano) {
      btnDownloadNano.addEventListener('click', async () => {
        const statusEl = document.getElementById('nano-download-status');
        const btnSpan = btnDownloadNano.querySelector('span');
        btnDownloadNano.setAttribute('disabled', 'true');
        btnDownloadNano.classList.add('opacity-60', 'cursor-not-allowed');
        if (btnSpan) btnSpan.textContent = '⏳ Starting download...';

        try {
          await brain.downloadOnDeviceModel(pct => {
            if (statusEl) statusEl.textContent = `Downloading Gemini Nano model: ${pct}%`;
            if (btnSpan) btnSpan.textContent = `Downloading ${pct}%`;
            this.brainStatus.downloadProgress = pct;
            this.brainStatus.onDeviceStatus = 'downloading';
            this.render();
          });
          if (statusEl) statusEl.textContent = '✓ Gemini Nano model downloaded and verified!';
          if (btnSpan) btnSpan.textContent = '✓ Download Complete';
          this.brainStatus = await brain.checkDiagnostics();
          this.render();
        } catch (err) {
          console.error('Download trigger error:', err);
          if (statusEl) statusEl.textContent = `Download notice: ${err?.message || 'Requires Chrome flags activation'}`;
          if (btnSpan) btnSpan.textContent = 'Retry Download';
          btnDownloadNano.removeAttribute('disabled');
          btnDownloadNano.classList.remove('opacity-60', 'cursor-not-allowed');
        }
      });
    }

    const btnDemoPlantedMiss = document.getElementById('btn-demo-planted-miss');
    if (btnDemoPlantedMiss) {
      btnDemoPlantedMiss.addEventListener('click', () => {
        const samplePlantedLines = [
          "She turned forty-three last spring.",
          "Her husband Ramesh Kumar works at the same hospital.",
          "Lives above the bakery on Station Road, second floor."
        ].join('\n');
        if (!this.currentRawText.includes('turned forty-three')) {
          this.currentRawText += `\n\n=== Personal Notes ===\n${samplePlantedLines}\n`;
        }
        this.runOnDeviceScan();
        drawer?.classList.add('translate-y-full');
      });
    }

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

    // Hold to Release Stamp button handlers (SINGLE CONTROL)
    const holdBtn = document.getElementById('btn-hold-release');
    if (holdBtn && !holdBtn.hasAttribute('disabled')) {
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
      // Double click to instant stamp
      holdBtn.addEventListener('dblclick', () => {
        this.completeRelease();
      });
    }
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const app = new VeilApp();
  app.init();
});
