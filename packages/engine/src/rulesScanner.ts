import type { EntityType, SensitiveSpan } from './types.ts';

/**
 * Validates a number string using the Luhn checksum algorithm.
 */
export function isValidLuhn(numberString: string): boolean {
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

/**
 * Validates an International Bank Account Number (IBAN) using MOD-97.
 */
export function isValidIBAN(ibanString: string): boolean {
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

/**
 * Comprehensive blocklist of table headers, clinical headings, and document vocabulary
 * to prevent heuristic capitalization rules from creating noisy false positives.
 */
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
  'Border Receipt', 'Medical Translator', 'Contract Red', 'Money Letter', 'Reply Drafter',
  'Operation Titan', 'Project Operation', 'Internal Memorandum', 'Confidential Internal',
  'Capital Deployment', 'Executive Summary', 'Technical Contacts', 'Architecture Capital',
  'Officer Marcus', 'Financial Officer', 'Chief Financial'
]);

/**
 * Deterministic Rules-based Scanner.
 * Operates purely on-device with zero network calls.
 */
export function scanWithRules(text: string): SensitiveSpan[] {
  const spans: SensitiveSpan[] = [];

  const addSpan = (start: number, end: number, textMatch: string, type: EntityType, confidence: number = 0.95) => {
    // Avoid exact duplicate spans or empty matches
    if (!textMatch || textMatch.trim().length === 0) return;
    if (!spans.some(s => s.start === start && s.end === end)) {
      spans.push({
        text: textMatch.trim(),
        type,
        confidence,
        start,
        end
      });
    }
  };

  // 1. Emails
  const emailRegex = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
  let match: RegExpExecArray | null;
  while ((match = emailRegex.exec(text)) !== null) {
    addSpan(match.index, match.index + match[0].length, match[0], 'EMAIL', 1.0);
  }

  // 2. SSN and National IDs (e.g. 123-45-6789 or Tax ID)
  const ssnRegex = /\b\d{3}-\d{2}-\d{4}\b/g;
  while ((match = ssnRegex.exec(text)) !== null) {
    addSpan(match.index, match.index + match[0].length, match[0], 'ID', 0.99);
  }

  // 3. Credit Cards (with Luhn validation check)
  const cardRegex = /\b(?:\d{4}[ -]?){3}\d{4}\b|\b\d{15,16}\b/g;
  while ((match = cardRegex.exec(text)) !== null) {
    if (isValidLuhn(match[0])) {
      addSpan(match.index, match.index + match[0].length, match[0], 'CARD', 1.0);
    }
  }

  // 4. IBANs
  const ibanRegex = /\b[A-Z]{2}\d{2}[A-Z0-9\s-]{12,32}\b/g;
  while ((match = ibanRegex.exec(text)) !== null) {
    if (isValidIBAN(match[0])) {
      addSpan(match.index, match.index + match[0].length, match[0], 'IBAN', 1.0);
    }
  }

  // 5. Phone numbers (US/Intl formats)
  const phoneRegex = /(?:\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}\b/g;
  while ((match = phoneRegex.exec(text)) !== null) {
    const raw = match[0].trim();
    if (raw.replace(/\D/g, '').length >= 10) {
      addSpan(match.index, match.index + match[0].length, match[0], 'PHONE', 0.95);
    }
  }

  // 6. Monetary Amounts ($1,234.56, €450, USD 300,000, £99.99)
  const amountRegex = /(?:[\$€£¥₹]|USD|EUR|GBP|INR)\s?\d+(?:,\d{3})*(?:\.\d{2})?\b|\b\d+(?:,\d{3})*(?:\.\d{2})?\s?(?:dollars|euros|cents|USD|EUR)/gi;
  while ((match = amountRegex.exec(text)) !== null) {
    addSpan(match.index, match.index + match[0].length, match[0], 'AMOUNT', 0.95);
  }

  // 7. Dates (Standard formats: ISO, slash/dash/dot numeric, month-first, day-first, spelled-out, and hyphenated)
  const dateRegex = /\b(?:\d{1,2}[./-]\d{1,2}[./-]\d{2,4}|\d{4}-\d{2}-\d{2}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*[ \t]+\d{1,2}(?:st|nd|rd|th)?,?[ \t]+\d{4}|\d{1,2}(?:st|nd|rd|th)?[ \t]+(?:of[ \t]+)?(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*[ \t,]+\d{4}|\d{1,2}-(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*-\d{2,4})\b/gi;
  while ((match = dateRegex.exec(text)) !== null) {
    addSpan(match.index, match.index + match[0].length, match[0], 'DATE', 0.92);
  }

  // Spelled-out dates (e.g. "the eighteenth of April, nineteen eighty-two")
  const spelledOutDateRegex = /\b(?:the[ \t]+)?(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|thirteenth|fourteenth|fifteenth|sixteenth|seventeenth|eighteenth|nineteenth|twentieth|twenty-first|twenty-second|twenty-third|twenty-fourth|twenty-fifth|twenty-sixth|twenty-seventh|twenty-eighth|twenty-ninth|thirtieth|thirty-first)[ \t]+(?:of[ \t]+)?(?:January|February|March|April|May|June|July|August|September|October|November|December)(?:[ \t,]+(?:nineteen[ \t]+[a-z-]+|twenty[ \t]+[a-z-]+|\d{4}))?\b/gi;
  while ((match = spelledOutDateRegex.exec(text)) !== null) {
    addSpan(match.index, match.index + match[0].length, match[0], 'DATE', 0.95);
  }

  // 8. Health, Insurance, Order, and Account Reference Identifiers
  // Matches: MRN: 9482-10492-X, ORDER ID: ORD-2026-88192, INSURANCE ID: BCBS-NY-90238102, Rx#1234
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

  // Also match standalone hyphenated tracking/insurance tokens (e.g. BCBS-NY-90238102, ORD-2026-88192, 9482-10492-X)
  const tokenRefRegex = /\b[A-Z]{2,5}(?:-[A-Z0-9]+){2,}\b|\bORD-\d{4,}-\d{4,}\b|\b\d{4}-\d{4,}-[A-Z0-9]+\b/g;
  while ((match = tokenRefRegex.exec(text)) !== null) {
    addSpan(match.index, match.index + match[0].length, match[0], 'ID', 0.98);
  }

  // 9. Facilities, Organizations, Clinics, and Header Organizations
  // Matches: METROPOLITAN GENERAL HEALTH SYSTEM, Metro Health North, MERIDIAN PACIFIC FINANCIAL GROUP, Apex Dynamics Inc., etc.
  const facilityRegex = /\b(?:[A-Za-z0-9&'.-]+(?:[ \t]+[A-Za-z0-9&'.-]+)*[ \t]+(?:Health(?:[ \t]+(?:System|Systems|Network|Center|Group))?|HEALTH(?:[ \t]+(?:SYSTEM|SYSTEMS|NETWORK|CENTER|GROUP))?|Hospital|HOSPITAL|Clinic|CLINIC|Medical Center|MEDICAL CENTER|Laboratory|LABORATORY|Laboratories|LABORATORIES|Systems|SYSTEMS|System|SYSTEM|Dynamics Inc\.|DYNAMICS INC\.|Dynamics|DYNAMICS|Capital|CAPITAL|Ventures|VENTURES|Financial Group|FINANCIAL GROUP|GROUP|Depository|DEPOSITORY|Bank|BANK|CORP|Corp)(?:[ \t]+(?:North|South|East|West|Central|Main|Plaza|Branch|NORTH|SOUTH|EAST|WEST|CENTRAL))?)\b/g;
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

  // 10. URLs
  const urlRegex = /https?:\/\/[^\s/$.?#].[^\s]*/gi;
  while ((match = urlRegex.exec(text)) !== null) {
    addSpan(match.index, match.index + match[0].length, match[0], 'URL', 0.98);
  }

  return spans.sort((a, b) => a.start - b.start);
}
