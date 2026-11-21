export type EntityType =
  | 'PERSON'
  | 'AMOUNT'
  | 'ORG'
  | 'LOCATION'
  | 'EMAIL'
  | 'PHONE'
  | 'CARD'
  | 'IBAN'
  | 'ID'
  | 'HEALTH'
  | 'DATE'
  | 'URL'
  | 'ADDRESS';

export type SensitivityDial = 'Strict' | 'Balanced' | 'Open';

export type SensitivityLevel = 'Green' | 'Amber' | 'Red';

export type BrainSource = 'DEVICE' | 'CLOUD';

export interface SensitiveSpan {
  text: string;
  type: EntityType;
  confidence: number;
  start: number;
  end: number;
  codename?: string;
  isUserAdded?: boolean;
}

export interface VaultEntry {
  codename: string;
  originalText: string;
  type: EntityType;
  occurrences: number;
}

export interface MaskResult {
  maskedText: string;
  vault: Record<string, VaultEntry>;
  spans: SensitiveSpan[];
  sensitivityLevel: SensitivityLevel;
  residualRiskScore: number;
  residualRiskNote: string;
}

declare const AuditedPayloadBrand: unique symbol;

/**
 * Branded type ensuring NO payload can ever be sent to the cloud Oracle
 * unless stamped with an audit verification by the Customs Gate.
 */
export type AuditedPayload = {
  readonly [AuditedPayloadBrand]: true;
  readonly sanitizedText: string;
  readonly systemPrompt: string;
  readonly auditTimestamp: number;
  readonly auditPassed: boolean;
  readonly maskedCount: number;
  readonly charsSent: number;
  readonly approvedTokens?: string[];
};

export interface AuditFlaggedItem {
  token: string;
  type: EntityType;
  reason: string;
  contextSnippet: string;
  isCritical: boolean;
  approved?: boolean;
}

export interface LeakAuditResult {
  passed: boolean;
  leaksFound: string[];
  itemsNeedingReview: AuditFlaggedItem[];
  knownSecretsCount: number;
  unreviewedCount: number;
  auditScore: number;
  details: string[];
}

export interface StepRecord {
  name: string;
  brain: BrainSource;
  ms: number;
  charsIn: number;
  charsOut: number;
}

export interface BorderReceipt {
  id: string;
  ts: number;
  caseFile: string;
  steps: StepRecord[];
  maskedCount: number;
  charsSent: number;
  charsKeptPrivate: number;
  onDevicePercentage: number;
  route: string;
  outcome: 'SUCCESS' | 'BLOCKED_LEAK' | 'FALLBACK_RULES' | 'OFFLINE_POUCH';
  closingLine: string;
  approvedTokens?: string[];
}

export interface FirestoreReceiptMetadata {
  ts: number;
  caseFile: string;
  steps: Array<{ name: string; brain: BrainSource; ms: number; charsIn: number; charsOut: number }>;
  masked: number;
  charsSent: number;
  route: string;
  outcome: string;
}

export interface RemoteConfigPolicy {
  cloudEnabled: boolean;
  complexityThreshold: number;
  defaultSensitivity: SensitivityDial;
  promptVersion: string;
  regionVersion: string;
  maxChunkChars: number;
}

export interface UnsealResult {
  unsealedText: string;
  unsealedCount: number;
  warnings: string[];
  hallucinations: string[];
  hasGenericStandIns: boolean;
  genericStandInsFound: string[];
  unhandledPayloadTokens: string[];
  allPayloadTokensHandled: boolean;
}

export type CaseFileId = 'medical' | 'contract' | 'money' | 'reply';

export interface CaseFile {
  id: CaseFileId;
  title: string;
  category: string;
  defaultInput: string;
  cloudTaskPrompt: string;
  description: string;
}
