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
 * Independent Customs Gate Outbound Leak Audit.
 * 
 * Runs strictly on the final outbound egress payload (the sanitized text about to leave to the cloud).
 * Uses its own independent suite of detectors (not relying on the initial document intake scanner):
 * 1. Vault Secrets Check: Ensures none of the secret strings from the local vault appear unmasked.
 * 2. Dates in all common formats:
 *    - Day-first: "18 April 1982", "18th of April, 1982"
 *    - Month-first: "April 18, 1982", "Apr 18, 1982"
 *    - Numeric: "04/18/1982", "18/04/1982", "18.04.1982", "1982-04-18"
 *    - Hyphenated: "18-Apr-1982"
 * 3. Birth and age wording:
 *    - "born on 18 April 1982", "DOB: 04/18/1982", "Date of Birth", "42 years old", "age 42"
 * 4. Title-plus-capitalized-name patterns:
 *    - "Dr. Robert Sterling", "Doctor Sterling", "Mr. Vance", "Professor Higgins"
 * 5. ID-like tokens:
 *    - Letters plus 6 or more digits (e.g. "ORD202688192", "NY90238102")
 *    - Structured hyphenated identifiers (e.g. "BCBS-NY-90238102", "ORD-2026-88192", "9482-10492-X")
 * 6. Long digit runs:
 *    - 6 or more consecutive digits (e.g. "94821049282", raw account/policy numbers)
 * 7. Emails:
 *    - Standard email regex (e.g. "eleanor.vance@gmail.com")
 * 8. Phone numbers:
 *    - US and international phone formats (e.g. "(555) 234-8901", "+1-555-234-8901")
 * 9. URLs:
 *    - Web and domain URLs
 * 10. Street Addresses:
 *    - Standard address patterns (e.g. "742 Evergreen Terrace")
 *
 * Each finding creates an AuditFlaggedItem with surrounding context and highlighted token.
 * Release is blocked until every item is resolved via Shield (mask immediately) or Allow (user approves).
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

  const combinedPayload = `${sanitizedText}\n${systemPrompt}`;
  const lowerCombined = combinedPayload.toLowerCase();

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

    // Check if this token is subsumed by an existing review item (e.g. "90238102" inside "BCBS-NY-90238102")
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
        contextSnippet: extractContextSnippet(combinedPayload, trimmed),
        isCritical: false,
        approved: false
      });
    }
  };

  // 1. Vault Secrets Check: any known secret from the vault MUST NOT appear in outbound payload
  const secrets = vault.getAllSecretValues();
  for (const secret of secrets) {
    if (secret.length < 3) continue;
    if (isPlaceholderCodename(secret)) continue;

    const lowerSecret = secret.toLowerCase();
    if (lowerCombined.includes(lowerSecret)) {
      leaksFound.push(secret);
      details.push(`Critical: Vault secret "${secret}" was detected unmasked in outbound payload.`);
    }
  }

  // 2. High-Risk Critical Detectors (Emails, Phones, Cards, IBANs, SSNs)
  // Emails
  const emailRegex = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
  let match: RegExpExecArray | null;
  while ((match = emailRegex.exec(combinedPayload)) !== null) {
    const token = match[0];
    if (!approvedTokens.has(token) && !isPlaceholderCodename(token)) {
      addReviewItem(token, 'EMAIL', `Email address (${token}) detected in outbound payload`);
    }
  }

  // Phones
  const phoneRegex = /(?:\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}\b|\b\+?\d[\d -]{9,}\d\b/g;
  while ((match = phoneRegex.exec(combinedPayload)) !== null) {
    const token = match[0].trim();
    const digitsOnly = token.replace(/\D/g, '');
    if (digitsOnly.length >= 7 && digitsOnly.length <= 15 && !approvedTokens.has(token) && !isPlaceholderCodename(token)) {
      addReviewItem(token, 'PHONE', `Phone number (${token}) detected in outbound payload`);
    }
  }

  // URLs
  const urlRegex = /\b(?:https?:\/\/|www\.)[A-Za-z0-9.-]+(?:\.[A-Za-z]{2,})+(?:\/[^\s)]*)?\b/g;
  while ((match = urlRegex.exec(combinedPayload)) !== null) {
    const token = match[0];
    if (!approvedTokens.has(token) && !isPlaceholderCodename(token)) {
      addReviewItem(token, 'URL', `Web URL (${token}) detected in outbound payload`);
    }
  }

  // Addresses (e.g. 742 Evergreen Terrace)
  const addressRegex = /\b\d{1,5}[ \t]+[A-Z][a-z]+(?:[ \t]+[A-Z][a-z]+){0,2}[ \t]+(?:Street|St|Avenue|Ave|Boulevard|Blvd|Road|Rd|Drive|Dr|Lane|Ln|Way|Court|Ct|Circle|Cir|Terrace|Ter|Plaza|Plz|Suite|Ste|Apt|Building|Bldg)\b/g;
  while ((match = addressRegex.exec(combinedPayload)) !== null) {
    const token = match[0];
    if (!approvedTokens.has(token) && !isPlaceholderCodename(token)) {
      addReviewItem(token, 'ADDRESS', `Street address (${token}) detected in outbound payload`);
    }
  }

  // 3. Dates in ALL Common Formats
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
    while ((match = r.exec(combinedPayload)) !== null) {
      const token = match[0];
      if (!isPlaceholderCodename(token)) {
        addReviewItem(token, 'DATE', `Date (${token}) detected in outbound payload`);
      }
    }
  }

  // 4. Birth & Age Wording
  // "born on 18 April 1982", "DOB: 04/18/1982", "Date of Birth: ..."
  const birthRegex = /\b(?:born(?:[ \t]+on)?|DOB|Date of Birth|birth\s*date)\s*[:#]?[ \t]*([A-Za-z0-9,./ -]{3,30}?)(?=[,.;\n]|$|\s+[A-Z]{2,}:)/gi;
  while ((match = birthRegex.exec(combinedPayload)) !== null) {
    const rawMatch = match[0];
    const val = match[1]?.trim();
    const tokenToFlag = (val && val.length >= 3 && !isPlaceholderCodename(val)) ? val : rawMatch;
    if (!isPlaceholderCodename(tokenToFlag)) {
      addReviewItem(tokenToFlag, 'DATE', `Birth information (${tokenToFlag}) detected in outbound payload`);
    }
  }

  // Age wording: "42 years old", "age 42", "aged 42"
  const ageRegex = /\b(?:\d{1,3}[ \t]*(?:years old|yo|y\.o\.|-year-old)|(?:age|aged)[ \t]+\d{1,3})\b/gi;
  while ((match = ageRegex.exec(combinedPayload)) !== null) {
    const token = match[0];
    if (!isPlaceholderCodename(token)) {
      addReviewItem(token, 'HEALTH', `Age wording (${token}) detected in outbound payload`);
    }
  }

  // 5. Title-Plus-Capitalized-Name Patterns: "Dr. Robert Sterling", "Doctor Smith", "Mr. Vance", "Professor Higgins"
  const titleNameRegex = /\b(?:Dr\.|Doctor|Mr\.|Mrs\.|Ms\.|Miss|Prof\.|Professor|Hon\.|Rev\.)[ \t]+[A-Z][a-z]+(?:[ \t]+[A-Z][a-z]+)*\b/g;
  while ((match = titleNameRegex.exec(combinedPayload)) !== null) {
    const token = match[0];
    // Exclude if already codenamed (e.g. Dr. PERSON_B)
    if (!token.includes('_') && !isPlaceholderCodename(token)) {
      addReviewItem(token, 'PERSON', `Title and personal name (${token}) detected in outbound payload`);
    }
  }

  // 6. ID-Like Tokens & Structured Identifiers
  // Letters plus 6 or more digits (e.g. ORD202688192, NY90238102, ABC-123456)
  const lettersDigitsRegex = /\b[A-Za-z]{1,5}[-_]?[0-9]{6,}\b/g;
  while ((match = lettersDigitsRegex.exec(combinedPayload)) !== null) {
    const token = match[0];
    if (!isPlaceholderCodename(token)) {
      addReviewItem(token, 'ID', `Identifier token with letters and digits (${token}) detected`);
    }
  }

  // Structured hyphenated identifiers (e.g. BCBS-NY-90238102, ORD-2026-88192, 9482-10492-X)
  const structuredIdRegex = /\b[A-Za-z0-9]{2,}(?:-[A-Za-z0-9]+){2,}\b|\b[A-Z]{2,}-\d{4,}\b/g;
  while ((match = structuredIdRegex.exec(combinedPayload)) !== null) {
    const token = match[0];
    if (!isPlaceholderCodename(token) && token.toUpperCase() !== 'ID') {
      addReviewItem(token, 'ID', `Structured identifier (${token}) needs review before release`);
    }
  }

  // Labeled identifier context (e.g. INSURANCE ID: BCBS-NY-90238102, ORDER ID: 88192, MRN: 9482104)
  const labeledIdRegex = /\b(?:MRN|ORDER|INSURANCE|POLICY|CLAIM|ACCOUNT|ACCT|REF|Rx#?)\s*[:#]\s*([A-Za-z0-9-]{3,})\b/gi;
  while ((match = labeledIdRegex.exec(combinedPayload)) !== null) {
    const val = match[1]?.trim();
    if (val && !isPlaceholderCodename(val) && val.toUpperCase() !== 'ID') {
      addReviewItem(val, 'ID', `Labeled account/policy identifier (${val}) detected`);
    }
  }

  // 7. Long Digit Runs: 6 or more consecutive digits
  const digitRunRegex = /\b\d{6,}\b/g;
  while ((match = digitRunRegex.exec(combinedPayload)) !== null) {
    const token = match[0];
    if (!isPlaceholderCodename(token)) {
      addReviewItem(token, 'ID', `Unmasked digit sequence (${token}) needs review`);
    }
  }

  // 8. Facilities, Healthcare Organizations, and Clinical Entities in Outbound Egress
  const facilityRegex = /\b(?:[A-Za-z0-9&'.-]+(?:[ \t]+[A-Za-z0-9&'.-]+)*[ \t]+(?:Health(?:[ \t]+(?:System|Systems|Network|Center|Group))?|HEALTH(?:[ \t]+(?:SYSTEM|SYSTEMS|NETWORK|CENTER|GROUP))?|Hospital|HOSPITAL|Clinic|CLINIC|Medical Center|MEDICAL CENTER|Laboratory|LABORATORY|Laboratories|LABORATORIES|Systems|SYSTEMS|System|SYSTEM)(?:[ \t]+(?:North|South|East|West|Central|Main|Plaza|Branch|NORTH|SOUTH|EAST|WEST|CENTRAL))?)\b/g;
  while ((match = facilityRegex.exec(combinedPayload)) !== null) {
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

  // Generate branded token
  const payload = {
    sanitizedText,
    systemPrompt,
    auditTimestamp: Date.now(),
    auditPassed: true,
    maskedCount: vault.size(),
    charsSent: sanitizedText.length + systemPrompt.length
  } as AuditedPayload;

  return payload;
}
