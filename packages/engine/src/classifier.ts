import type { CaseFileId } from './types.ts';

export interface DocumentTypeDetection {
  caseId: CaseFileId;
  title: string;
  detectedName: string;
  matchedKeywords: string[];
}

export interface MismatchNotice {
  message: string;
  targetCaseId: CaseFileId;
  targetTitle: string;
  detectedName: string;
}

/**
 * Fast, deterministic document type classifier for paste & upload detection.
 * Identifies lab terms, contract terms, money/collections terms, and email headers.
 */
export function detectDocumentType(text: string): DocumentTypeDetection | null {
  if (!text || text.trim().length < 25) return null;

  // 1. Check for email headers
  const emailHeaderMatches = text.match(/(?:^|\n)(?:From|To|Subject|Date|Cc|Sent|Reply-To):\s+[^\n]+/gi);
  if (emailHeaderMatches && emailHeaderMatches.length >= 2) {
    return {
      caseId: 'reply',
      title: 'Reply Drafter',
      detectedName: 'an email thread',
      matchedKeywords: emailHeaderMatches.slice(0, 3)
    };
  }

  // 2. Check for Medical Lab terms
  const labKeywords = [
    /\bWBC\b/i,
    /\bRBC\b/i,
    /\bHemoglobin\b/i,
    /\bPlatelets\b/i,
    /\bFasting Blood Glucose\b/i,
    /\bSerum Creatinine\b/i,
    /\beGFR\b/i,
    /\bCholesterol\b/i,
    /\bTriglycerides\b/i,
    /\bmg\/dL\b/i,
    /\bx10\^3\/uL\b/i,
    /\bReference Interval\b/i,
    /\bClinical Laboratory\b/i,
    /\bHematology\b/i,
    /\bMetabolic Panel\b/i
  ];
  const matchedLab = labKeywords.filter(re => re.test(text));
  if (matchedLab.length >= 2) {
    return {
      caseId: 'medical',
      title: 'Medical Lab Translator',
      detectedName: 'a medical lab report',
      matchedKeywords: matchedLab.map(r => r.source)
    };
  }

  // 3. Check for Legal Contract terms
  const contractKeywords = [
    /\bAgreement\b/i,
    /\bNon-Disclosure\b/i,
    /\bConfidentiality\b/i,
    /\bIndemnif(?:y|ication)\b/i,
    /\bNon-Compete\b/i,
    /\bGoverning Law\b/i,
    /\bIn witness whereof\b/i,
    /\bConsulting Services\b/i,
    /\bIntellectual Property Assignment\b/i,
    /\bRestrictive Covenants\b/i,
    /\bLiability Cap\b/i,
    /\bUnlimited Liability\b/i
  ];
  const matchedContract = contractKeywords.filter(re => re.test(text));
  if (matchedContract.length >= 2) {
    return {
      caseId: 'contract',
      title: 'Contract Red Flags',
      detectedName: 'a contract',
      matchedKeywords: matchedContract.map(r => r.source)
    };
  }

  // 4. Check for Financial / Debt / Money terms
  const moneyKeywords = [
    /\bDelinquent Balance\b/i,
    /\bRemittance Demand\b/i,
    /\bPast Due\b/i,
    /\bOutstanding Principal\b/i,
    /\bAccrued Interest\b/i,
    /\bAPR\b/i,
    /\bRevolving Credit\b/i,
    /\bRecovery and Loss\b/i,
    /\bCollection Remedies\b/i,
    /\bSurcharge\b/i,
    /\bAccount Number:\s*[0-9-]+\b/i
  ];
  const matchedMoney = moneyKeywords.filter(re => re.test(text));
  if (matchedMoney.length >= 2) {
    return {
      caseId: 'money',
      title: 'Money Letter',
      detectedName: 'a financial notice',
      matchedKeywords: matchedMoney.map(r => r.source)
    };
  }

  return null;
}

/**
 * Returns a mismatch notice object or null if text matches current case file
 * (or if no specific type is detected).
 * e.g. "This looks like a contract. Switch to Contract Red Flags?"
 */
export function getDocumentMismatchNotice(
  text: string,
  currentCaseId: CaseFileId
): MismatchNotice | null {
  const detected = detectDocumentType(text);
  if (!detected) return null;

  if (detected.caseId !== currentCaseId) {
    return {
      message: `This looks like ${detected.detectedName}. Switch to ${detected.title}?`,
      targetCaseId: detected.caseId,
      targetTitle: detected.title,
      detectedName: detected.detectedName
    };
  }

  return null;
}
