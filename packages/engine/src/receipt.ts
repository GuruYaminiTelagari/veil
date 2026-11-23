import type { BorderReceipt, FirestoreReceiptMetadata, MaskedAllowance, StepRecord } from './types.ts';

/**
 * Converts any approved allowance into a safe, strictly masked representation.
 * Guarantees zero raw secrets can ever be written to exported JSON receipts or Firestore.
 */
export function maskAllowance(token: string, type?: string): { type: string; masked: string; display: string } {
  const trimmed = token.trim();
  let inferredType = type || 'SECRET';
  if (!type || type === 'ID' || type === 'SECRET') {
    if (/(?:\b(?:Doctor|Mister|Professor|Dr|Mr|Ms|Mrs|Miss|Prof)\b|\b(?:Dr|Mr|Ms|Mrs|Prof)\.)/i.test(trimmed) || /^[A-Z][a-z]+[ \t]+[A-Z][a-z]+$/.test(trimmed)) {
      inferredType = 'PERSON';
    } else if (/\b(?:Road|Rd|Street|St|Avenue|Ave|Drive|Lane|Ln|Boulevard|Blvd|Nagar|Colony|Apartment|Apartments|Apt|Sector|bakery|Station Road)\b/i.test(trimmed)) {
      inferredType = 'ADDRESS';
    } else if (/\b(?:Health|Hospital|Clinic|Systems?|Medical|Laboratory|Laboratories)\b/i.test(trimmed)) {
      inferredType = 'ORG';
    } else if (/\d{4}|\d{1,2}[./-]\d{1,2}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)|turned|born|DOB|years old|aged/i.test(trimmed)) {
      inferredType = 'DATE';
    } else if (/@/.test(trimmed)) {
      inferredType = 'EMAIL';
    } else if (/\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}|(?:zero|one|two|three|four|five|six|seven|eight|nine|oh)/i.test(trimmed)) {
      inferredType = 'PHONE';
    }
  }

  // Mask the raw token so no raw secret string is stored
  let masked = '';
  if (trimmed.length <= 4) {
    masked = `${trimmed[0]}***`;
  } else if (trimmed.length <= 8) {
    masked = `${trimmed.slice(0, 2)}***${trimmed.slice(-1)}`;
  } else {
    masked = `${trimmed.slice(0, 2)}***${trimmed.slice(-2)}`;
  }

  return {
    type: inferredType,
    masked,
    display: `[${inferredType}] ${masked}`
  };
}

export class ReceiptBuilder {
  private id: string;
  private ts: number;
  private caseFile: string;
  private steps: StepRecord[] = [];
  private maskedCount: number = 0;
  private occurrencesCount: number = 0;
  private charsSent: number = 0;
  private charsKeptPrivate: number = 0;
  private route: string = 'HYBRID_OPTIMAL';
  private outcome: 'SUCCESS' | 'BLOCKED_LEAK' | 'FALLBACK_RULES' | 'OFFLINE_POUCH' = 'SUCCESS';
  private approvedTokens: string[] = [];
  private approvedAllowances: MaskedAllowance[] = [];

  constructor(caseFile: string) {
    this.id = 'rcpt_' + Math.random().toString(36).substring(2, 9) + '_' + Date.now().toString(36);
    this.ts = Date.now();
    this.caseFile = caseFile;
  }

  public recordStep(
    name: string,
    brain: 'DEVICE' | 'CLOUD',
    ms: number,
    charsIn: number,
    charsOut: number,
    engine?: string,
    inferenceMode?: string
  ): this {
    this.steps.push({
      name,
      brain,
      ms,
      charsIn,
      charsOut,
      ...(engine ? { engine } : {}),
      ...(inferenceMode ? { inferenceMode } : {})
    });
    return this;
  }

  public setMaskStats(maskedCount: number, charsSent: number, totalOriginalChars: number, occurrencesCount?: number): this {
    this.maskedCount = maskedCount;
    this.occurrencesCount = occurrencesCount ?? maskedCount;
    this.charsSent = charsSent;
    this.charsKeptPrivate = Math.max(0, totalOriginalChars - charsSent);
    return this;
  }

  public setRoute(route: string): this {
    this.route = route;
    return this;
  }

  public setOutcome(outcome: 'SUCCESS' | 'BLOCKED_LEAK' | 'FALLBACK_RULES' | 'OFFLINE_POUCH'): this {
    this.outcome = outcome;
    return this;
  }

  public setApprovedTokens(tokens: Iterable<string | { type?: string; text?: string; masked?: string }>): this {
    this.approvedTokens = [];
    this.approvedAllowances = [];
    for (const t of tokens) {
      if (typeof t === 'string') {
        const maskedInfo = maskAllowance(t);
        this.approvedTokens.push(maskedInfo.display);
        this.approvedAllowances.push({ type: maskedInfo.type, masked: maskedInfo.masked });
      } else {
        const raw = t.text || t.masked || '';
        const maskedInfo = maskAllowance(raw, t.type);
        this.approvedTokens.push(maskedInfo.display);
        this.approvedAllowances.push({ type: maskedInfo.type, masked: maskedInfo.masked });
      }
    }
    return this;
  }

  public build(): BorderReceipt {
    let modelCount = 0;
    let rulesCount = 0;
    let cloudCount = 0;

    for (const step of this.steps) {
      if (step.brain === 'CLOUD' || step.engine?.includes('Cloud') || step.engine?.includes('Firebase')) {
        cloudCount++;
      } else if (
        step.engine === 'On-device model scan' ||
        step.engine === 'Nano leak second opinion' ||
        step.engine?.includes('Nano') ||
        step.engine?.includes('Small-Brain Reasoning')
      ) {
        modelCount++;
      } else {
        rulesCount++;
      }
    }

    const totalSteps = this.steps.length;
    const modelPct = totalSteps > 0 ? Math.round((modelCount / totalSteps) * 100) : 0;
    const rulesPct = totalSteps > 0 ? Math.round((rulesCount / totalSteps) * 100) : 0;
    const cloudPct = totalSteps > 0 ? Math.max(0, 100 - modelPct - rulesPct) : 0;
    const onDevicePercentage = totalSteps > 0 ? Math.round(((modelCount + rulesCount) / totalSteps) * 100) : 100;

    const computeSplit = {
      onDeviceModel: modelPct,
      localRules: rulesPct,
      cloud: cloudPct,
      counts: { model: modelCount, rules: rulesCount, cloud: cloudCount }
    };

    const closingLine =
      this.outcome === 'SUCCESS'
        ? 'Your secrets stayed home. Cloud reasoned over blind codenames.'
        : this.outcome === 'BLOCKED_LEAK'
          ? 'Customs Gate blocked egress. Zero unredacted bytes escaped.'
          : 'Processed locally in vault quarantine.';

    return {
      id: this.id,
      ts: this.ts,
      caseFile: this.caseFile,
      steps: [...this.steps],
      maskedCount: this.maskedCount,
      occurrencesCount: this.occurrencesCount,
      charsSent: this.charsSent,
      charsKeptPrivate: this.charsKeptPrivate,
      onDevicePercentage,
      computeSplit,
      route: this.route,
      outcome: this.outcome,
      closingLine,
      ...(this.approvedTokens.length > 0 ? {
        approvedTokens: [...this.approvedTokens],
        approvedAllowances: [...this.approvedAllowances]
      } : {})
    };
  }

  /**
   * Sanitizes the receipt down to strictly permitted metadata for Firestore.
   * Guarantees ZERO document content, secrets, or prompt texts can ever be sent.
   */
  public static toFirestoreMetadata(receipt: BorderReceipt): FirestoreReceiptMetadata {
    return {
      ts: receipt.ts,
      caseFile: receipt.caseFile,
      steps: receipt.steps.map(s => ({
        name: s.name,
        brain: s.brain,
        ms: s.ms,
        charsIn: s.charsIn,
        charsOut: s.charsOut,
        ...(s.engine ? { engine: s.engine } : {}),
        ...(s.inferenceMode ? { inferenceMode: s.inferenceMode } : {})
      })),
      masked: receipt.maskedCount,
      occurrences: receipt.occurrencesCount || receipt.maskedCount,
      charsSent: receipt.charsSent,
      route: receipt.route,
      outcome: receipt.outcome,
      ...(receipt.computeSplit ? {
        computeSplit: {
          onDeviceModel: receipt.computeSplit.onDeviceModel,
          localRules: receipt.computeSplit.localRules,
          cloud: receipt.computeSplit.cloud
        }
      } : {}),
      ...(receipt.approvedAllowances && receipt.approvedAllowances.length > 0 ? {
        approvedAllowances: receipt.approvedAllowances.map(a => ({ type: a.type, masked: a.masked }))
      } : {})
    };
  }

  public toFirestoreMetadata(receipt: BorderReceipt): FirestoreReceiptMetadata {
    return ReceiptBuilder.toFirestoreMetadata(receipt);
  }
}
