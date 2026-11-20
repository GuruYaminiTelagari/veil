import type { AuditedPayload, AuditFlaggedItem, LeakAuditResult } from './types.ts';
import { LocalVault } from './vault.ts';
import { scanWithRules, NON_ENTITY_VOCABULARY } from './rulesScanner.ts';

/**
 * Extracts a compact, human-readable context snippet around a flagged token.
 * Example: "...DOB: [04/18/1982] GENDER..."
 */
function extractContextSnippet(text: string, token: string): string {
  const idx = text.indexOf(token);
  if (idx === -1) return token;
  const start = Math.max(0, idx - 18);
  const end = Math.min(text.length, idx + token.length + 18);
  const prefix = start > 0 ? '...' : '';
  const suffix = end < text.length ? '...' : '';
  const before = text.slice(start, idx).replace(/[\r\n\t]+/g, ' ');
  const after = text.slice(idx + token.length, end).replace(/[\r\n\t]+/g, ' ');
  return `${prefix}${before.trimStart()}[${token}]${after.trimEnd()}${suffix}`;
}

/**
 * Independent Leak Audit.
 * Scans the outbound sanitized text and prompt before it can leave the device.
 * 
 * Defense-in-depth:
 * 1. Vault Secrets Check: Ensures none of the secret strings from the vault exist unmasked.
 * 2. Secondary Rules Scan: Runs rulesScanner over outbound payload to detect unmasked PII.
 * 3. Flagged Items Needing Review: Catches dates, structured IDs, and facilities with context snippets,
 *    blocking release until the user explicitly shields or approves them.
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

  // 1. Vault Secrets Check: any known secret from the vault MUST NOT appear in outbound payload
  const secrets = vault.getAllSecretValues();
  for (const secret of secrets) {
    if (secret.length < 3) continue;

    const lowerSecret = secret.toLowerCase();
    if (lowerCombined.includes(lowerSecret)) {
      leaksFound.push(secret);
      details.push(`Critical: Vault secret "${secret}" was detected unmasked in outbound payload.`);
    }
  }

  // 2. Secondary Rules Scan over outbound payload
  const secondarySpans = scanWithRules(combinedPayload);
  for (const span of secondarySpans) {
    if (approvedTokens.has(span.text)) continue;

    // Critical high-risk leaks: Cards, IBANs, SSNs, raw Phones, raw Emails
    if (['CARD', 'IBAN', 'EMAIL', 'PHONE'].includes(span.type)) {
      leaksFound.push(span.text);
      details.push(`Critical: High-risk ${span.type} detected unmasked ("${span.text}")`);
    } else if (['ID', 'DATE', 'ORG', 'PERSON'].includes(span.type)) {
      // Review items: IDs, dates, organizations, names that survived masking
      // Guard against standalone label words like "ID"
      if (span.text.toUpperCase() !== 'ID' && span.text.length >= 3 && !NON_ENTITY_VOCABULARY.has(span.text) && !reviewMap.has(span.text)) {
        reviewMap.set(span.text, {
          token: span.text,
          type: span.type,
          reason: `Unmasked ${span.type} (${span.text}) detected in outbound payload`,
          contextSnippet: extractContextSnippet(combinedPayload, span.text),
          isCritical: false,
          approved: false
        });
      }
    }
  }

  // 3. Independent Heuristic Pattern Checks for ID-like and Date-like tokens
  // Catches things like ORD-2026-88192, BCBS-NY-90238102, 04/18/1982
  const idRegex = /\b[A-Z0-9]{3,}(?:-[A-Z0-9]+){2,}\b|\b[A-Z]{2,}-\d{4,}\b/g;
  let match: RegExpExecArray | null;
  while ((match = idRegex.exec(sanitizedText)) !== null) {
    const token = match[0];
    if (token.toUpperCase() !== 'ID' && !approvedTokens.has(token) && !reviewMap.has(token) && !leaksFound.includes(token)) {
      reviewMap.set(token, {
        token,
        type: 'ID',
        reason: `Structured identifier token (${token}) needs review`,
        contextSnippet: extractContextSnippet(sanitizedText, token),
        isCritical: false,
        approved: false
      });
    }
  }

  const dateRegex = /\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b|\b\d{4}-\d{2}-\d{2}\b/g;
  while ((match = dateRegex.exec(sanitizedText)) !== null) {
    const token = match[0];
    if (!approvedTokens.has(token) && !reviewMap.has(token) && !leaksFound.includes(token)) {
      reviewMap.set(token, {
        token,
        type: 'DATE',
        reason: `Date token (${token}) needs review before release`,
        contextSnippet: extractContextSnippet(sanitizedText, token),
        isCritical: false,
        approved: false
      });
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
