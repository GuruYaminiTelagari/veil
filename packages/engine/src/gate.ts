import type { AuditedPayload, AuditFlaggedItem, EntityType, LeakAuditResult } from './types.ts';
import { LocalVault } from './vault.ts';
import { NON_ENTITY_VOCABULARY } from './rulesScanner.ts';

/**
 * Extracts a compact, human-readable context snippet around a flagged token.
 * Highlights the exact match inside brackets: "...born on [18 April 1982]..."
 */
export function extractContextSnippet(text: string, token: string): string {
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

/**
 * Helper to check whether a token is a synthetic placeholder codename (e.g., PERSON_A, DATE_1, ID_2, ORG_A).
 * Placeholder codenames must never be treated as unmasked leaks.
 */
function isPlaceholderCodename(token: string): boolean {
  return /^[A-Z]+_[A-Z0-9]+$/.test(token) || /^(?:PERSON|DATE|ID|ORG|HEALTH|AMOUNT|CARD|IBAN|PHONE|EMAIL|URL|ADDRESS)_[A-Z0-9]+$/i.test(token);
}

/**
 * Validates ID-like tokens:
 * - Must require at least 6 digits mixed with letters or a long digit run.
 * - Never flag hyphenated plain words such as "out-of-range", "follow-up", "high-risk".
 */
export function isValidIdToken(token: string): boolean {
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

/**
 * Independent Customs Gate Outbound Leak Audit.
 * 
 * Requirement: Runs strictly on the final document text that will be sent (sanitizedText).
 * Does NOT run on the instruction template (systemPrompt).
 * 
 * Uses independent detectors:
 * 1. Vault Secrets Check: Ensures no vault secret appears unmasked in the document text.
 * 2. Dates in all common formats (numeric, day-first, month-first, spelled-out e.g. "the eighteenth of April, nineteen eighty-two").
 * 3. Birth and age wording ("born on", "DOB", "years old", "age 42").
 * 4. Title-plus-capitalized-name patterns ("Dr. Robert Sterling", "Doctor Smith").
 * 5. ID-like tokens requiring >=6 digits mixed with letters or long digit runs (never "out-of-range").
 * 6. Emails, Phones, URLs, and Street Addresses ("14 MG Road").
 * 7. Facilities & clinical healthcare organizations.
 */
export function auditOutboundPayload(
  sanitizedText: string,
  systemPrompt: string,
  vault: LocalVault,
  approvedTokens: Set<string> = new Set()
): LeakAuditResult {
  const leaksFound: string[] = [];
  const reviewMap: Map<string, AuditFlaggedItem> = new Map();
  const details: string[] = [];

  // Run audit ONLY on document text that will be sent (sanitizedText)
  const textToAudit = sanitizedText;
  const lowerText = textToAudit.toLowerCase();

  // Helper to register a review item
  const addReviewItem = (token: string, type: EntityType, reason: string) => {
    const trimmed = token.trim();
    if (!trimmed || trimmed.length < 2) return;
    if (isPlaceholderCodename(trimmed)) return;
    if (NON_ENTITY_VOCABULARY.has(trimmed)) return;
    if (approvedTokens.has(trimmed)) return;
    if (leaksFound.includes(trimmed)) return;

    // Check if this token is subsumed by an approved token (e.g. "90238102" inside approved "BCBS-NY-90238102")
    for (const approved of approvedTokens) {
      if (approved.includes(trimmed)) return;
    }

    // Check if this token is subsumed by an existing review item
    for (const [existingKey] of reviewMap) {
      if (existingKey.includes(trimmed) && existingKey !== trimmed) return;
    }

    // If this new token is a superset of existing review items, remove the smaller sub-tokens
    for (const [existingKey] of Array.from(reviewMap.entries())) {
      if (trimmed.includes(existingKey) && trimmed !== existingKey) {
        reviewMap.delete(existingKey);
      }
    }

    if (!reviewMap.has(trimmed)) {
      reviewMap.set(trimmed, {
        token: trimmed,
        type,
        reason,
        contextSnippet: extractContextSnippet(textToAudit, trimmed),
        isCritical: false,
        approved: false
      });
    }
  };

  // 1. Vault Secrets Check: any known secret from the vault MUST NOT appear in outbound document text
  const secrets = vault.getAllSecretValues();
  for (const secret of secrets) {
    if (secret.length < 3) continue;
    if (isPlaceholderCodename(secret)) continue;

    const lowerSecret = secret.toLowerCase();
    if (lowerText.includes(lowerSecret)) {
      leaksFound.push(secret);
      details.push(`Critical: Vault secret "${secret}" was detected unmasked in outbound document text.`);
    }
  }

  // 2. High-Risk Detectors (Emails, Phones, URLs, Addresses)
  const emailRegex = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
  let match: RegExpExecArray | null;
  while ((match = emailRegex.exec(textToAudit)) !== null) {
    const token = match[0];
    if (!approvedTokens.has(token) && !isPlaceholderCodename(token)) {
      addReviewItem(token, 'EMAIL', `Email address (${token}) detected in outbound payload`);
    }
  }

  const phoneRegex = /(?:\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}\b|\b\+?\d[\d -]{9,}\d\b/g;
  while ((match = phoneRegex.exec(textToAudit)) !== null) {
    const token = match[0].trim();
    const digitsOnly = token.replace(/\D/g, '');
    if (digitsOnly.length >= 7 && digitsOnly.length <= 15 && !approvedTokens.has(token) && !isPlaceholderCodename(token)) {
      addReviewItem(token, 'PHONE', `Phone number (${token}) detected in outbound payload`);
    }
  }

  const urlRegex = /\b(?:https?:\/\/|www\.)[A-Za-z0-9.-]+(?:\.[A-Za-z]{2,})+(?:\/[^\s)]*)?\b/g;
  while ((match = urlRegex.exec(textToAudit)) !== null) {
    const token = match[0];
    if (!approvedTokens.has(token) && !isPlaceholderCodename(token)) {
      addReviewItem(token, 'URL', `Web URL (${token}) detected in outbound payload`);
    }
  }

  // Street Addresses (e.g. "14 MG Road", "742 Evergreen Terrace", "10 Downing Street")
  const addressRegex = /\b\d{1,5}[ \t]+(?:[A-Za-z0-9&'.-]+[ \t]+){1,3}(?:Road|Rd|Street|St|Avenue|Ave|Boulevard|Blvd|Lane|Ln|Drive|Dr|Way|Court|Ct|Circle|Cir|Terrace|Ter|Plaza|Plz)\b/gi;
  while ((match = addressRegex.exec(textToAudit)) !== null) {
    const token = match[0].trim();
    if (!approvedTokens.has(token) && !isPlaceholderCodename(token)) {
      addReviewItem(token, 'ADDRESS', `Street address (${token}) detected in outbound payload`);
    }
  }

  // 3. Spelled-Out Dates (e.g. "the eighteenth of April, nineteen eighty-two")
  const spelledOutDateRegex = /\b(?:the[ \t]+)?(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|thirteenth|fourteenth|fifteenth|sixteenth|seventeenth|eighteenth|nineteenth|twentieth|twenty-first|twenty-second|twenty-third|twenty-fourth|twenty-fifth|twenty-sixth|twenty-seventh|twenty-eighth|twenty-ninth|thirtieth|thirty-first)[ \t]+(?:of[ \t]+)?(?:January|February|March|April|May|June|July|August|September|October|November|December)(?:[ \t,]+(?:nineteen[ \t]+[a-z-]+|twenty[ \t]+[a-z-]+|\d{4}))?\b/gi;
  while ((match = spelledOutDateRegex.exec(textToAudit)) !== null) {
    const token = match[0].trim();
    if (!isPlaceholderCodename(token)) {
      addReviewItem(token, 'DATE', `Spelled-out date (${token}) detected in outbound payload`);
    }
  }

  const spelledOutMonthFirstRegex = /\b(?:January|February|March|April|May|June|July|August|September|October|November|December)[ \t]+(?:the[ \t]+)?(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|thirteenth|fourteenth|fifteenth|sixteenth|seventeenth|eighteenth|nineteenth|twentieth|twenty-first|twenty-second|twenty-third|twenty-fourth|twenty-fifth|twenty-sixth|twenty-seventh|twenty-eighth|twenty-ninth|thirtieth|thirty-first)(?:[ \t,]+(?:nineteen[ \t]+[a-z-]+|twenty[ \t]+[a-z-]+|\d{4}))?\b/gi;
  while ((match = spelledOutMonthFirstRegex.exec(textToAudit)) !== null) {
    const token = match[0].trim();
    if (!isPlaceholderCodename(token)) {
      addReviewItem(token, 'DATE', `Spelled-out date (${token}) detected in outbound payload`);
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
    while ((match = r.exec(textToAudit)) !== null) {
      const token = match[0].trim();
      if (!isPlaceholderCodename(token)) {
        addReviewItem(token, 'DATE', `Date (${token}) detected in outbound payload`);
      }
    }
  }

  // 4. Birth & Age Wording
  const birthRegex = /\b(?:born(?:[ \t]+on)?|DOB|Date of Birth|birth\s*date)\s*[:#]?[ \t]*([A-Za-z0-9,./ -]{3,30}?)(?=[,.;\n]|$|\s+[A-Z]{2,}:)/gi;
  while ((match = birthRegex.exec(textToAudit)) !== null) {
    const rawMatch = match[0];
    const val = match[1]?.trim();
    const tokenToFlag = (val && val.length >= 3 && !isPlaceholderCodename(val)) ? val : rawMatch;
    if (!isPlaceholderCodename(tokenToFlag)) {
      addReviewItem(tokenToFlag, 'DATE', `Birth information (${tokenToFlag}) detected in outbound payload`);
    }
  }

  const ageRegex = /\b(?:\d{1,3}[ \t]*(?:years old|yo|y\.o\.|-year-old)|(?:age|aged)[ \t]+\d{1,3})\b/gi;
  while ((match = ageRegex.exec(textToAudit)) !== null) {
    const token = match[0];
    if (!isPlaceholderCodename(token)) {
      addReviewItem(token, 'HEALTH', `Age wording (${token}) detected in outbound payload`);
    }
  }

  // 5. Title-Plus-Capitalized-Name Patterns: "Dr. Robert Sterling", "Doctor Smith", "Mr. Vance"
  const titleNameRegex = /\b(?:Dr\.|Doctor|Mr\.|Mrs\.|Ms\.|Miss|Prof\.|Professor|Hon\.|Rev\.)[ \t]+[A-Z][a-z]+(?:[ \t]+[A-Z][a-z]+)*\b/g;
  while ((match = titleNameRegex.exec(textToAudit)) !== null) {
    const token = match[0];
    if (!token.includes('_') && !isPlaceholderCodename(token)) {
      addReviewItem(token, 'PERSON', `Title and personal name (${token}) detected in outbound payload`);
    }
  }

  // 6. ID-Like Tokens (Must require >=6 digits mixed with letters or long digit run; NEVER flag plain words like "out-of-range")
  const structuredIdRegex = /\b[A-Za-z0-9]{2,}(?:-[A-Za-z0-9]+)+\b/g;
  while ((match = structuredIdRegex.exec(textToAudit)) !== null) {
    const token = match[0];
    if (isValidIdToken(token) && !isPlaceholderCodename(token)) {
      addReviewItem(token, 'ID', `Structured identifier (${token}) needs review before release`);
    }
  }

  const lettersDigitsRegex = /\b[A-Za-z]{1,5}[-_]?[0-9]{6,}\b|\b[0-9]{6,}[-_]?[A-Za-z]{1,5}\b/g;
  while ((match = lettersDigitsRegex.exec(textToAudit)) !== null) {
    const token = match[0];
    if (isValidIdToken(token) && !isPlaceholderCodename(token)) {
      addReviewItem(token, 'ID', `Identifier token with letters and digits (${token}) detected`);
    }
  }

  const labeledIdRegex = /\b(?:MRN|ORDER(?:\s+ID)?|INSURANCE(?:\s+ID)?|POLICY(?:\s+NO)?|CLAIM(?:\s+NO)?|ACCOUNT(?:\s+NO)?|ACCT|REF)\s*[:#]\s*([A-Za-z0-9-]{6,})\b/gi;
  while ((match = labeledIdRegex.exec(textToAudit)) !== null) {
    const val = match[1]?.trim();
    if (val && isValidIdToken(val) && !isPlaceholderCodename(val)) {
      addReviewItem(val, 'ID', `Labeled account/policy identifier (${val}) detected`);
    }
  }

  // 7. Long Digit Runs: 6 or more consecutive digits
  const digitRunRegex = /\b\d{6,}\b/g;
  while ((match = digitRunRegex.exec(textToAudit)) !== null) {
    const token = match[0];
    if (!isPlaceholderCodename(token)) {
      addReviewItem(token, 'ID', `Unmasked digit sequence (${token}) needs review`);
    }
  }

  // 8. Facilities, Healthcare Organizations, and Clinical Entities in Outbound Egress
  const facilityRegex = /\b(?:[A-Za-z0-9&'.-]+(?:[ \t]+[A-Za-z0-9&'.-]+)*[ \t]+(?:Health(?:[ \t]+(?:System|Systems|Network|Center|Group))?|HEALTH(?:[ \t]+(?:SYSTEM|SYSTEMS|NETWORK|CENTER|GROUP))?|Hospital|HOSPITAL|Clinic|CLINIC|Medical Center|MEDICAL CENTER|Laboratory|LABORATORY|Laboratories|LABORATORIES|Systems|SYSTEMS|System|SYSTEM)(?:[ \t]+(?:North|South|East|West|Central|Main|Plaza|Branch|NORTH|SOUTH|EAST|WEST|CENTRAL))?)\b/g;
  while ((match = facilityRegex.exec(textToAudit)) !== null) {
    const token = match[0].trim();
    if (!NON_ENTITY_VOCABULARY.has(token) && token.length >= 4 && !isPlaceholderCodename(token)) {
      addReviewItem(token, 'ORG', `Facility/organization (${token}) detected in outbound payload`);
    }
  }

  const itemsNeedingReview = Array.from(reviewMap.values());
  const unreviewedCount = itemsNeedingReview.length;
  const uniqueLeaks = Array.from(new Set(leaksFound));

  // Release requires 0 critical leaks AND 0 unreviewed items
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

/**
 * Creates a compile-time branded AuditedPayload.
 * Enforces Rule 3: This is the ONLY function capable of generating an AuditedPayload.
 * If the leak audit fails, it throws an error and refuses to mint the token.
 */
export function sealAndAuthorizePayload(
  sanitizedText: string,
  systemPrompt: string,
  vault: LocalVault,
  approvedTokens: Set<string> = new Set()
): AuditedPayload {
  const audit = auditOutboundPayload(sanitizedText, systemPrompt, vault, approvedTokens);

  if (!audit.passed) {
    throw new Error(
      `Customs Gate Security Violation: Release blocked. ${audit.leaksFound.length} critical leak(s), ${audit.unreviewedCount} unreviewed item(s).`
    );
  }

  // Generate branded token with recorded approved tokens
  const payload = {
    sanitizedText,
    systemPrompt,
    auditTimestamp: Date.now(),
    auditPassed: true,
    maskedCount: vault.size(),
    charsSent: sanitizedText.length + systemPrompt.length,
    approvedTokens: Array.from(approvedTokens)
  } as AuditedPayload;

  return payload;
}
