import type { EntityType } from './types.ts';

/**
 * GATE DETECTORS — Independent Egress Security Detectors.
 *
 * ARCHITECTURAL RULE:
 * This module is 100% INDEPENDENT of the on-device scanner (rulesScanner.ts).
 * It uses its own patterns, its own allowlists, and inspects ONLY the outbound
 * document text produced after masking.
 */

export interface DetectorFinding {
  token: string;
  type: EntityType;
  reason: string;
}

/**
 * Medical & general clinical allowlist for capitalized words.
 * Standard lab markers, test names, intervals, and headings must NEVER be flagged as personal names.
 */
export const MEDICAL_AND_COMMON_ALLOWLIST = new Set<string>([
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

const NON_ENTITY_WORDS = new Set<string>([
  'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December',
  'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday',
  'Normal', 'High', 'Elevated', 'Borderline', 'Low', 'Critical', 'Abnormal',
  'Description', 'Interval', 'Value', 'Observed', 'Standard', 'Status', 'Record', 'Impression', 'Notice',
  'Operation', 'Project', 'Titan', 'Plan', 'Internal', 'Memorandum', 'Capital', 'Deployment', 'Summary', 'Contacts', 'Architecture', 'Executive', 'Classification', 'Officer'
]);

/**
 * Helper to check whether a token is a synthetic placeholder codename (e.g., PERSON_A, DATE_1, ID_2, ORG_A).
 * Placeholder codenames must never be treated as unmasked leaks.
 */
export function isPlaceholderCodename(token: string): boolean {
  return /^[A-Z]+_[A-Z0-9]+$/.test(token) || /^(?:PERSON|DATE|ID|ORG|HEALTH|AMOUNT|CARD|IBAN|PHONE|EMAIL|URL|ADDRESS)_[A-Z0-9]+$/i.test(token);
}

/**
 * Validates ID-like tokens:
 * - Must require at least 6 digits mixed with letters or a long digit run.
 * - Never flag plain hyphenated words such as "out-of-range", "follow-up", "pre-diabetes".
 */
export function isValidIdToken(token: string): boolean {
  if (!token) return false;
  // Never flag pure hyphenated words like "out-of-range", "follow-up", "pre-diabetes", "high-risk"
  if (/^[a-zA-Z]+(?:-[a-zA-Z]+)+$/.test(token)) return false;

  // Must contain digits
  if (!/\d/.test(token)) return false;

  // Must have at least 6 digits
  const digits = token.replace(/\D/g, '');
  if (digits.length < 6) return false;

  return true;
}

/**
 * Detector 1: Dates in all common formats, spelled-out dates, and age or birth wording.
 */
export function detectDates(text: string): DetectorFinding[] {
  const findings: DetectorFinding[] = [];
  let match: RegExpExecArray | null;

  // Spelled-out dates (e.g. "the eighteenth of April, nineteen eighty-two", "twenty-third of August, twenty twenty-four")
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

  // Standard Dates in ALL Formats
  const dateRegexes = [
    // Day-first text dates: "18 April 1982", "18th of April, 1982"
    /\b\d{1,2}(?:st|nd|rd|th)?[ \t]+(?:of[ \t]+)?(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)[ \t,]+\d{4}\b/gi,
    // Month-first text dates: "April 18, 1982", "Apr 18, 1982"
    /\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)[ \t]+\d{1,2}(?:st|nd|rd|th)?[ \t,]+\d{4}\b/gi,
    // Numeric slash/dash/dot: "04/18/1982", "18/04/1982", "18.04.1982", "1982-04-18"
    /\b(?:\d{1,2}[./-]\d{1,2}[./-]\d{2,4}|\d{4}-\d{2}-\d{2})\b/g,
    // Hyphenated month: "18-Apr-1982"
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

  // Age or birth wording: "born", "DOB", "turned forty-three", "years old"
  const birthRegex = /\b(?:born(?:[ \t]+on)?|DOB|Date of Birth|birth\s*date)\s*[:#]?[ \t]*([A-Za-z0-9,./ -]{3,35}?)(?=[,.;\n]|$|\s+[A-Z]{2,}:)/gi;
  while ((match = birthRegex.exec(text)) !== null) {
    const rawMatch = match[0].trim();
    const val = match[1]?.trim();
    const tokenToFlag = (val && val.length >= 3 && !isPlaceholderCodename(val)) ? val : rawMatch;
    if (!isPlaceholderCodename(tokenToFlag)) {
      findings.push({ token: tokenToFlag, type: 'DATE', reason: `Birth information (${tokenToFlag}) detected in outbound text` });
    }
  }

  // "turned forty-three", "turned sixty-five", "turned 43"
  const turnedAgeRegex = /\bturned[ \t]+(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:-[a-z]+)?\b|\bturned[ \t]+\d{1,3}\b/gi;
  while ((match = turnedAgeRegex.exec(text)) !== null) {
    const token = match[0].trim();
    if (!isPlaceholderCodename(token)) {
      findings.push({ token, type: 'DATE', reason: `Age transition statement (${token}) detected in outbound text` });
    }
  }

  // "years old", "yo", "age 43", "aged 43"
  const generalAgeRegex = /\b(?:\d{1,3}[ \t]*(?:years old|yo|y\.o\.|-year-old)|(?:age|aged)[ \t]+(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|\d{1,3})(?:-[a-z]+)?)\b/gi;
  while ((match = generalAgeRegex.exec(text)) !== null) {
    const token = match[0].trim();
    if (!isPlaceholderCodename(token)) {
      findings.push({ token, type: 'DATE', reason: `Age descriptor (${token}) detected in outbound text` });
    }
  }

  return findings;
}

/**
 * Detector 2: Phone numbers including spelled-out digits ("nine eight four eight zero...").
 */
export function detectPhones(text: string): DetectorFinding[] {
  const findings: DetectorFinding[] = [];
  let match: RegExpExecArray | null;

  // Standard numeric phone numbers
  const phoneRegex = /(?:\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}\b|\b\+?\d[\d -]{9,}\d\b/g;
  while ((match = phoneRegex.exec(text)) !== null) {
    const token = match[0].trim();
    const digitsOnly = token.replace(/\D/g, '');
    if (digitsOnly.length >= 7 && digitsOnly.length <= 15 && !isPlaceholderCodename(token)) {
      findings.push({ token, type: 'PHONE', reason: `Phone number (${token}) detected in outbound text` });
    }
  }

  // Spelled-out digit phone numbers (7 or more spelled digits in a row)
  const spelledDigitPhoneRegex = /\b(?:zero|one|two|three|four|five|six|seven|eight|nine|oh)(?:[\s-]+(?:zero|one|two|three|four|five|six|seven|eight|nine|oh)){6,}\b/gi;
  while ((match = spelledDigitPhoneRegex.exec(text)) !== null) {
    const token = match[0].trim();
    if (!isPlaceholderCodename(token)) {
      findings.push({ token, type: 'PHONE', reason: `Spelled-out digit phone number (${token}) detected in outbound text` });
    }
  }

  return findings;
}

/**
 * Detector 3: Capitalized-name patterns.
 * - Title + name ("Dr. Robert Sterling", "Mr. Vance")
 * - Names after relation words ("sister Priya Sharma", "husband Ramesh Kumar", "daughter Anita Desai")
 * - Two capitalized words in a row not in medical/common allowlist.
 */
export function detectNames(text: string): DetectorFinding[] {
  const findings: DetectorFinding[] = [];
  let match: RegExpExecArray | null;

  // 1. Title + Name pattern
  const titleNameRegex = /\b(?:Dr\.|Doctor|Mr\.|Mr|Mrs\.|Mrs|Ms\.|Ms|Miss|Prof\.|Professor|Hon\.|Rev\.)[ \t]+[A-Z][a-z]+(?:[ \t]+[A-Z][a-z]+)*\b/g;
  while ((match = titleNameRegex.exec(text)) !== null) {
    const token = match[0].trim();
    if (!isPlaceholderCodename(token)) {
      findings.push({ token, type: 'PERSON', reason: `Title and personal name (${token}) detected in outbound text` });
    }
  }

  // 2. Names after relation words ("husband Ramesh Kumar", "sister Priya Sharma", "daughter Anita Desai")
  const relationNameRegex = /\b(?:sister|brother|husband|wife|mother|father|daughter|son|friend|partner|spouse|cousin|uncle|aunt|nephew|niece|colleague|neighbor|guardian|fiancé|fiancée|parent)[ \t]+([A-Z][a-z]+(?:[ \t]+[A-Z][a-z]+)?)\b/g;
  while ((match = relationNameRegex.exec(text)) !== null) {
    const namePart = match[1]?.trim();
    if (namePart && !MEDICAL_AND_COMMON_ALLOWLIST.has(namePart) && !NON_ENTITY_WORDS.has(namePart) && !isPlaceholderCodename(namePart)) {
      findings.push({ token: namePart, type: 'PERSON', reason: `Personal name after relationship descriptor (${namePart}) detected` });
    }
  }

  // 3. Two capitalized words in a row not in medical & common allowlist
  const twoCapWordsRegex = /\b[A-Z][a-z]+[ \t]+[A-Z][a-z]+\b/g;
  while ((match = twoCapWordsRegex.exec(text)) !== null) {
    const token = match[0].trim();
    const parts = token.split(/\s+/);

    if (isPlaceholderCodename(token)) continue;
    if (MEDICAL_AND_COMMON_ALLOWLIST.has(token)) continue;
    if (NON_ENTITY_WORDS.has(parts[0]) || NON_ENTITY_WORDS.has(parts[1])) continue;

    // Exclude facility keywords which are classified as ORG
    if (/\b(?:Health|Hospital|Clinic|Systems?|Medical|Laboratory|Laboratories|Center|Care|Infirmary|Metro|Metropolitan|General|Pharmacy|Dynamics|Ventures|Capital|Financial|Group|Corporation|Inc|Corp|LLC)\b/i.test(token)) {
      continue;
    }

    // Exclude street suffixes which are classified as ADDRESS
    if (/\b(?:Road|Rd|Street|St|Avenue|Ave|Boulevard|Blvd|Lane|Ln|Drive|Dr|Way|Court|Ct|Circle|Cir|Terrace|Ter|Plaza|Plz|Nagar|Colony|Apartment|Apartments|Apt|Sector|Block|Layout|Enclave|Society|Heights|Tower|Towers|Villa|Villas)\b/i.test(parts[1])) {
      continue;
    }

    findings.push({ token, type: 'PERSON', reason: `Personal name pattern (${token}) detected in outbound text` });
  }

  return findings;
}

/**
 * Detector 4: Addresses.
 * - Numbers plus street words (Road, Street, Lane, Nagar, Colony, Apartment)
 * - Location clues like "above the bakery on Station Road", "near the metro on Station Road".
 */
export function detectAddresses(text: string): DetectorFinding[] {
  const findings: DetectorFinding[] = [];
  let match: RegExpExecArray | null;

  // Numbers plus street words
  const addressRegex = /\b\d{1,5}[ \t]+(?:[A-Za-z0-9&'.-]+[ \t]+){1,3}(?:Road|Rd|Street|St|Avenue|Ave|Boulevard|Blvd|Lane|Ln|Drive|Dr|Way|Court|Ct|Circle|Cir|Terrace|Ter|Plaza|Plz|Nagar|Colony|Apartment|Apartments|Apt|Sector|Block|Layout|Enclave|Society|Heights|Tower|Towers|Villa|Villas)\b/gi;
  while ((match = addressRegex.exec(text)) !== null) {
    const token = match[0].trim();
    if (!isPlaceholderCodename(token)) {
      findings.push({ token, type: 'ADDRESS', reason: `Street address (${token}) detected in outbound text` });
    }
  }

  // Location clues like "above the bakery on Station Road", "near the metro on MG Road", "next to the post office on Park Avenue"
  const locationClueRegex = /\b(?:above|below|behind|next to|near|opposite|facing|beside|across from)[ \t]+(?:the[ \t]+)?[a-z0-9\s]+[ \t]+(?:on|at|in|near)[ \t]+[A-Z][a-z]+(?:[ \t]+[A-Z][a-z]+)?[ \t]+(?:Road|Rd|Street|St|Lane|Ln|Avenue|Ave|Way|Nagar|Colony)\b/gi;
  while ((match = locationClueRegex.exec(text)) !== null) {
    const token = match[0].trim();
    if (!isPlaceholderCodename(token)) {
      findings.push({ token, type: 'ADDRESS', reason: `Location clue / physical address (${token}) detected in outbound text` });
    }
  }

  // Standalone Nagar / Colony / Station Road patterns if missed by number prefix
  const landmarkStreetRegex = /\b[A-Z][a-z]+[ \t]+(?:Station[ \t]+Road|Main[ \t]+Street|Palm[ \t]+Grove[ \t]+Colony|[A-Z][a-z]+[ \t]+(?:Nagar|Colony|Enclave))\b/g;
  while ((match = landmarkStreetRegex.exec(text)) !== null) {
    const token = match[0].trim();
    if (!isPlaceholderCodename(token)) {
      findings.push({ token, type: 'ADDRESS', reason: `Address / neighborhood landmark (${token}) detected in outbound text` });
    }
  }

  return findings;
}

/**
 * Detector 5: ID-like tokens.
 * - Letters plus 6 or more digits
 * - Long digit runs (6+ consecutive digits)
 * - Structured IDs with >=6 digits
 * - Labeled IDs
 * - NEVER flags plain hyphenated words like "out-of-range".
 */
export function detectIdentifiers(text: string): DetectorFinding[] {
  const findings: DetectorFinding[] = [];
  let match: RegExpExecArray | null;

  // Structured IDs with hyphens (must validate with isValidIdToken)
  const structuredIdRegex = /\b[A-Za-z0-9]{2,}(?:-[A-Za-z0-9]+)+\b/g;
  while ((match = structuredIdRegex.exec(text)) !== null) {
    const token = match[0].trim();
    if (isValidIdToken(token) && !isPlaceholderCodename(token)) {
      findings.push({ token, type: 'ID', reason: `Structured identifier token (${token}) detected in outbound text` });
    }
  }

  // Letters plus 6 or more digits
  const lettersDigitsRegex = /\b[A-Za-z]{1,5}[-_]?[0-9]{6,}\b|\b[0-9]{6,}[-_]?[A-Za-z]{1,5}\b/g;
  while ((match = lettersDigitsRegex.exec(text)) !== null) {
    const token = match[0].trim();
    if (isValidIdToken(token) && !isPlaceholderCodename(token)) {
      findings.push({ token, type: 'ID', reason: `Identifier token with letters and digits (${token}) detected` });
    }
  }

  // Labeled IDs
  const labeledIdRegex = /\b(?:MRN|ORDER(?:\s+ID)?|INSURANCE(?:\s+ID)?|POLICY(?:\s+NO)?|CLAIM(?:\s+NO)?|ACCOUNT(?:\s+NO)?|ACCT|REF)\s*[:#]\s*([A-Za-z0-9-]{6,})\b/gi;
  while ((match = labeledIdRegex.exec(text)) !== null) {
    const val = match[1]?.trim();
    if (val && isValidIdToken(val) && !isPlaceholderCodename(val)) {
      findings.push({ token: val, type: 'ID', reason: `Labeled account/policy identifier (${val}) detected` });
    }
  }

  // Long digit runs: 6 or more consecutive digits
  const digitRunRegex = /\b\d{6,}\b/g;
  while ((match = digitRunRegex.exec(text)) !== null) {
    const token = match[0].trim();
    if (!isPlaceholderCodename(token)) {
      findings.push({ token, type: 'ID', reason: `Unmasked digit sequence (${token}) needs review` });
    }
  }

  return findings;
}

/**
 * Detector 6: Emails and URLs.
 */
export function detectEmailsAndUrls(text: string): DetectorFinding[] {
  const findings: DetectorFinding[] = [];
  let match: RegExpExecArray | null;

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

/**
 * Detector 7: Facilities and healthcare organizations in outbound egress.
 */
export function detectFacilities(text: string): DetectorFinding[] {
  const findings: DetectorFinding[] = [];
  let match: RegExpExecArray | null;

  const facilityRegex = /\b(?:[A-Za-z0-9&'.-]+(?:[ \t]+[A-Za-z0-9&'.-]+)*[ \t]+(?:Health(?:[ \t]+(?:System|Systems|Network|Center|Group))?|HEALTH(?:[ \t]+(?:SYSTEM|SYSTEMS|NETWORK|CENTER|GROUP))?|Hospital|HOSPITAL|Clinic|CLINIC|Medical Center|MEDICAL CENTER|Laboratory|LABORATORY|Laboratories|LABORATORIES|Systems|SYSTEMS|System|SYSTEM)(?:[ \t]+(?:North|South|East|West|Central|Main|Plaza|Branch|NORTH|SOUTH|EAST|WEST|CENTRAL))?)\b/g;
  while ((match = facilityRegex.exec(text)) !== null) {
    const token = match[0].trim();
    if (!MEDICAL_AND_COMMON_ALLOWLIST.has(token) && token.length >= 4 && !isPlaceholderCodename(token)) {
      findings.push({ token, type: 'ORG', reason: `Facility/organization (${token}) detected in outbound text` });
    }
  }

  return findings;
}
