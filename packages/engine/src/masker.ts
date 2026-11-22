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

  // Open dial: Names (PERSON) and similar items are NOT masked by the scanner,
  // leaving them in the outbound text so the Customs Gate audit has real work to do.
  // Only high-risk technical/financial secrets (CARD, IBAN, ID) are masked by the scanner.
  const openDirectIdentifiers: Set<EntityType> = new Set([
    'CARD',
    'IBAN',
    'ID'
  ]);

  return spans.filter(s => openDirectIdentifiers.has(s.type) || s.isUserAdded);
}

const FACILITY_WORDS_PATTERN = /\b(?:Health|Hospital|Clinic|Systems?|Medical|Center|Laboratory|Laboratories|Metro|Metropolitan|General|Care|Infirmary|Pharmacy|Dynamics|Ventures|Capital|Financial|Group|Corporation|Corp|LLC|Inc)\b/i;

/**
 * Removes overlapping spans, prioritizing longer spans and higher confidence.
 * Merges adjacent tokens (e.g. "Metro", "Metro Health", and "Metro Health North" into one ORG span).
 * Enforces ORG classification for facility names and keywords (never tag facility words as PERSON).
 */
export function deduplicateAndMergeSpans(spans: SensitiveSpan[], originalText?: string): SensitiveSpan[] {
  if (spans.length === 0) return [];

  // Enforce ORG classification for any span containing facility keywords (never tag facility words as PERSON)
  const normalizedSpans = spans.map(s => {
    if (FACILITY_WORDS_PATTERN.test(s.text)) {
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

    // Case 1: Current span is completely inside previous span (e.g. prev is "Metro Health North", span is "Metro" or "Metro Health")
    if (span.start >= prev.start && span.end <= prev.end) {
      if (span.type === 'ORG') {
        prev.type = 'ORG';
      }
      continue;
    }

    // Case 2: Overlapping span (starts before prev.end and extends past prev.end on the same line)
    if (span.start < prev.end && span.end > prev.end) {
      const isSameLine = originalText ? !originalText.slice(prev.start, span.end).includes('\n') : true;
      if (
        isSameLine &&
        (prev.type === 'ORG' ||
        span.type === 'ORG' ||
        prev.type === span.type ||
        FACILITY_WORDS_PATTERN.test(span.text) ||
        FACILITY_WORDS_PATTERN.test(prev.text))
      ) {
        prev.end = span.end;
        prev.type = 'ORG';
        if (originalText && originalText.length >= prev.end) {
          prev.text = originalText.slice(prev.start, prev.end);
        } else {
          prev.text = span.text.length > prev.text.length ? span.text : `${prev.text} ${span.text}`.trim();
        }
      } else if (span.confidence > prev.confidence) {
        merged[merged.length - 1] = { ...span };
      }
      continue;
    }

    // Case 3: Adjacent or multi-line tokens (e.g. "Metro Health" + "North" or "METROPOLITAN GENERAL HEALTH SYSTEM\nCLINICAL LABORATORY")
    if (span.start >= prev.end && span.start <= prev.end + 4) {
      const between = originalText && originalText.length >= span.start ? originalText.slice(prev.end, span.start) : ' ';
      const isWhitespace = /^\s*$/.test(between);
      const isSameLine = !between.includes('\n') && !between.includes('\r');
      const isFacilityModifier = /^(?:North|South|East|West|Central|Main|Plaza|Branch|System|Systems|Center|Clinic|Hospital|Health|Group|Inc|LLC|Services|Department)$/i.test(span.text);

      // Merge multi-line organization spans into one span and one chip
      if (
        isWhitespace &&
        ((prev.type === 'ORG' && span.type === 'ORG') ||
        (isSameLine && ((prev.type === 'ORG' && isFacilityModifier) || (span.type === 'ORG' && FACILITY_WORDS_PATTERN.test(prev.text)))))
      ) {
        prev.end = span.end;
        prev.type = 'ORG';
        if (originalText && originalText.length >= prev.end) {
          prev.text = originalText.slice(prev.start, prev.end);
        } else {
          prev.text = `${prev.text} ${span.text}`.trim();
        }
        continue;
      }
    }

    merged.push({ ...span });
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
  const cleanSpans = deduplicateAndMergeSpans(filtered, originalText);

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
