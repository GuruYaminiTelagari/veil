import type { BorderReceipt, FirestoreReceiptMetadata, StepRecord } from './types.ts';

export class ReceiptBuilder {
  private id: string;
  private ts: number;
  private caseFile: string;
  private steps: StepRecord[] = [];
  private maskedCount: number = 0;
  private charsSent: number = 0;
  private charsKeptPrivate: number = 0;
  private route: string = 'HYBRID_OPTIMAL';
  private outcome: 'SUCCESS' | 'BLOCKED_LEAK' | 'FALLBACK_RULES' | 'OFFLINE_POUCH' = 'SUCCESS';
  private approvedTokens: string[] = [];

  constructor(caseFile: string) {
    this.id = 'rcpt_' + Math.random().toString(36).substring(2, 9) + '_' + Date.now().toString(36);
    this.ts = Date.now();
    this.caseFile = caseFile;
  }

  public recordStep(name: string, brain: 'DEVICE' | 'CLOUD', ms: number, charsIn: number, charsOut: number): this {
    this.steps.push({ name, brain, ms, charsIn, charsOut });
    return this;
  }

  public setMaskStats(maskedCount: number, charsSent: number, totalOriginalChars: number): this {
    this.maskedCount = maskedCount;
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

  public setApprovedTokens(tokens: string[]): this {
    this.approvedTokens = [...tokens];
    return this;
  }

  public build(): BorderReceipt {
    let deviceCount = 0;
    let cloudCount = 0;

    for (const step of this.steps) {
      if (step.brain === 'DEVICE') deviceCount++;
      else if (step.brain === 'CLOUD') cloudCount++;
    }

    const totalSteps = deviceCount + cloudCount;
    const onDevicePercentage = totalSteps > 0 ? Math.round((deviceCount / totalSteps) * 100) : 100;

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
      charsSent: this.charsSent,
      charsKeptPrivate: this.charsKeptPrivate,
      onDevicePercentage,
      route: this.route,
      outcome: this.outcome,
      closingLine,
      ...(this.approvedTokens.length > 0 ? { approvedTokens: [...this.approvedTokens] } : {})
    };
  }

  /**
   * Sanitizes the receipt down to strictly permitted metadata for Firestore.
   * Guarantees ZERO document content, secrets, or prompt texts can ever be sent.
   */
  public toFirestoreMetadata(receipt: BorderReceipt): FirestoreReceiptMetadata {
    return {
      ts: receipt.ts,
      caseFile: receipt.caseFile,
      steps: receipt.steps.map(s => ({
        name: s.name,
        brain: s.brain,
        ms: s.ms,
        charsIn: s.charsIn,
        charsOut: s.charsOut
      })),
      masked: receipt.maskedCount,
      charsSent: receipt.charsSent,
      route: receipt.route,
      outcome: receipt.outcome
    };
  }
}
