import { LocalVault } from './vault.ts';
import type { EntityType, MaskResult, SensitivityDial, SensitivityLevel, SensitiveSpan } from './types.ts';

/**
 * Filter spans according to the chosen sensitivity dial.
 */
export function filterSpansByDial(spans: SensitiveSpan[], dial: SensitivityDial): SensitiveSpan[] {
  if (dial === 'Strict') {
    return spans;
  }

  if (dial === 'Balanced') {
    // Balanced keeps common dates and generic amounts, but masks personal identifiers & financials
    return spans.filter(s => {
      if (s.isUserAdded) return true;
      if (s.type === 'DATE' && s.confidence < 0.9) return false;
      return true;
    });
  }

  // Open: Masks only direct identifiers
  const directIdentifiers: Set<EntityType> = new Set([
    'PERSON',
    'ID',
    'CARD',
    'EMAIL',
    'PHONE',
    'IBAN',
    'HEALTH'
  ]);

  return spans.filter(s => directIdentifiers.has(s.type) || s.isUserAdded);
}

/**
 * Removes overlapping spans, prioritizing longer spans and higher confidence.
 * Merges adjacent tokens (e.g. "Metro Health" + "North" into "Metro Health North").
 * Enforces ORG classification for facility names with words like Health, Hospital, Clinic, Systems.
 */
export function deduplicateAndMergeSpans(spans: SensitiveSpan[]): SensitiveSpan[] {
  if (spans.length === 0) return [];

  // Enforce ORG classification for any span containing facility keywords
  const normalizedSpans = spans.map(s => {
    if (/\b(?:Health|Hospital|Clinic|Systems?|Medical Center|Laboratory)\b/i.test(s.text)) {
      return { ...s, type: 'ORG' as EntityType };
    }
    return { ...s };
  });

  // Sort by start position ascending, length descending
  const sorted = [...normalizedSpans].sort((a, b) => {
    if (a.start !== b.start) return a.start - b.start;
    return (b.end - b.start) - (a.end - a.start);
  });

  const merged: SensitiveSpan[] = [];

  for (const span of sorted) {
    if (merged.length === 0) {
      merged.push({ ...span });
      continue;
    }

    const prev = merged[merged.length - 1];

    // Check if current span overlaps with previous span
    if (span.start < prev.end) {
      // Overlap: keep the one with higher confidence or longer reach
      if (span.end > prev.end) {
        if (prev.type === 'ORG' && (span.type === 'ORG' || /^(?:North|South|East|West|Central)$/i.test(span.text))) {
          // Merge overlapping/extending facility tokens
          prev.end = span.end;
          prev.text = span.text.length > prev.text.length ? span.text : prev.text;
        } else if (span.confidence > prev.confidence) {
          merged[merged.length - 1] = { ...span };
        }
      }
    } else if (span.start === prev.end || span.start === prev.end + 1) {
      // Adjacent tokens: merge if both are ORG or if prev is ORG and current is a facility modifier (e.g. "Metro Health" + "North")
      if (
        (prev.type === 'ORG' && span.type === 'ORG') ||
        (prev.type === 'ORG' && /^(?:North|South|East|West|Central|Systems?|System|Clinic|Hospital|Center)$/i.test(span.text))
      ) {
        prev.end = span.end;
        prev.text = `${prev.text} ${span.text}`.trim();
      } else {
        merged.push({ ...span });
      }
    } else {
      merged.push({ ...span });
    }
  }

  // De-duplicate identical spans (exact same start and end)
  const uniqueSpans: SensitiveSpan[] = [];
  const seenRanges = new Set<string>();
  for (const s of merged) {
    const key = `${s.start}-${s.end}-${s.type}`;
    if (!seenRanges.has(key)) {
      seenRanges.add(key);
      uniqueSpans.push(s);
    }
  }

  return uniqueSpans;
}

/**
 * Calculates sensitivity level (Green, Amber, Red) and residual re-identification risk.
 */
export function assessSensitivity(
  originalText: string,
  maskedSpans: SensitiveSpan[],
  dial: SensitivityDial
): { level: SensitivityLevel; riskScore: number; riskNote: string } {
  let score = 0;

  for (const span of maskedSpans) {
    switch (span.type) {
      case 'CARD':
      case 'IBAN':
      case 'ID':
        score += 35;
        break;
      case 'HEALTH':
      case 'PERSON':
      case 'PHONE':
        score += 20;
        break;
      case 'EMAIL':
      case 'AMOUNT':
        score += 15;
        break;
      default:
        score += 8;
        break;
    }
  }

  // Check for residual context clues (e.g. rare designations, company names, specific addresses)
  let residualRiskNote = 'Low residual risk: primary direct identifiers are shielded.';
  if (score >= 60 || maskedSpans.length >= 6) {
    residualRiskNote =
      'Elevated risk: document contains dense relational entities. Codenames preserve graph topology, but unique phrasing or rare roles could offer indirect clues.';
  } else if (score >= 30) {
    residualRiskNote =
      'Moderate risk: direct identifiers replaced with stable tokens. Cloud model sees structure without raw PII.';
  }

  if (dial === 'Open') {
    score = Math.min(score, 40);
  }

  let level: SensitivityLevel = 'Green';
  if (score >= 60) level = 'Red';
  else if (score >= 25) level = 'Amber';

  return { level, riskScore: score, riskNote: residualRiskNote };
}

/**
 * Mask raw document text using the LocalVault and active sensitivity dial.
 * Returns masked text, vault snapshot, and risk assessment.
 */
export function maskText(
  originalText: string,
  rawSpans: SensitiveSpan[],
  vault: LocalVault,
  dial: SensitivityDial = 'Strict'
): MaskResult {
  const filtered = filterSpansByDial(rawSpans, dial);
  const cleanSpans = deduplicateAndMergeSpans(filtered);

  // Assign stable codenames in the vault
  for (const span of cleanSpans) {
    span.codename = vault.getOrAssignCodename(span.text, span.type);
  }

  // Perform backwards substitution to maintain substring offset integrity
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
