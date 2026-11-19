import type { AuditedPayload, LeakAuditResult } from './types.ts';
import { LocalVault } from './vault.ts';
import { scanWithRules } from './rulesScanner.ts';

/**
 * Independent Leak Audit.
 * Scans the outbound sanitized text and prompt before it can leave the device.
 * Checks:
 * 1. Vault Secrets Check: Ensures none of the secret strings from the vault exist in the payload.
 * 2. Secondary Rules Scan: Runs rulesScanner over the payload to detect any un-redacted PII.
 */
export function auditOutboundPayload(
  sanitizedText: string,
  systemPrompt: string,
  vault: LocalVault
): LeakAuditResult {
  const leaksFound: string[] = [];
  const details: string[] = [];

  const combinedPayload = `${sanitizedText}\n${systemPrompt}`;
  const lowerCombined = combinedPayload.toLowerCase();

  // 1. Vault Secrets Check
  const secrets = vault.getAllSecretValues();
  for (const secret of secrets) {
    // Skip very short generic words (e.g. single digit or 2-letter states) to avoid false positives
    if (secret.length < 3) continue;

    const lowerSecret = secret.toLowerCase();
    if (lowerCombined.includes(lowerSecret)) {
      leaksFound.push(secret);
      details.push(`Vault secret "${secret}" was detected unmasked in outbound payload.`);
    }
  }

  // 2. Secondary Rules Scan over outbound payload
  const secondarySpans = scanWithRules(combinedPayload);
  for (const span of secondarySpans) {
    // If it's a high-sensitivity leak (Credit Card, SSN, Email, IBAN, Phone)
    if (['CARD', 'IBAN', 'ID', 'EMAIL', 'PHONE'].includes(span.type)) {
      leaksFound.push(span.text);
      details.push(`High-risk pattern detected in outbound payload: ${span.type} ("${span.text}")`);
    }
  }

  const passed = leaksFound.length === 0;
  const auditScore = passed ? 100 : Math.max(0, 100 - leaksFound.length * 25);

  return {
    passed,
    leaksFound: Array.from(new Set(leaksFound)),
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
  vault: LocalVault
): AuditedPayload {
  const audit = auditOutboundPayload(sanitizedText, systemPrompt, vault);

  if (!audit.passed) {
    throw new Error(
      `Customs Gate Security Violation: Payload failed independent leak audit with ${audit.leaksFound.length} detected leak(s). Release blocked.`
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
