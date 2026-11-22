import type { AuditedPayload, AuditFlaggedItem, EntityType, LeakAuditResult } from './types.ts';
import { LocalVault } from './vault.ts';
import {
  detectDates,
  detectPhones,
  detectNames,
  detectAddresses,
  detectIdentifiers,
  detectEmailsAndUrls,
  detectFacilities,
  isPlaceholderCodename,
  isValidIdToken,
  MEDICAL_AND_COMMON_ALLOWLIST
} from './gateDetectors.ts';

export { isPlaceholderCodename, isValidIdToken, MEDICAL_AND_COMMON_ALLOWLIST };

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
 * Independent Customs Gate Outbound Leak Audit.
 * 
 * Requirement 1: Runs strictly on the final outbound document text (sanitizedText).
 * Never on instructions or templates (systemPrompt), and never using scanner findings as input.
 * 
 * Requirement 2: Separate detector code from the scanner (gateDetectors.ts):
 * 1. Vault Secrets Check: any known secret from the vault MUST NOT appear in outbound document text.
 * 2. Dates in all common formats, spelled-out dates, age or birth wording ("born", "DOB", "turned forty-three", "years old").
 * 3. Phone numbers including spelled-out digits ("nine eight four eight zero...").
 * 4. Capitalized-name patterns (title + name, relation + name, two capitalized words not in allowlist).
 * 5. Addresses (numbers + street words, location clues like "above the bakery on Station Road").
 * 6. ID-like tokens (letters + 6 or more digits, long digit runs). Never flag plain hyphenated words like "out-of-range".
 * 7. Emails, URLs, and facility organizations.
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

  // Run audit strictly on the final outbound document text
  const textToAudit = sanitizedText;
  const lowerText = textToAudit.toLowerCase();

  // Helper to register a review item
  const addReviewItem = (token: string, type: EntityType, reason: string) => {
    const trimmed = token.trim();
    if (!trimmed || trimmed.length < 2) return;
    if (isPlaceholderCodename(trimmed)) return;
    if (MEDICAL_AND_COMMON_ALLOWLIST.has(trimmed)) return;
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

  // 2. High-Risk Independent Detectors (from gateDetectors.ts)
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
