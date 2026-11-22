import { LocalVault } from './vault.ts';
import type { UnsealResult } from './types.ts';

/**
 * Regex matching any generated codename token (e.g. PERSON_A, AMOUNT_1, ORG_BC, etc.)
 */
export const CODENAME_PATTERN = /\b([A-Z]+_[A-Z0-9]+)\b/g;

/**
 * Generic stand-in words that indicate the cloud model substituted a placeholder
 * instead of preserving the exact codename token verbatim (e.g. PATIENT, PHYSICIAN).
 */
export const GENERIC_STAND_IN_PATTERN = /\b(PATIENT|PHYSICIAN|DOCTOR|CLIENT|CUSTOMER)\b/g;

/**
 * Checks whether all codename tokens present in the outbound payload were handled in the response.
 */
export function checkPayloadTokensHandled(
  payloadText: string,
  cloudResponseText: string
): { unhandled: string[]; handled: string[]; allHandled: boolean } {
  const payloadTokens = new Set<string>();
  let match: RegExpExecArray | null;
  const tokenRegex = new RegExp(CODENAME_PATTERN.source, 'g');

  while ((match = tokenRegex.exec(payloadText)) !== null) {
    payloadTokens.add(match[1]);
  }

  const handled: string[] = [];
  const unhandled: string[] = [];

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

/**
 * Unseals the cloud model's response on-device by substituting codenames
 * with original secret values from the LocalVault.
 *
 * Simultaneously verifies:
 * 1. That no unknown/hallucinated codenames were fabricated by the cloud model.
 * 2. That all valid codenames are properly mapped.
 * 3. That the model preserved exact codenames and did not substitute generic stand-ins like PATIENT or PHYSICIAN.
 * 4. That payload tokens used in the outbound request are properly handled.
 */
export function unsealResponse(
  cloudResponseText: string,
  vault: LocalVault,
  payloadText?: string,
  isOfflineRulesFallback?: boolean
): UnsealResult {
  const isOffline = isOfflineRulesFallback || cloudResponseText.startsWith('### 📋 Rules-Based Offline Summary');
  let unsealedText = cloudResponseText;
  let unsealedCount = 0;
  const warnings: string[] = [];
  const hallucinations: string[] = [];

  // Check for generic stand-in words (e.g. PATIENT, PHYSICIAN) only if not offline rules summary
  const standInMatches = new Set<string>();
  if (!isOffline) {
    let standInMatch: RegExpExecArray | null;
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
  let unhandledPayloadTokens: string[] = [];
  let allPayloadTokensHandled = true;
  if (payloadText && !isOffline) {
    const check = checkPayloadTokensHandled(payloadText, cloudResponseText);
    unhandledPayloadTokens = check.unhandled;
    allPayloadTokensHandled = check.allHandled;
    if (!allPayloadTokensHandled) {
      warnings.push(`Notice: Outbound payload token(s) [${unhandledPayloadTokens.join(', ')}] were omitted from model synthesis.`);
    }
  }

  // Find all codename-like tokens in the response text
  const tokensFound = new Set<string>();
  let match: RegExpExecArray | null;
  const tokenRegex = new RegExp(CODENAME_PATTERN.source, 'g');

  while ((match = tokenRegex.exec(cloudResponseText)) !== null) {
    tokensFound.add(match[1]);
  }

  const isJson = cloudResponseText.trim().startsWith('{') || cloudResponseText.trim().startsWith('```');

  for (const token of tokensFound) {
    const entry = vault.resolveCodename(token);
    if (entry) {
      // Replace all occurrences of this codename with the original text
      const tokenEscaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const replaceRegex = new RegExp(`\\b${tokenEscaped}\\b`, 'g');
      unsealedText = unsealedText.replace(replaceRegex, () => {
        unsealedCount++;
        return isJson ? entry.originalText.replace(/\r?\n/g, ' ') : entry.originalText;
      });
    } else {
      // Hallucinated codename: token resembles a codename (e.g. PERSON_Z) but is absent from the vault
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
