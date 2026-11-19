import { LocalVault } from './vault.ts';
import type { UnsealResult } from './types.ts';

/**
 * Regex matching any generated codename token (e.g. PERSON_A, AMOUNT_1, ORG_BC, etc.)
 */
export const CODENAME_PATTERN = /\b([A-Z]+_[A-Z0-9]+)\b/g;

/**
 * Unseals the cloud model's response on-device by substituting codenames
 * with original secret values from the LocalVault.
 *
 * Simultaneously verifies:
 * 1. That no unknown/hallucinated codenames were fabricated by the cloud model.
 * 2. That all valid codenames are properly mapped.
 */
export function unsealResponse(
  cloudResponseText: string,
  vault: LocalVault
): UnsealResult {
  let unsealedText = cloudResponseText;
  let unsealedCount = 0;
  const warnings: string[] = [];
  const hallucinations: string[] = [];

  // Find all codename-like tokens in the response text
  const tokensFound = new Set<string>();
  let match: RegExpExecArray | null;
  const tokenRegex = new RegExp(CODENAME_PATTERN.source, 'g');

  while ((match = tokenRegex.exec(cloudResponseText)) !== null) {
    tokensFound.add(match[1]);
  }

  for (const token of tokensFound) {
    const entry = vault.resolveCodename(token);
    if (entry) {
      // Replace all occurrences of this codename with the original text
      const tokenEscaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const replaceRegex = new RegExp(`\\b${tokenEscaped}\\b`, 'g');
      unsealedText = unsealedText.replace(replaceRegex, () => {
        unsealedCount++;
        return entry.originalText;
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
    hallucinations
  };
}
