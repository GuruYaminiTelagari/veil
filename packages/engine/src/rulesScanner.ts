import type { EntityType, SensitiveSpan } from './types.ts';

/**
 * Validates a number string using the Luhn checksum algorithm.
 */
export function isValidLuhn(numberString: string): boolean {
  const sanitized = numberString.replace(/[\s-]/g, '');
  if (!/^\d{11,19}$/.test(sanitized)) return false;

  let sum = 0;
  let alternate = false;

  for (let i = sanitized.length - 1; i >= 0; i--) {
    let digit = parseInt(sanitized.charAt(i), 10);
    if (alternate) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    alternate = !alternate;
  }

  return sum % 10 === 0;
}

/**
 * Validates an International Bank Account Number (IBAN) using MOD-97.
 */
export function isValidIBAN(ibanString: string): boolean {
  const sanitized = ibanString.replace(/[\s-]/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{4,30}$/.test(sanitized)) return false;

  // Rearrange: move the first four characters to the end
  const rearranged = sanitized.slice(4) + sanitized.slice(0, 4);

  // Convert letters to numbers (A=10, B=11, ..., Z=35)
  let numeric = '';
  for (let i = 0; i < rearranged.length; i++) {
    const code = rearranged.charCodeAt(i);
    if (code >= 65 && code <= 90) {
      numeric += (code - 55).toString();
    } else {
      numeric += rearranged.charAt(i);
    }
  }

  // Large integer MOD-97 piece by piece
  let remainder = 0;
  for (let i = 0; i < numeric.length; i += 7) {
    const chunk = remainder.toString() + numeric.substring(i, i + 7);
    remainder = parseInt(chunk, 10) % 97;
  }

  return remainder === 1;
}

/**
 * Deterministic Rules-based Scanner.
 * Operates purely on-device with zero network calls.
 */
export function scanWithRules(text: string): SensitiveSpan[] {
  const spans: SensitiveSpan[] = [];

  const addSpan = (start: number, end: number, textMatch: string, type: EntityType, confidence: number = 0.95) => {
    // Avoid exact duplicate spans
    if (!spans.some(s => s.start === start && s.end === end)) {
      spans.push({
        text: textMatch,
        type,
        confidence,
        start,
        end
      });
    }
  };

  // 1. Emails
  const emailRegex = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
  let match: RegExpExecArray | null;
  while ((match = emailRegex.exec(text)) !== null) {
    addSpan(match.index, match.index + match[0].length, match[0], 'EMAIL', 1.0);
  }

  // 2. SSN and National IDs (e.g. 123-45-6789 or Tax ID)
  const ssnRegex = /\b\d{3}-\d{2}-\d{4}\b/g;
  while ((match = ssnRegex.exec(text)) !== null) {
    addSpan(match.index, match.index + match[0].length, match[0], 'ID', 0.99);
  }

  // 3. Credit Cards (with Luhn validation check)
  const cardRegex = /\b(?:\d{4}[ -]?){3}\d{4}\b|\b\d{15,16}\b/g;
  while ((match = cardRegex.exec(text)) !== null) {
    if (isValidLuhn(match[0])) {
      addSpan(match.index, match.index + match[0].length, match[0], 'CARD', 1.0);
    }
  }

  // 4. IBANs
  const ibanRegex = /\b[A-Z]{2}\d{2}[A-Z0-9\s-]{12,32}\b/g;
  while ((match = ibanRegex.exec(text)) !== null) {
    if (isValidIBAN(match[0])) {
      addSpan(match.index, match.index + match[0].length, match[0], 'IBAN', 1.0);
    }
  }

  // 5. Phone numbers (US/Intl formats)
  const phoneRegex = /(?:\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}\b/g;
  while ((match = phoneRegex.exec(text)) !== null) {
    // Check it's not part of an already matched ID or card
    const raw = match[0].trim();
    if (raw.replace(/\D/g, '').length >= 10) {
      addSpan(match.index, match.index + match[0].length, match[0], 'PHONE', 0.92);
    }
  }

  // 6. Monetary Amounts ($1,234.56, €450, USD 300,000, £99.99)
  const amountRegex = /(?:[\$€£¥₹]|USD|EUR|GBP|INR)\s?\d+(?:,\d{3})*(?:\.\d{2})?\b|\b\d+(?:,\d{3})*(?:\.\d{2})?\s?(?:dollars|euros|cents|USD|EUR)/gi;
  while ((match = amountRegex.exec(text)) !== null) {
    addSpan(match.index, match.index + match[0].length, match[0], 'AMOUNT', 0.95);
  }

  // 7. Dates (e.g. DOB: 05/12/1984, born 1990-01-01, January 15, 1985)
  const dateRegex = /\b(?:\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{4}-\d{2}-\d{2}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* \d{1,2}(?:st|nd|rd|th)?,? \d{4})\b/gi;
  while ((match = dateRegex.exec(text)) !== null) {
    addSpan(match.index, match.index + match[0].length, match[0], 'DATE', 0.88);
  }

  // 8. Health and Medical Identifiers (MRN, Patient ID, Rx)
  const healthIdRegex = /\b(?:MRN|Medical Record No|Patient ID|Rx#?|Prescription ID)[:\s]+[A-Z0-9-]+\b/gi;
  while ((match = healthIdRegex.exec(text)) !== null) {
    addSpan(match.index, match.index + match[0].length, match[0], 'HEALTH', 0.98);
  }

  // 9. URLs
  const urlRegex = /https?:\/\/[^\s/$.?#].[^\s]*/gi;
  while ((match = urlRegex.exec(text)) !== null) {
    addSpan(match.index, match.index + match[0].length, match[0], 'URL', 0.98);
  }

  // Sort spans in ascending start order
  return spans.sort((a, b) => a.start - b.start);
}
