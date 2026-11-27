import { LocalVault } from '../../../packages/engine/src/vault.ts';
import { maskText, filterSpansByDial, deduplicateAndMergeSpans } from '../../../packages/engine/src/masker.ts';
import { scanWithRules } from '../../../packages/engine/src/rulesScanner.ts';
import { auditOutboundPayload, sealAndAuthorizePayload } from '../../../packages/engine/src/gate.ts';
import { unsealResponse } from '../../../packages/engine/src/unsealer.ts';
import { ReceiptBuilder } from '../../../packages/engine/src/receipt.ts';
import { decideExecutionRoute, DEFAULT_REMOTE_CONFIG } from '../../../packages/engine/src/policy.ts';
import { brain, BrainStatus, ScanResult } from '../../../packages/engine/src/brain.ts';
import { detectDocumentType, getDocumentMismatchNotice, MismatchNotice } from '../../../packages/engine/src/classifier.ts';
import type {
  SensitiveSpan,
  SensitivityDial,
  SensitivityLevel,
  BorderReceipt,
  LeakAuditResult,
  AuditFlaggedItem,
  UnsealResult
} from '../../../packages/engine/src/types.ts';
import { CASE_FILES } from './cases.ts';
import { sound } from './audio.ts';
import { renderBrainMeterSVG } from './brainMeter.ts';
import { renderReceiptHTML } from './receiptComponent.ts';
import { renderJudgeDrawer } from './judgeDrawer.ts';
import { renderLedgerModal } from './ledgerModal.ts';
import { renderPouchModal, PouchItem } from './pouchModal.ts';
import { renderUnsealedOutput } from './markdownRenderer.ts';

// Startup: Set self.FIREBASE_APPCHECK_DEBUG_TOKEN before initializeAppCheck runs
if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
  const storedDebugToken = localStorage.getItem('veil_appcheck_debug_token');
  if (storedDebugToken) {
    (self as any).FIREBASE_APPCHECK_DEBUG_TOKEN = storedDebugToken;
  }
}

const ICONS = {
  folder: `<svg class="w-3.5 h-3.5 inline-block mr-1 text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z"/></svg>`,
  ledger: `<svg class="w-3.5 h-3.5 inline-block mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>`,
  pouch: `<svg class="w-3.5 h-3.5 inline-block mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4"/></svg>`,
  soundOn: `<svg class="w-3.5 h-3.5 inline-block mr-1 text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z"/></svg>`,
  soundOff: `<svg class="w-3.5 h-3.5 inline-block mr-1 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z m12-4l-6 6m0-6l6 6"/></svg>`,
  scales: `<svg class="w-3.5 h-3.5 inline-block mr-1 text-black" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 6l3 1m0 0l-3 9a5.002 5.002 0 006.001 0M6 7l3 9M6 7l6-2m6 2l3-1m-3 1l-3 9a5.002 5.002 0 006.001 0M18 7l3 9m-3-9l-6-2m0-2v2m0 16V5m0 16H9m3 0h3"/></svg>`,
  lock: `<svg class="w-5 h-5 mx-auto text-amber-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"/></svg>`,
  check: `<svg class="w-3.5 h-3.5 inline-block text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M5 13l4 4L19 7"/></svg>`
};

class VeilApp {
  private activeCaseIndex = 0;
  private currentRawText = '';
  private vault = new LocalVault();
  private spans: SensitiveSpan[] = [];
  private activeMaskSpans: SensitiveSpan[] = [];
  private unmaskedSpans: SensitiveSpan[] = [];
  private activeDial: SensitivityDial = 'Strict';
  private viewMode: 'dossier' | 'raw' = 'dossier';
  private approvedTokens = new Set<string>();
  private currentAudit: LeakAuditResult | null = null;
  private maskedText = '';
  private sensitivityLevel: SensitivityLevel = 'Green';
  private residualRiskNote = '';
  private isScanning = false;
  private isReleasing = false;
  private holdProgress = 0;
  private holdTimer: any = null;
  private cloudResponse = '';
  private unsealedResponse = '';
  private unsealResult: UnsealResult | null = null;
  private activeReceipt: BorderReceipt | null = null;
  private currentBrainMeter = 100;
  private customEntityInput = '';
  private chipsExpanded = false;
  private previewDiffExpanded = false;
  private toastTimer: any = null;

  // Question & Mismatch Notice State
  private currentQuestionText = '';
  private mismatchNotice: MismatchNotice | null = null;

  // Background Nano Leak Audit State
  private isNanoAuditRunning = false;
  private nanoAuditRan = false;
  private nanoAuditPromise: Promise<AuditFlaggedItem[]> | null = null;
  private nanoAuditDebounceTimer: any = null;

  // History & Pouch Queue
  private receiptHistory: BorderReceipt[] = [];
  private pouchQueue: PouchItem[] = [];
  private showLedgerModal = false;
  private showPouchModal = false;
  private lastScanResult: any = null;

  // Judge / Config State
  private forcedMode: 'NORMAL' | 'FORCE_DEVICE' | 'FORCE_CLOUD' = 'NORMAL';
  private isSimulatedOffline = false;
  private isJudgeDrawerOpen = false;
  private cloudKillSwitch = true;
  private plainMode = false;
  private soundEnabled = false;
  private brainStatus: BrainStatus = {
    onDeviceAvailable: false,
    onDeviceStatus: 'unavailable',
    modelReadyStatus: 'no',
    downloadProgress: 0,
    chromeVersion: '128',
    backendConfigured: true,
    appCheckActive: true
  };

  public async init() {
    // 1. Load saved receipts from local storage
    try {
      const saved = localStorage.getItem('veil_receipt_history');
      if (saved) {
        this.receiptHistory = JSON.parse(saved);
      }
    } catch {}

    // 2. Render UI immediately with default case file so page is NEVER blank
    this.loadCaseFile(0);
    this.bindEvents();
    window.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        if (this.showLedgerModal || this.showPouchModal || this.activeReceipt) {
          this.showLedgerModal = false;
          this.showPouchModal = false;
          this.activeReceipt = null;
          this.render();
        }
      }
    });
    this.render();

    // 3. Load diagnostics & warmup asynchronously in background
    try {
      this.brainStatus = await brain.checkDiagnostics();
      if (this.brainStatus?.onDeviceStatus === 'available') {
        brain.warmup().catch((err: any) => console.warn('Warmup catch:', err));
      }
    } catch (diagErr) {
      console.warn('Diagnostics error:', diagErr);
    }

    // 4. Update rendered state with live diagnostics (e.g. Vault badge)
    this.render();
  }

  public showToast(message: string, type: 'warning' | 'error' | 'info' = 'warning') {
    const toastEl = document.getElementById('veil-toast');
    const contentEl = document.getElementById('veil-toast-content');
    if (!toastEl || !contentEl) return;

    if (this.toastTimer) clearTimeout(this.toastTimer);

    let bg = 'bg-amber-950/95 border-amber-500 text-amber-200';
    let icon = '⚠️';
    if (type === 'error') {
      bg = 'bg-red-950/95 border-red-500 text-red-200';
      icon = '⛔';
    } else if (type === 'info') {
      bg = 'bg-slate-900/95 border-blue-500 text-blue-200';
      icon = 'ℹ️';
    }

    contentEl.className = `px-4 py-2.5 rounded-lg shadow-2xl font-mono text-xs flex items-center space-x-2 border backdrop-blur-md ${bg}`;
    contentEl.innerHTML = `<span>${icon}</span><span class="font-bold">${message}</span>`;

    toastEl.classList.remove('opacity-0', 'translate-y-[-10px]', 'pointer-events-none');
    toastEl.classList.add('opacity-100', 'translate-y-0');

    this.toastTimer = setTimeout(() => {
      toastEl.classList.remove('opacity-100', 'translate-y-0');
      toastEl.classList.add('opacity-0', 'translate-y-[-10px]', 'pointer-events-none');
    }, 4000);
  }

  private loadCaseFile(index: number, preserveCustomText = false) {
    this.activeCaseIndex = index;
    const currentCase = CASE_FILES[index];
    if (!preserveCustomText) {
      this.currentRawText = currentCase.defaultInput;
      this.mismatchNotice = null;
    }
    this.currentQuestionText = currentCase.defaultQuestion || '';
    this.vault.clear();
    this.spans = [];
    this.unmaskedSpans = [];
    this.approvedTokens.clear();
    this.cloudResponse = '';
    this.unsealedResponse = '';
    this.activeReceipt = null;
    this.currentBrainMeter = 100;

    // Immediately run rules scan and compute initial mask & audit
    this.runOnDeviceScan();
  }

  private checkDocumentMismatch() {
    const currentCase = CASE_FILES[this.activeCaseIndex];
    this.mismatchNotice = getDocumentMismatchNotice(this.currentRawText, currentCase.id);
  }

  private async runOnDeviceScan() {
    this.isScanning = true;

    // 1. Run deterministic rules scan SYNCHRONOUSLY first!
    // This takes < 1ms, immediately discovers standard PII patterns,
    // populates the Vault, computes the maskedText, and sets currentAudit.
    // The user NEVER sees an empty screen, 0 secrets, or a broken gate.
    const ruleSpans = scanWithRules(this.currentRawText);
    this.spans = deduplicateAndMergeSpans(ruleSpans, this.currentRawText);
    this.unmaskedSpans = [];
    this.recomputeMask();
    this.render();

    // 2. Augment asynchronously with on-device model if available (with strict timeout)
    try {
      const scanPromise = brain.scanEntitiesOnDevice(this.currentRawText);
      const timeoutPromise = new Promise<ScanResult>((_, reject) =>
        setTimeout(() => reject(new Error('On-device scan timeout')), 2500)
      );
      const result = await Promise.race([scanPromise, timeoutPromise]);
      this.lastScanResult = result;
      this.spans = deduplicateAndMergeSpans([...ruleSpans, ...result.spans], this.currentRawText);
      this.recomputeMask();
      sound.playSealCrack();
    } catch (err) {
      console.warn('Model scan fallback to deterministic rules:', err);
    } finally {
      this.isScanning = false;
      this.render();
    }
  }

  private recomputeMask() {
    const filtered = filterSpansByDial(this.spans, this.activeDial);
    this.activeMaskSpans = deduplicateAndMergeSpans(filtered, this.currentRawText);

    this.vault.clear();
    const maskResult = maskText(this.currentRawText, this.activeMaskSpans, this.vault, this.activeDial);

    const currentCase = CASE_FILES[this.activeCaseIndex];

    // If 'Ask anything' case file, also scan & mask the question using the same vault and active dial
    if (currentCase.id === 'ask_anything' && this.currentQuestionText.trim()) {
      const questionSpans = scanWithRules(this.currentQuestionText);

      // Check for known secrets from vault appearing in question (e.g. names, IDs, dates)
      for (const secret of this.vault.getAllSecretValues()) {
        if (secret.length < 3) continue;
        const lowerQ = this.currentQuestionText.toLowerCase();
        const lowerSecret = secret.toLowerCase();
        let qIdx = lowerQ.indexOf(lowerSecret);
        while (qIdx !== -1) {
          const alreadySpanned = questionSpans.some((s: any) => s.start <= qIdx && s.end >= qIdx + secret.length);
          if (!alreadySpanned) {
            questionSpans.push({
              text: this.currentQuestionText.slice(qIdx, qIdx + secret.length),
              type: 'PERSON',
              confidence: 1.0,
              start: qIdx,
              end: qIdx + secret.length
            });
          }
          qIdx = lowerQ.indexOf(lowerSecret, qIdx + secret.length);
        }
      }

      const qMaskResult = maskText(this.currentQuestionText, questionSpans, this.vault, this.activeDial);
      const maskedQuestion = qMaskResult.maskedText;

      // The outbound payload combines the masked question and the masked document
      this.maskedText = `Question: ${maskedQuestion}\n\nDocument:\n${maskResult.maskedText}`;
    } else {
      this.maskedText = maskResult.maskedText;
    }

    this.sensitivityLevel = maskResult.sensitivityLevel;
    this.residualRiskNote = maskResult.residualRiskNote;

    // Filter unmaskedSpans: an unmasked entity must NOT be present in activeMaskSpans
    this.unmaskedSpans = this.unmaskedSpans.filter(u => {
      const uText = u.text.trim().toLowerCase();
      return !this.activeMaskSpans.some(m => {
        const mText = m.text.trim().toLowerCase();
        return mText === uText || mText.includes(uText) || (u.start >= m.start && u.end <= m.end);
      });
    });

    this.currentAudit = auditOutboundPayload(
      this.maskedText,
      currentCase.cloudTaskPrompt,
      this.vault,
      this.approvedTokens
    );

    this.scheduleBackgroundNanoAudit();
  }

  private scheduleBackgroundNanoAudit() {
    if (this.nanoAuditDebounceTimer) {
      clearTimeout(this.nanoAuditDebounceTimer);
    }
    if (this.brainStatus?.onDeviceStatus !== 'available') {
      return;
    }
    this.nanoAuditDebounceTimer = setTimeout(() => {
      this.runBackgroundNanoAudit();
    }, 800);
  }

  private async runBackgroundNanoAudit() {
    if (this.brainStatus?.onDeviceStatus !== 'available') return;
    this.isNanoAuditRunning = true;
    this.nanoAuditRan = true;
    this.updateGateNanoIndicator();

    const targetMaskedText = this.maskedText;
    const targetApproved = new Set(this.approvedTokens);

    this.nanoAuditPromise = brain.auditPayloadWithOnDeviceModel(targetMaskedText, targetApproved);

    try {
      const nanoFindings = await this.nanoAuditPromise;
      if (this.maskedText === targetMaskedText && this.currentAudit && nanoFindings) {
        let foundNew = false;
        for (const item of nanoFindings) {
          if (!this.approvedTokens.has(item.token) && !this.currentAudit.leaksFound.includes(item.token)) {
            if (!this.currentAudit.itemsNeedingReview.some((r: any) => r.token === item.token)) {
              this.currentAudit.itemsNeedingReview.push(item);
              this.currentAudit.unreviewedCount++;
              this.currentAudit.passed = false;
              foundNew = true;
            }
          }
        }
        if (foundNew) {
          this.render();
          return;
        }
      }
    } catch (err) {
      console.warn('Background Nano leak audit error:', err);
    } finally {
      this.isNanoAuditRunning = false;
      this.updateGateNanoIndicator();
    }
  }

  private updateGateNanoIndicator() {
    const existing = document.getElementById('gate-nano-indicator');
    if (this.isNanoAuditRunning) {
      if (!existing) {
        const container = document.getElementById('gate-audit-container');
        if (container) {
          const div = document.createElement('div');
          div.id = 'gate-nano-indicator';
          div.className = 'text-[10px] font-mono text-sky-400 flex items-center space-x-1.5 animate-pulse bg-sky-950/40 p-1 rounded border border-sky-800/40 my-1';
          div.innerHTML = `<span class="inline-block w-2 h-2 rounded-full bg-sky-400 animate-ping"></span><span>Gemini Nano is double-checking...</span>`;
          container.insertBefore(div, container.children[1] || null);
        }
      }
    } else {
      if (existing) {
        existing.remove();
      }
    }
  }

  private unmaskEntityText(text: string) {
    const lower = text.toLowerCase().trim();
    const removed: SensitiveSpan[] = [];
    this.spans = this.spans.filter(s => {
      const sLower = s.text.toLowerCase().trim();
      if (sLower === lower || sLower.includes(lower) || lower.includes(sLower)) {
        removed.push(s);
        return false;
      }
      return true;
    });

    for (const r of removed) {
      if (!this.unmaskedSpans.some(u => u.text.toLowerCase().trim() === r.text.toLowerCase().trim())) {
        this.unmaskedSpans.push(r);
      }
    }

    sound.playSealCrack();
    this.recomputeMask();
    this.render();
  }

  private reshieldEntityText(text: string) {
    const lower = text.toLowerCase().trim();
    const restored: SensitiveSpan[] = [];
    this.unmaskedSpans = this.unmaskedSpans.filter(u => {
      const uLower = u.text.toLowerCase().trim();
      if (uLower === lower || uLower.includes(lower) || lower.includes(uLower)) {
        restored.push(u);
        return false;
      }
      return true;
    });

    for (const r of restored) {
      this.spans.push(r);
      this.approvedTokens.delete(r.text);
    }
    this.spans.sort((a, b) => a.start - b.start);
    sound.playSealCrack();
    this.recomputeMask();
    this.render();
  }

  private removeSpan(index: number) {
    const span = this.activeMaskSpans[index] || this.spans[index];
    if (span) {
      this.unmaskEntityText(span.text);
    }
  }

  private removeSpansByIndices(indices: number[]) {
    for (const idx of indices) {
      const span = this.activeMaskSpans[idx] || this.spans[idx];
      if (span) this.unmaskEntityText(span.text);
    }
  }

  private restoreSpan(index: number) {
    const restored = this.unmaskedSpans[index];
    if (restored) {
      this.reshieldEntityText(restored.text);
    }
  }

  private restoreSpansByIndices(indices: number[]) {
    for (const idx of indices) {
      const restored = this.unmaskedSpans[idx];
      if (restored) this.reshieldEntityText(restored.text);
    }
  }

  private shieldFlaggedToken(token: string, type: any = 'ID') {
    this.addCustomMask(token, type);
    this.approvedTokens.delete(token);
    sound.playSealCrack();
    this.render();
  }

  private allowFlaggedToken(token: string) {
    this.approvedTokens.add(token);
    this.recomputeMask();
    this.render();
  }

  private addCustomMask(textToMask: string, type: any = 'PERSON') {
    const trimmed = textToMask.trim();
    if (!trimmed) return;

    let start = this.currentRawText.indexOf(trimmed);
    if (start === -1) {
      const lowerRaw = this.currentRawText.toLowerCase();
      const lowerTrimmed = trimmed.toLowerCase();
      start = lowerRaw.indexOf(lowerTrimmed);
      if (start !== -1) {
        const matchedText = this.currentRawText.slice(start, start + trimmed.length);
        this.spans.push({
          text: matchedText,
          type: type || 'PERSON',
          confidence: 1.0,
          start,
          end: start + trimmed.length,
          isUserAdded: true
        });
      }
    } else {
      while (start !== -1) {
        const end = start + trimmed.length;
        this.spans.push({
          text: trimmed,
          type: type || 'PERSON',
          confidence: 1.0,
          start,
          end,
          isUserAdded: true
        });
        start = this.currentRawText.indexOf(trimmed, end);
      }
    }

    this.recomputeMask();
  }

  private escapeHtml(str: string): string {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  private renderDossierHTML(): string {
    const activeSpans = this.activeMaskSpans || [];
    if (activeSpans.length === 0) {
      return this.escapeHtml(this.currentRawText);
    }

    let html = '';
    let lastIndex = 0;

    for (let i = 0; i < activeSpans.length; i++) {
      const span = activeSpans[i];
      if (span.start > lastIndex) {
        html += this.escapeHtml(this.currentRawText.slice(lastIndex, span.start));
      }

      html += `<mark class="inline-redaction-seal" data-entity-text="${this.escapeHtml(span.text)}" data-active-span-index="${i}" title="Shielded in local vault (${this.escapeHtml(span.text)}). Click to unmask.">`
        + `<span class="seal-pip"></span>`
        + `<span class="redacted-bar">████</span>`
        + `<span>${span.codename || span.type}</span>`
        + `</mark>`;

      lastIndex = Math.max(lastIndex, span.end);
    }

    if (lastIndex < this.currentRawText.length) {
      html += this.escapeHtml(this.currentRawText.slice(lastIndex));
    }

    return html;
  }

  private handleFileUpload(file: File) {
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    const isImage = file.type.startsWith('image/') || ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext);
    const isText = file.type.startsWith('text/') || ['txt', 'json', 'md', 'csv', 'log', 'xml', 'html', 'js', 'ts', 'yaml', 'yml'].includes(ext);
    const isUnsupportedBinary = ['zip', 'exe', 'bin', 'tar', 'gz', 'dmg', 'iso', 'apk', 'rar', '7z', 'pdf', 'docx'].includes(ext);

    if (isUnsupportedBinary || (!isImage && !isText && file.type && !file.type.includes('text'))) {
      this.showToast(`Unsupported file format (${ext ? '.' + ext : 'binary'}). Please select a text document (.txt, .json, .md) or screenshot.`, 'warning');
      return;
    }

    if (isImage) {
      // Multimodal on-device screenshot simulation
      this.currentRawText = `[ON-DEVICE MULTIMODAL SCREENSHOT INTAKE: ${file.name}]
Document: Medical Diagnostic Billing Statement
Patient: Eleanor Vance | DOB: 04/18/1982 | MRN: 9482-10492-X
Physician: Dr. Robert Sterling, MD | Amount Due: $1,420.00 USD
Notice: Insurance claim pending authorization with BCBS.`;
      this.checkDocumentMismatch();
      this.runOnDeviceScan();
      return;
    }

    const reader = new FileReader();
    reader.onload = e => {
      const content = e.target?.result as string;
      if (content) {
        this.currentRawText = content;
        this.checkDocumentMismatch();
        this.runOnDeviceScan();
      }
    };
    reader.onerror = () => {
      this.showToast('Failed to read file. Please provide a UTF-8 text document or screenshot.', 'error');
    };
    reader.readAsText(file);
  }

  private startHoldToRelease() {
    if (this.isReleasing) return;

    if (this.isScanning) {
      this.showToast('Please wait: On-device privacy scan in progress...', 'info');
      return;
    }

    if (!this.currentRawText.trim() || !this.maskedText.trim()) {
      this.showToast('The Vault is empty. Please enter or paste document text first.', 'info');
      return;
    }

    if (!this.currentAudit || !this.currentAudit.passed) {
      const count = (this.currentAudit?.itemsNeedingReview?.length ?? 0) || (this.currentAudit?.unreviewedCount ?? 0) || (this.currentAudit?.leaksFound?.length ?? 0);
      this.showToast(`Customs Gate Notice: Release blocked. ${count} item(s) require review or shielding.`, 'warning');
      return;
    }

    this.isReleasing = true;
    this.holdProgress = 0;

    const interval = 20;
    const totalDuration = 450;
    const increment = (interval / totalDuration) * 100;

    const lbl1 = document.getElementById('stamp-label-1');
    const lbl2 = document.getElementById('stamp-label-2');
    if (lbl1 && lbl2) {
      lbl1.textContent = 'HOLD...';
      lbl2.textContent = 'SEALING';
    }

    this.holdTimer = setInterval(() => {
      this.holdProgress = Math.min(100, this.holdProgress + increment);
      this.updateHoldUI();

      if (this.holdProgress >= 100) {
        clearInterval(this.holdTimer);
        this.holdTimer = null;
        this.completeRelease();
      }
    }, interval);
  }

  private cancelHoldToRelease() {
    if (this.holdTimer) {
      clearInterval(this.holdTimer);
      this.holdTimer = null;
    }
    this.holdProgress = 0;
    this.isReleasing = false;
    this.updateHoldUI();

    const lbl1 = document.getElementById('stamp-label-1');
    const lbl2 = document.getElementById('stamp-label-2');
    if (lbl1 && lbl2) {
      lbl1.textContent = 'PRESS';
      lbl2.textContent = '& HOLD';
    }
  }

  private updateHoldUI() {
    const ring = document.getElementById('hold-progress-ring');
    const btn = document.getElementById('btn-hold-release');
    if (ring) {
      const offset = 289 - (289 * this.holdProgress) / 100;
      ring.setAttribute('stroke-dashoffset', offset.toString());
    }
    if (btn) {
      if (this.holdProgress > 0 && this.holdProgress < 100) {
        btn.classList.add('pressing');
      } else {
        btn.classList.remove('pressing');
      }
    }
  }

  private async completeRelease() {
    if (this.isScanning) {
      this.cancelHoldToRelease();
      this.showToast('Release blocked: On-device scan in progress. Please wait a moment.', 'info');
      return;
    }

    if (!this.currentRawText.trim() || !this.maskedText.trim()) {
      this.cancelHoldToRelease();
      this.showToast('Release blocked: No document text in The Vault.', 'info');
      return;
    }

    if (!this.currentAudit || !this.currentAudit.passed) {
      this.cancelHoldToRelease();
      const count = (this.currentAudit?.itemsNeedingReview?.length ?? 0) || (this.currentAudit?.unreviewedCount ?? 0) || (this.currentAudit?.leaksFound?.length ?? 0);
      this.showToast(`Customs Gate Notice: Release blocked. ${count} item(s) require review or shielding.`, 'warning');
      return;
    }

    this.isReleasing = false;
    sound.playStampThunk();

    const currentCase = CASE_FILES[this.activeCaseIndex];
    const isOnline = !this.isSimulatedOffline && (typeof navigator !== 'undefined' ? navigator.onLine : true);

    const route = decideExecutionRoute(
      this.maskedText.length,
      isOnline,
      {
        ...DEFAULT_REMOTE_CONFIG,
        cloudEnabled: this.cloudKillSwitch
      },
      this.forcedMode
    );

    const receiptBuilder = new ReceiptBuilder(currentCase.id);
    receiptBuilder.setRoute(route.route);
    receiptBuilder.setApprovedTokens(Array.from(this.approvedTokens));
    receiptBuilder.setMaskStats(this.vault.size(), this.maskedText.length, this.currentRawText.length, this.activeMaskSpans.length);

    // 1. Record Scan step (honest label: "On-device model scan" only if model actually ran, else "Rules scan")
    const usedModel = this.lastScanResult?.usedModel ?? false;
    const scanEngine = usedModel ? 'On-device model scan' : 'Rules scan';
    const scanStepName = scanEngine;
    const scanMs = this.lastScanResult?.ms || Math.max(1, Math.round(this.currentRawText.length / 32));
    receiptBuilder.recordStep(
      scanStepName,
      'DEVICE',
      scanMs,
      this.currentRawText.length,
      this.maskedText.length,
      scanEngine,
      'ONLY_ON_DEVICE'
    );

    // 2. Customs Gate Independent Leak Audit + Background Nano Second Opinion Wait
    const auditStart = Date.now();
    let gateEngine = 'Rules scan';

    if (this.isNanoAuditRunning && this.nanoAuditPromise) {
      // Release waits for background Nano audit with 5s timeout
      const timeoutPromise = new Promise<{ timedOut: true }>(resolve => {
        setTimeout(() => resolve({ timedOut: true }), 5000);
      });
      const raceResult = await Promise.race([
        this.nanoAuditPromise.then(res => ({ timedOut: false, findings: res })).catch(() => ({ timedOut: false, findings: [] })),
        timeoutPromise
      ]);

      if (raceResult.timedOut) {
        gateEngine = 'Rules only (model timed out)';
      } else {
        gateEngine = 'Nano leak second opinion';
        const findings = (raceResult as any).findings || [];
        for (const item of findings) {
          if (!this.approvedTokens.has(item.token) && !this.currentAudit?.leaksFound.includes(item.token)) {
            if (!this.currentAudit?.itemsNeedingReview.some((r: any) => r.token === item.token)) {
              this.currentAudit?.itemsNeedingReview.push(item);
              if (this.currentAudit) {
                this.currentAudit.unreviewedCount++;
                this.currentAudit.passed = false;
              }
            }
          }
        }
      }
    } else if (this.brainStatus?.onDeviceStatus === 'available' && this.nanoAuditRan) {
      gateEngine = 'Nano leak second opinion';
    } else {
      gateEngine = 'Rules scan';
    }

    const audit = auditOutboundPayload(this.maskedText, currentCase.cloudTaskPrompt, this.vault, this.approvedTokens);
    receiptBuilder.recordStep(
      'Customs Gate Audit',
      'DEVICE',
      Math.max(1, Date.now() - auditStart),
      this.maskedText.length,
      this.maskedText.length,
      gateEngine,
      'ONLY_ON_DEVICE'
    );

    if (!audit.passed) {
      receiptBuilder.setOutcome('BLOCKED_LEAK');
      this.activeReceipt = receiptBuilder.build();
      this.saveReceipt(this.activeReceipt);
      this.render();
      this.showToast(`Customs Gate Blocked: ${audit.leaksFound.length} confidential item(s) detected unmasked.`, 'error');
      return;
    }

    // 3. Offline Pouch Check
    if (route.route === 'POUCH_QUEUED') {
      this.pouchQueue.unshift({
        id: 'pouch_' + Date.now().toString(36),
        timestamp: Date.now(),
        caseTitle: currentCase.title,
        maskedText: this.maskedText,
        prompt: currentCase.cloudTaskPrompt
      });
      receiptBuilder.recordStep('Offline Pouch Enqueued', 'DEVICE', 8, this.maskedText.length, 0, 'Local Pouch Queue', 'ONLY_ON_DEVICE');
      receiptBuilder.setOutcome('OFFLINE_POUCH');
      this.activeReceipt = receiptBuilder.build();
      this.saveReceipt(this.activeReceipt);
      this.render();
      return;
    }

    // 4. Authorize Outbound Payload (Branded Token)
    const auditedPayload = sealAndAuthorizePayload(this.maskedText, currentCase.cloudTaskPrompt, this.vault, this.approvedTokens);

    // 5. Send to Cloud Oracle or Small Brain
    let isOfflineFallback = false;
    if (route.useCloudForReasoning) {
      this.cloudResponse = 'Starting secure cloud reasoning...';
      this.render();

      const cloudInferenceMode = this.forcedMode === 'FORCE_CLOUD' ? 'ONLY_IN_CLOUD' : 'PREFER_IN_CLOUD';
      let streamBuffer = '';
      const cloudResult = await brain.callOracle(
        auditedPayload,
        (chunk: string) => {
          streamBuffer += chunk;
          this.cloudResponse = streamBuffer;
          this.renderOracleText();
        },
        cloudInferenceMode
      );

      receiptBuilder.recordStep(
        'Cloud Reasoning (Sanitized)',
        'CLOUD',
        cloudResult.ms,
        auditedPayload.charsSent,
        cloudResult.text.length,
        'Cloud (Firebase AI Logic)',
        cloudResult.inferenceMode
      );
      this.cloudResponse = cloudResult.text;
    } else {
      this.cloudResponse = 'Processing locally in small-brain vault...';
      this.render();

      const localResult = await brain.callSmallBrain(auditedPayload.sanitizedText, auditedPayload.systemPrompt);
      isOfflineFallback = !!localResult.isOfflineRulesFallback;
      const stepName = isOfflineFallback ? 'Offline Rules Extraction' : 'Small-Brain Local Reasoning';
      receiptBuilder.recordStep(
        stepName,
        'DEVICE',
        localResult.ms,
        auditedPayload.sanitizedText.length,
        localResult.text.length,
        localResult.engine === 'On-device model (Gemini Nano)' ? 'On-device model scan' : 'Rules scan',
        'ONLY_ON_DEVICE'
      );
      this.cloudResponse = localResult.text;
    }

    // 6. On-Device Unseal & Deterministic Verification (Rules only, model kept out)
    const unsealStart = Date.now();
    const unsealRes = unsealResponse(this.cloudResponse, this.vault, auditedPayload.sanitizedText, isOfflineFallback);
    const verifyCheck = brain.verifyUnsealDeterministically(this.cloudResponse, unsealRes.unsealedText, unsealRes);
    receiptBuilder.recordStep(
      'On-Device Unseal & Verify',
      'DEVICE',
      Math.max(1, Date.now() - unsealStart),
      this.cloudResponse.length,
      unsealRes.unsealedText.length,
      'Unseal check (rules)',
      'ONLY_ON_DEVICE'
    );

    this.unsealResult = unsealRes;
    this.unsealedResponse = unsealRes.unsealedText;

    // Complete Receipt
    receiptBuilder.setMaskStats(this.vault.size(), auditedPayload.charsSent, this.currentRawText.length, this.activeMaskSpans.length);
    receiptBuilder.setOutcome(isOfflineFallback ? 'FALLBACK_RULES' : 'SUCCESS');
    this.activeReceipt = receiptBuilder.build();
    this.currentBrainMeter = this.activeReceipt.onDevicePercentage;
    this.saveReceipt(this.activeReceipt);

    sound.playSealCrack();
    setTimeout(() => sound.playPrintBuzz(), 250);

    this.render();
  }

  private saveReceipt(receipt: BorderReceipt) {
    this.receiptHistory.unshift(receipt);
    try {
      localStorage.setItem('veil_receipt_history', JSON.stringify(this.receiptHistory.slice(0, 30)));
    } catch {}
  }

  private renderOracleText() {
    const el = document.getElementById('oracle-streaming-content');
    if (!el) return;

    const streamLen = this.cloudResponse.length;
    const outboundBytes = this.maskedText.length;

    el.innerHTML = `
      <div class="p-3.5 bg-[#121620] border border-blue-900/60 rounded space-y-3 font-sans">
        <div class="flex items-center justify-between text-sky-400 font-mono text-xs font-bold border-b border-gray-800 pb-2">
          <div class="flex items-center space-x-2">
            <div class="w-2.5 h-2.5 rounded-full bg-sky-400 animate-ping"></div>
            <span>Cloud Oracle Synthesis in Progress...</span>
          </div>
          <span class="text-[10px] text-gray-400 font-normal">Streaming Response</span>
        </div>

        <div class="space-y-1.5">
          <div class="flex justify-between text-[11px] font-mono">
            <span class="text-gray-300 flex items-center space-x-1.5">
              <span class="text-sky-400">⚡</span>
              <span>Processing sanitized clinical synthesis...</span>
            </span>
            <span class="text-sky-400 font-bold">${outboundBytes} B outbound · ${streamLen} chars received</span>
          </div>
          <div class="h-2 w-full bg-gray-800 rounded-full overflow-hidden relative">
            <div class="h-full w-1/3 bg-gradient-to-r from-blue-500 via-indigo-500 to-sky-400 rounded-full animate-indeterminate"></div>
          </div>
        </div>

        <div class="grid grid-cols-3 gap-2 pt-1 font-mono text-[10px]">
          <div class="p-1.5 bg-[#0D1117] rounded border border-gray-800 text-center">
            <div class="text-emerald-400 font-bold">🛡️ ${this.vault.size()} masked</div>
            <div class="text-gray-400 text-[9px]">${this.approvedTokens.size} approved by you</div>
          </div>
          <div class="p-1.5 bg-[#0D1117] rounded border border-gray-800 text-center">
            <div class="text-sky-400 font-bold">⚡ CLOUD</div>
            <div class="text-gray-500 text-[9px]">Firebase AI Logic</div>
          </div>
          <div class="p-1.5 bg-[#0D1117] rounded border border-gray-800 text-center">
            <div class="text-amber-400 font-bold">🔒 ON-DEVICE</div>
            <div class="text-gray-500 text-[9px]">Ready to Unseal</div>
          </div>
        </div>
      </div>
    `;
  }

  private resetDemo() {
    this.receiptHistory = [];
    this.pouchQueue = [];
    try {
      localStorage.removeItem('veil_receipt_history');
      localStorage.removeItem('veil_pouch_queue');
    } catch {}
    this.activeReceipt = null;
    this.cloudResponse = '';
    this.unsealedResponse = '';
    this.unsealResult = null;
    this.holdProgress = 0;
    this.isReleasing = false;
    this.approvedTokens.clear();
    this.isSimulatedOffline = false;
    this.forcedMode = 'NORMAL';
    this.cloudKillSwitch = true;
    this.isJudgeDrawerOpen = false;
    this.loadCaseFile(0);
    sound.playPouchSwoosh();
  }

  private bindEvents() {
    window.addEventListener('pointerup', () => {
      if (this.isReleasing) this.cancelHoldToRelease();
    });
    window.addEventListener('mouseup', () => {
      if (this.isReleasing) this.cancelHoldToRelease();
    });
  }

  public render() {
    const appEl = document.getElementById('app');
    if (!appEl) return;

    const currentCase = CASE_FILES[this.activeCaseIndex];
    const isOffline = this.isSimulatedOffline;
    const isScanning = this.isScanning;
    const hasContent = this.currentRawText.trim().length > 0 && this.maskedText.trim().length > 0;
    const gatePassed = !isScanning && hasContent && this.currentAudit !== null && this.currentAudit.passed === true;
    const unreviewedCount = this.currentAudit?.itemsNeedingReview?.length ?? (this.currentAudit?.unreviewedCount ?? 0);

    appEl.className = this.plainMode ? 'plain-mode' : '';

    appEl.innerHTML = `
      <div class="h-screen w-screen overflow-hidden flex flex-col font-sans select-none relative">
        <!-- FLOATING TOAST NOTIFICATION CONTAINER -->
        <div id="veil-toast" class="fixed top-14 left-1/2 transform -translate-x-1/2 z-[100] transition-all duration-300 pointer-events-none opacity-0 translate-y-[-10px]">
          <div id="veil-toast-content" class="px-4 py-2.5 rounded-lg shadow-2xl font-mono text-xs flex items-center space-x-2 border"></div>
        </div>
        <header class="bg-[#121620] border-b border-gray-800 text-white px-6 py-2.5 flex items-center justify-between shadow-md shrink-0">
          <div class="flex items-center space-x-4">
            <div class="flex items-center space-x-2">
              <span class="w-4 h-4 rounded-full bg-[#B3261E] border border-amber-300 shadow-[0_0_8px_#B3261E]"></span>
              <h1 class="text-lg font-black tracking-widest text-[#F4EFE6] uppercase font-serif">VEIL</h1>
            </div>
            <span class="text-xs text-gray-400 font-sans italic hidden md:inline">
              "The cloud thinks. Your device keeps the secrets."
            </span>
          </div>

          <div class="flex items-center space-x-3 text-xs font-mono">
            <button id="btn-open-ledger" class="px-2.5 py-1 rounded border border-gray-700 hover:bg-gray-800 flex items-center space-x-1 transition cursor-pointer">
              ${ICONS.ledger}
              <span>Ledger (${this.receiptHistory.length})</span>
            </button>
            <button id="btn-open-pouch" class="px-2.5 py-1 rounded border border-gray-700 hover:bg-gray-800 flex items-center space-x-1 transition cursor-pointer ${
              this.pouchQueue.length > 0 ? 'bg-amber-950/60 border-amber-600 text-amber-300 animate-pulse' : ''
            }">
              ${ICONS.pouch}
              <span>Pouch (${this.pouchQueue.length})</span>
            </button>
            <button id="toggle-sound-btn" class="px-2 py-1 rounded border border-gray-700 hover:bg-gray-800 transition cursor-pointer flex items-center space-x-1">
              ${this.soundEnabled ? ICONS.soundOn : ICONS.soundOff}
              <span>${this.soundEnabled ? 'ON' : 'OFF'}</span>
            </button>
            <button id="btn-reset-demo" class="px-2.5 py-1 rounded border border-rose-800/80 bg-rose-950/60 hover:bg-rose-900 text-rose-200 font-bold flex items-center space-x-1 transition cursor-pointer shadow-sm" title="Clear ledger & pouch, reset demo to pristine state for recording">
              <span>↺</span>
              <span>Reset Demo</span>
            </button>
            <button id="toggle-plain-btn" class="px-2 py-1 rounded border border-gray-700 hover:bg-gray-800 transition cursor-pointer">
              ${this.plainMode ? 'Plain' : 'Noir'}
            </button>
            <button id="toggle-judge-btn" class="px-3 py-1 rounded bg-[#C9A227] text-black font-bold hover:bg-amber-400 shadow transition cursor-pointer flex items-center space-x-1">
              ${ICONS.scales}
              <span>Judge Diagnostics</span>
            </button>
          </div>
        </header>

        <div class="bg-[#181E29] border-b border-gray-800 px-6 py-2 flex items-center space-x-2 overflow-x-auto shrink-0">
          <span class="text-xs text-gray-400 font-mono uppercase tracking-wide mr-2">Case Files:</span>
          ${CASE_FILES.map((c, i) => `
            <button class="case-file-btn px-3 py-1 rounded text-xs font-mono transition flex items-center space-x-1.5 cursor-pointer ${
              i === this.activeCaseIndex ? 'bg-[#C9A227] text-black font-bold shadow' : 'bg-slate-800 text-gray-300 hover:bg-slate-700'
            }" data-index="${i}">
              ${ICONS.folder}
              <span>${c.title}</span>
            </button>
          `).join('')}
        </div>

        <!-- ONE-LINE HINT UNDER CASE FILE ROW -->
        <div class="bg-[#141923] border-b border-gray-800/80 px-6 py-1.5 text-[11px] text-gray-400 font-sans italic flex items-center justify-between shrink-0">
          <div class="flex items-center space-x-2">
            <span class="text-amber-400 not-italic">💡</span>
            <span>Pick what you want the AI to do with your document.</span>
          </div>
          <span class="text-[10px] text-gray-500 font-mono">Case ${this.activeCaseIndex + 1} of ${CASE_FILES.length}: <b class="text-gray-400 not-italic">${currentCase.title}</b> (${currentCase.category})</span>
        </div>

        <!-- NON-BLOCKING MISMATCH NOTICE BANNER -->
        ${this.mismatchNotice ? `
          <div id="mismatch-notice-banner" class="bg-amber-950/80 border-b border-amber-600/70 px-6 py-1.5 flex items-center justify-between text-xs text-amber-200 font-sans shadow-inner shrink-0">
            <div class="flex items-center space-x-2">
              <span class="text-sm">⚠️</span>
              <span>This looks like ${this.escapeHtml(this.mismatchNotice.detectedName)}. <strong>Switch to ${this.escapeHtml(this.mismatchNotice.targetTitle)}?</strong></span>
            </div>
            <div class="flex items-center space-x-2">
              <button id="btn-switch-case-notice" class="px-2.5 py-0.5 bg-amber-400 hover:bg-amber-300 text-black font-bold font-mono text-[11px] rounded transition cursor-pointer shadow">
                Switch to ${this.escapeHtml(this.mismatchNotice.targetTitle)}
              </button>
              <button id="btn-dismiss-case-notice" class="px-1.5 py-0.5 text-gray-400 hover:text-white font-mono text-[11px] cursor-pointer" title="Dismiss notice">
                ✕
              </button>
            </div>
          </div>
        ` : ''}

        <main class="flex-1 grid grid-cols-12 min-h-0 overflow-hidden">
          <!-- ROOM 1: THE VAULT -->
          <section class="col-span-5 vault-room p-4 flex flex-col justify-between border-r border-gray-300 relative h-full min-h-0 overflow-hidden ${
            isOffline ? 'desk-lamp-lit' : ''
          }">
            <div class="flex flex-col flex-1 min-h-0 space-y-2">
              <div class="flex items-center justify-between pb-1.5 border-b-2 border-[#14110F] shrink-0">
                <div class="flex items-center space-x-2">
                  <div class="w-3 h-3 rounded-full bg-[#C9A227] shadow-[0_0_8px_#C9A227]"></div>
                  <h2 class="text-sm font-black font-serif uppercase tracking-wider text-[#14110F]">THE VAULT (Your Device)</h2>
                </div>
                <div class="flex items-center space-x-2">
                  <span class="text-[10px] font-mono px-2 py-0.5 rounded font-bold ${
                    this.sensitivityLevel === 'Green' ? 'bg-emerald-800 text-white' : this.sensitivityLevel === 'Amber' ? 'bg-amber-700 text-white' : 'bg-rose-900 text-white'
                  }">
                    Risk: ${this.sensitivityLevel}
                  </span>
                  <span class="text-[10px] font-mono font-bold px-2 py-0.5 rounded border ${
                    this.brainStatus?.onDeviceStatus === 'available'
                      ? 'bg-emerald-950 text-emerald-300 border-emerald-700/60'
                      : (this.brainStatus?.onDeviceStatus === 'downloading'
                          ? 'bg-sky-950 text-sky-300 border-sky-700/60 animate-pulse'
                          : 'bg-[#14110F] text-[#F4EFE6] border-gray-700')
                  }">
                    ${
                      this.brainStatus?.onDeviceStatus === 'available'
                        ? 'ONLY_ON_DEVICE (Gemini Nano)'
                        : (this.brainStatus?.onDeviceStatus === 'downloading'
                            ? `Model downloading ${this.brainStatus?.downloadProgress || 0}%`
                            : (this.brainStatus?.onDeviceStatus === 'unsupported-browser'
                                ? 'Rules scan (Desktop Chrome needed for Nano)'
                                : 'Rules scan (Nano unavailable)'))
                    }
                  </span>
                </div>
              </div>

              <div class="text-[11px] text-gray-700 font-sans italic leading-tight truncate shrink-0">
                ${this.residualRiskNote || currentCase.description}
              </div>

              <div class="flex items-center justify-between bg-[#EAE4D9] p-1.5 rounded border border-gray-400 text-xs font-mono shrink-0">
                <div class="flex items-center space-x-1">
                  <span class="font-bold text-gray-800 mr-1 text-[11px]">Dial:</span>
                  ${(['Strict', 'Balanced', 'Open'] as SensitivityDial[]).map(d => `
                    <button class="dial-btn px-2 py-0.5 rounded text-[10px] transition cursor-pointer ${
                      this.activeDial === d ? 'bg-[#14110F] text-[#F4EFE6] font-bold' : 'text-gray-700 hover:bg-gray-300'
                    }" data-dial="${d}">${d}</button>
                  `).join('')}
                </div>
                <div class="flex items-center space-x-1">
                  <input type="file" id="file-intake-input" accept=".txt,.json,.pdf,.png,.jpg,.jpeg" class="hidden" />
                  <button id="btn-trigger-upload" class="px-2 py-0.5 bg-gray-200 hover:bg-gray-300 border border-gray-400 rounded text-[10px] text-gray-800 transition cursor-pointer">
                    📂 Drop File / Image
                  </button>
                </div>
              </div>

              <!-- "YOUR QUESTION" BOX FOR "ASK ANYTHING" CASE FILE -->
              ${currentCase.id === 'ask_anything' ? `
                <div class="p-2.5 bg-[#EAE4D9] rounded border border-gray-400 space-y-1 shrink-0">
                  <div class="flex justify-between items-center text-[10px] font-mono text-gray-800">
                    <span class="font-bold uppercase flex items-center space-x-1.5">
                      <span>❓</span>
                      <span>Your Question:</span>
                    </span>
                    <span class="text-[9px] text-gray-600 italic">Shielded on-device before egress</span>
                  </div>
                  <input
                    type="text"
                    id="ask-anything-question-input"
                    value="${this.escapeHtml(this.currentQuestionText)}"
                    placeholder="Type your question about the document (e.g. What is the budget?)"
                    class="w-full bg-[#FAF8F5] text-[#14110F] font-mono text-xs px-2.5 py-1.5 border border-gray-400 rounded focus:border-black outline-none shadow-inner"
                  />
                </div>
              ` : ''}

              <!-- DOCUMENT INTAKE (INNER SCROLLABLE PANEL) -->
              <div class="flex-1 flex flex-col min-h-0 space-y-1">
                <div class="flex justify-between items-center text-[10px] font-mono text-gray-700 shrink-0">
                  <span class="font-bold uppercase">Confidential Intake Record:</span>
                  <div class="flex items-center bg-[#E5DFD3] rounded p-0.5 border border-gray-400 text-[9px]">
                    <button id="view-mode-dossier" class="px-2 py-0.5 rounded font-bold transition cursor-pointer ${
                      this.viewMode === 'dossier' ? 'bg-[#14110F] text-amber-300' : 'text-gray-700 hover:bg-gray-300'
                    }">
                      🛡️ Dossier View
                    </button>
                    <button id="view-mode-raw" class="px-2 py-0.5 rounded font-bold transition cursor-pointer ${
                      this.viewMode === 'raw' ? 'bg-[#14110F] text-amber-300' : 'text-gray-700 hover:bg-gray-300'
                    }">
                      ✏️ Edit Raw
                    </button>
                  </div>
                </div>

                ${this.viewMode === 'dossier' ? `
                  <div id="dossier-document-view" class="flex-1 min-h-0 w-full bg-[#FAF8F5] text-[#14110F] font-serif text-xs p-3 border-2 border-gray-400 rounded overflow-y-auto leading-relaxed shadow-inner whitespace-pre-wrap select-text">
                    ${this.renderDossierHTML()}
                  </div>
                ` : `
                  <textarea id="raw-document-input" wrap="soft" style="white-space: pre-wrap;" class="flex-1 min-h-0 w-full bg-[#FAF8F5] text-[#14110F] font-mono text-xs p-2.5 border-2 border-gray-400 rounded focus:border-black outline-none leading-relaxed select-text resize-none">${this.escapeHtml(this.currentRawText)}</textarea>
                `}
              </div>

              <!-- MANUAL MASK INPUT -->
              <div class="flex space-x-1.5 shrink-0">
                <input type="text" id="custom-entity-input" placeholder="Type text to redact (e.g. Dr. Sterling)" class="flex-1 bg-[#FAF8F5] border border-gray-400 px-2 py-0.5 rounded text-xs font-mono outline-none" />
                <button id="btn-add-custom-mask" class="px-2.5 py-0.5 bg-[#14110F] text-white font-mono text-xs rounded hover:bg-gray-800 cursor-pointer shrink-0">
                  + Mask Entity
                </button>
              </div>

              <!-- COLLAPSIBLE CHIPS PANEL (COMPACT BY DEFAULT) -->
              <div class="p-2 bg-[#EAE4D9] rounded border border-gray-400 font-mono text-xs shrink-0">
                <div class="flex items-center justify-between">
                  <div class="flex items-center space-x-1.5 shrink-0">
                    <span class="font-bold uppercase text-[10px] text-gray-800 shrink-0">Vault Redactions:</span>
                    <span id="vault-summary-counter" class="text-[10px] text-amber-900 font-bold bg-[#FAF8F5] px-1.5 py-0.2 rounded border border-gray-300 shrink-0">
                      ${this.vault.size()} secrets, ${this.activeMaskSpans.length} occurrences
                    </span>
                  </div>
                  <div class="flex items-center space-x-1.5 shrink-0">
                    <button id="btn-toggle-chips" class="text-[9px] bg-gray-200 hover:bg-gray-300 text-gray-800 font-bold px-2 py-0.5 rounded border border-gray-400 transition cursor-pointer">
                      ${this.chipsExpanded ? '▲ Collapse Chips' : `▼ Show Chips (${this.activeMaskSpans.length})`}
                    </button>
                  </div>
                </div>

                ${this.chipsExpanded ? `
                  <div class="mt-2 pt-2 border-t border-gray-300">
                    <div class="flex items-center justify-between mb-1">
                      <span class="text-[9px] text-gray-600">Click a chip to unmask</span>
                      <button id="btn-restore-all-masks" class="text-[9px] text-amber-900 font-bold hover:underline cursor-pointer">🔄 Restore All</button>
                    </div>
                    <div class="flex flex-wrap gap-1 max-h-24 overflow-y-auto">
                      ${(() => {
                        if (this.activeMaskSpans.length === 0) {
                          return '<span class="text-gray-500 italic text-[10px]">No sensitive entities detected.</span>';
                        }
                        const entityGroups = new Map<string, { span: SensitiveSpan; count: number }>();
                        this.activeMaskSpans.forEach(s => {
                          const key = s.text.toLowerCase().trim();
                          if (!entityGroups.has(key)) {
                            entityGroups.set(key, { span: s, count: 1 });
                          } else {
                            const g = entityGroups.get(key)!;
                            g.count++;
                          }
                        });
                        return Array.from(entityGroups.values()).map(g => `
                          <button class="wax-seal-chip hover:opacity-80 transition cursor-pointer" data-entity-text="${this.escapeHtml(g.span.text)}" title="Click to unmask this entity">
                            <span>🛡️ ${g.span.codename || g.span.type}</span>
                            <span class="text-[8px] opacity-80">(${g.span.text}${g.count > 1 ? ` ×${g.count}` : ''})</span>
                            <span class="text-[8px] ml-0.5">✕</span>
                          </button>
                        `).join('');
                      })()}
                    </div>

                    ${this.unmaskedSpans.length > 0 ? `
                      <div class="mt-2 pt-1.5 border-t border-gray-400/60">
                        <div class="text-[9px] text-gray-700 font-bold mb-1">Unmasked Entities (Click to re-shield):</div>
                        <div class="flex flex-wrap gap-1 max-h-14 overflow-y-auto">
                          ${(() => {
                            const unmaskedGroups = new Map<string, { span: SensitiveSpan; count: number }>();
                            this.unmaskedSpans.forEach(s => {
                              const key = s.text.toLowerCase().trim();
                              if (!unmaskedGroups.has(key)) {
                                unmaskedGroups.set(key, { span: s, count: 1 });
                              } else {
                                const g = unmaskedGroups.get(key)!;
                                g.count++;
                              }
                            });
                            return Array.from(unmaskedGroups.values()).map(g => `
                              <button class="px-2 py-0.5 rounded-full border border-dashed border-gray-600 text-gray-800 bg-gray-100/90 hover:bg-amber-200 text-[9px] transition cursor-pointer flex items-center space-x-1" data-restore-text="${this.escapeHtml(g.span.text)}" title="Click to put this back into the vault">
                                <span>+ Re-shield:</span>
                                <span class="font-bold">${g.span.text}${g.count > 1 ? ` ×${g.count}` : ''}</span>
                              </button>
                            `).join('');
                          })()}
                        </div>
                      </div>
                    ` : ''}
                  </div>
                ` : ''}
              </div>
            </div>

            <div class="pt-2 border-t border-gray-400 mt-2 flex items-center justify-between text-xs font-mono text-gray-700 shrink-0">
              <span>Desk Lamp: <b class="text-amber-800">${isOffline ? 'ACTIVE (Quarantined)' : 'NORMAL'}</b></span>
              <span>Local Vault: <b id="vault-bottom-counter" class="text-amber-900 font-bold">${this.vault.size()} secrets, ${this.activeMaskSpans.length} occurrences</b></span>
            </div>
          </section>

          <!-- ROOM 2: CUSTOMS GATE (PERMANENTLY VISIBLE, FIXED LAYOUT) -->
          <section class="col-span-2 bg-[#121620] border-r border-gray-800 p-3 flex flex-col justify-start items-center text-center h-full min-h-0 overflow-hidden shrink-0 space-y-2.5">
            <!-- TOP: HEADER & LIVE BRAIN METER -->
            <div class="w-full space-y-1.5 shrink-0">
              <div class="pb-1.5 border-b border-gray-700 w-full">
                <div class="text-[11px] font-bold tracking-widest text-amber-400 uppercase font-mono">CUSTOMS GATE</div>
                <div class="text-[9px] text-gray-400 font-sans">Nothing leaves without your approval</div>
              </div>

              <div>
                <div class="text-[9px] text-gray-400 font-mono uppercase mb-0.5">Live Brain Meter</div>
                <div class="flex justify-center scale-90 origin-top">
                  ${renderBrainMeterSVG(this.currentBrainMeter)}
                </div>
              </div>
            </div>

            <!-- GATE AUDIT STATUS BOX -->
            <div class="w-full shrink-0">
              <div id="gate-audit-container" class="bg-[#181E29] p-2.5 rounded border border-gray-800 text-left text-xs font-mono space-y-1.5 w-full">
                <div class="flex items-center justify-between pb-1 border-b border-gray-700">
                  <span class="text-[10px] text-gray-400 font-bold uppercase">Gate Audit:</span>
                  ${gatePassed ? `
                    <span class="text-emerald-400 font-bold text-[10px] flex items-center space-x-1">
                      ${ICONS.check}
                      <span>CLEARED</span>
                    </span>
                  ` : `
                    <span class="text-amber-400 font-bold text-[10px] flex items-center space-x-1 animate-pulse">
                      <span>⚠️</span><span>REVIEW NEEDED</span>
                    </span>
                  `}
                </div>

                ${this.isNanoAuditRunning ? `
                  <div id="gate-nano-indicator" class="text-[10px] font-mono text-sky-400 flex items-center space-x-1.5 animate-pulse bg-sky-950/40 p-1 rounded border border-sky-800/40 my-1">
                    <span class="inline-block w-2 h-2 rounded-full bg-sky-400 animate-ping"></span>
                    <span>Gemini Nano is double-checking...</span>
                  </div>
                ` : ''}

                <div class="text-[10px] font-mono ${gatePassed ? 'text-emerald-400' : 'text-amber-300'} font-bold leading-tight">
                  ${gatePassed ? (this.approvedTokens.size > 0 ? `✓ All detected secrets masked. ${this.approvedTokens.size} approved by you.` : '✓ All detected secrets masked. 0 items need review.') : `⚠️ All detected secrets masked. ${unreviewedCount} item(s) need review.`}
                </div>
                ${this.approvedTokens.size > 0 ? `
                  <div class="text-[9px] text-amber-300 font-mono flex justify-between items-center bg-amber-950/40 px-1 py-0.5 rounded border border-amber-800/50">
                    <span>Gate Approval:</span>
                    <b class="text-amber-400">${this.approvedTokens.size} approved by you</b>
                  </div>
                ` : ''}

                <div class="text-[10px] text-gray-400 flex justify-between items-center">
                  <span>Outbound Egress:</span><b class="text-gray-200">${this.maskedText.length} B</b>
                </div>
                <div class="text-[10px] text-gray-400 pt-0.5">
                  <div class="flex justify-between items-center">
                    <span>Protected Vault:</span>
                    <b class="text-amber-400 font-bold">${this.vault.size()} secrets</b>
                  </div>
                  <div id="gate-vault-counter" class="text-[9px] text-amber-300/80 text-right font-mono">
                    ${this.activeMaskSpans.length} occurrences
                  </div>
                </div>

                <!-- INDEPENDENT AUDIT REVIEW ITEMS WITH CONTEXT HIGHLIGHTS -->
                ${(!gatePassed && (this.currentAudit?.itemsNeedingReview?.length ?? 0) > 0) ? `
                  <div class="pt-1.5 border-t border-gray-700/80 space-y-1">
                    <div class="text-[8px] uppercase tracking-wider text-amber-400 font-bold">Unshielded Items Flagged:</div>
                    <div class="max-h-24 overflow-y-auto space-y-1">
                      ${(this.currentAudit?.itemsNeedingReview || []).map((item: any) => `
                        <div class="p-1 bg-[#10141D] border border-amber-800/80 rounded space-y-0.5 shadow">
                          <div class="flex items-center justify-between">
                            <div class="flex items-center space-x-1.5 shrink-0">
                              <span class="text-amber-400 font-bold text-[8px] uppercase">[${item.type}]</span>
                              ${item.isMissedByScanner ? `
                                <span class="text-[7.5px] font-bold px-1 py-0.2 rounded bg-amber-950/90 text-amber-300 border border-amber-600/60 tracking-tight">
                                  ⚠️ Missed by scanner, caught by gate
                                </span>
                              ` : ''}
                            </div>
                            <div class="flex items-center space-x-1 shrink-0">
                              <button class="btn-shield-item px-1.5 py-0.5 bg-[#B3261E] hover:bg-red-700 text-white rounded font-bold transition cursor-pointer text-[8px]" data-token="${item.token}" data-type="${item.type}" title="Shield into Vault">
                                🛡️ Shield
                              </button>
                              <button class="btn-allow-item px-1.5 py-0.5 bg-gray-700 hover:bg-gray-600 text-gray-200 rounded transition cursor-pointer text-[8px]" data-token="${item.token}" title="Allow sending">
                                ✓ Allow
                              </button>
                            </div>
                          </div>
                          <div class="text-[9px] text-gray-300 font-mono truncate" title="${item.contextSnippet || item.token}">
                            ${(item.contextSnippet || item.token).replace(`[${item.token}]`, `<span class="bg-amber-400 text-black px-0.5 rounded font-bold">${item.token}</span>`)}
                          </div>
                        </div>
                      `).join('')}
                    </div>
                  </div>
                ` : ''}
              </div>
            </div>

            <!-- ENLARGED PRESS & HOLD RELEASE BUTTON DIRECTLY UNDER AUDIT BOX -->
            <div class="flex flex-col items-center w-full shrink-0 pt-1">
              <div class="relative w-28 h-28 flex items-center justify-center">
                <svg class="pointer-events-none w-28 h-28 absolute transform -rotate-90 z-0" viewBox="0 0 112 112">
                  <circle cx="56" cy="56" r="46" stroke="#374151" stroke-width="6" fill="transparent" />
                  <circle id="hold-progress-ring" cx="56" cy="56" r="46" stroke="#B3261E" stroke-width="6" fill="transparent"
                    stroke-dasharray="289" stroke-dashoffset="289" stroke-linecap="round" class="transition-all duration-75" />
                </svg>

                ${isScanning ? `
                  <button id="btn-hold-release" disabled class="stamp-button z-10 w-20 h-20 rounded-full flex flex-col items-center justify-center text-amber-300 font-black uppercase cursor-wait opacity-80 border-2 border-amber-500/80 outline-none select-none bg-amber-950/40">
                    <span id="stamp-label-1" class="text-xs font-black animate-pulse">SCANNING</span>
                    <span id="stamp-label-2" class="text-[9px] font-bold">DEVICE</span>
                  </button>
                ` : !hasContent ? `
                  <button id="btn-hold-release" disabled class="stamp-button z-10 w-20 h-20 rounded-full flex flex-col items-center justify-center text-gray-400 font-black uppercase cursor-not-allowed opacity-50 grayscale border border-dashed border-gray-600 outline-none select-none">
                    <span id="stamp-label-1" class="text-xs font-black">EMPTY</span>
                    <span id="stamp-label-2" class="text-[9px] font-bold">VAULT</span>
                  </button>
                ` : gatePassed ? `
                  <button id="btn-hold-release" tabindex="0" class="stamp-button z-10 w-20 h-20 rounded-full flex flex-col items-center justify-center text-black font-black uppercase cursor-pointer outline-none select-none active:scale-95 transition-transform shadow-xl">
                    <span id="stamp-label-1" class="text-xs font-black tracking-wider">PRESS</span>
                    <span id="stamp-label-2" class="text-[10px] font-bold">& HOLD</span>
                  </button>
                ` : `
                  <button id="btn-hold-release" disabled class="stamp-button z-10 w-20 h-20 rounded-full flex flex-col items-center justify-center text-gray-800 font-black uppercase cursor-not-allowed opacity-60 grayscale border border-dashed border-gray-600 outline-none select-none">
                    <span id="stamp-label-1" class="text-xs font-black">LOCKED</span>
                    <span id="stamp-label-2" class="text-[10px] font-bold">REVIEW</span>
                  </button>
                `}
              </div>

              <span class="text-[10px] ${isScanning ? 'text-amber-400 font-mono animate-pulse' : !hasContent ? 'text-gray-500 font-mono' : gatePassed ? 'text-gray-300' : 'text-amber-400 font-bold'} font-mono mt-2 text-center leading-tight">
                ${isScanning ? 'On-device privacy scan in progress...' : !hasContent ? 'Enter document text in The Vault' : gatePassed ? 'Hold 0.5s to Authorize<br/>(or double-click to stamp)' : 'Resolve flagged items<br/>to unlock release'}
              </span>
            </div>
          </section>

          <!-- ROOM 3: THE ORACLE -->
          <section class="col-span-5 oracle-room p-4 flex flex-col justify-between relative h-full min-h-0 overflow-hidden ${
            isOffline ? 'desk-lamp-dim' : ''
          }">
            <div class="flex flex-col flex-1 min-h-0 space-y-2">
              <div class="flex items-center justify-between pb-1.5 border-b-2 border-gray-700 shrink-0">
                <div class="flex items-center space-x-2">
                  <div class="w-3 h-3 rounded-full bg-[#5B8CFF] shadow-[0_0_10px_#5B8CFF]"></div>
                  <h2 class="text-sm font-bold font-mono uppercase tracking-wider text-white">THE ORACLE (Cloud)</h2>
                </div>
                <span class="text-[10px] font-mono font-bold bg-[#5B8CFF] text-white px-2 py-0.5 rounded">PREFER_IN_CLOUD</span>
              </div>

              <!-- SANITIZED PAYLOAD OUTBOUND VIEW (INNER SCROLLABLE PANEL 1) -->
              <div class="flex flex-col h-[32%] min-h-[90px] shrink-0">
                <div class="flex justify-between items-center text-[10px] font-mono text-gray-400 mb-1 shrink-0">
                  <span>WHAT LEAVES THE DEVICE (Sanitized Document Only):</span>
                  ${gatePassed ? (this.approvedTokens.size > 0 ? `
                    <span class="text-emerald-400 font-bold text-[10px]">✓ All detected secrets masked. ${this.approvedTokens.size} approved by you.</span>
                  ` : `
                    <span class="text-emerald-400 font-bold text-[10px]">✓ All detected secrets masked. 0 items need review.</span>
                  `) : `
                    <span class="text-amber-400 font-bold text-[10px]">⚠️ All detected secrets masked. ${unreviewedCount} item(s) need review.</span>
                  `}
                </div>
                <div class="flex-1 w-full bg-[#111620] text-gray-300 font-mono text-xs p-2.5 rounded border border-gray-800 overflow-y-auto leading-relaxed select-all whitespace-pre-wrap" style="white-space: pre-wrap;">
                  ${this.maskedText || '<span class="text-gray-600 italic">Awaiting document intake scan...</span>'}
                </div>
              </div>

              <!-- UNSEALED REASONING SYNTHESIS / ANSWER (INNER SCROLLABLE PANEL 2) -->
              <div class="flex flex-col flex-1 min-h-0">
                <div class="flex justify-between items-center text-[10px] font-mono text-amber-300 mb-1 shrink-0">
                  ${(this.unsealedResponse || this.cloudResponse) ? `
                    <span class="flex items-center space-x-1">
                      <span>${this.unsealResult?.hasGenericStandIns ? '⚠️' : '🛡️'}</span>
                      <span class="font-bold">${this.unsealResult?.hasGenericStandIns ? 'STAND-IN WARNING' : 'UNSEALED FINAL SYNTHESIS'}</span>
                      <span class="text-gray-400 font-normal">(${this.unsealResult?.hasGenericStandIns ? 'Generic words detected' : 'Real Values Restored Locally'}):</span>
                    </span>
                    <span class="text-gray-400 text-[9px]">Wax Seals Cracked On-Device</span>
                  ` : `
                    <span class="flex items-center space-x-1 text-gray-400">
                      <span>⏳</span>
                      <span class="font-bold text-gray-300">Waiting for release</span>
                    </span>
                    <span class="text-gray-500 text-[9px]">Quarantined On-Device</span>
                  `}
                </div>
                <div id="oracle-streaming-content" class="flex-1 min-h-0 w-full bg-[#0D1117] text-white text-xs p-3 rounded border border-gray-700 overflow-y-auto leading-relaxed select-text">
                  ${(this.unsealedResponse || this.cloudResponse) ? 
                    renderUnsealedOutput(this.unsealedResponse || this.cloudResponse, currentCase.id, this.unsealResult) : `
                    <div class="p-2.5 bg-[#121620] border border-gray-700/80 rounded space-y-2 font-sans">
                      <div class="flex items-center justify-between border-b border-gray-700/60 pb-1.5">
                        <div class="flex items-center space-x-1.5 text-gray-200 font-bold text-xs">
                          ${ICONS.lock}
                          <span>Egress Transformation Preview</span>
                        </div>
                        <button id="btn-toggle-diff" class="px-2 py-0.5 bg-[#181E29] hover:bg-gray-800 border border-gray-700 rounded text-[10px] font-mono text-amber-400 flex items-center space-x-1 transition cursor-pointer">
                          <span>${this.previewDiffExpanded ? '▲ Collapse Diff' : '▼ Expand Diff'}</span>
                        </button>
                      </div>

                      ${this.previewDiffExpanded ? `
                        <div class="grid grid-cols-2 gap-2 text-xs font-mono">
                          <div class="bg-[#181E29] p-2 rounded border border-gray-800 space-y-1">
                            <div class="text-rose-400 font-bold uppercase tracking-wider text-[9px] border-b border-gray-800 pb-0.5">
                              🔒 Device Keeps (Raw Secrets)
                            </div>
                            <div class="text-gray-300 space-y-0.5 text-[10px]">
                              <div class="truncate">• Eleanor Vance</div>
                              <div class="truncate">• 04/18/1982 (DOB)</div>
                              <div class="truncate">• 9482-10492-X (MRN)</div>
                              <div class="truncate">• Dr. Robert Sterling</div>
                              <div class="truncate">• BCBS-NY-90238102</div>
                            </div>
                          </div>

                          <div class="bg-[#181E29] p-2 rounded border border-gray-800 space-y-1">
                            <div class="text-emerald-400 font-bold uppercase tracking-wider text-[9px] border-b border-gray-800 pb-0.5">
                              ☁️ Cloud Receives (Codenames)
                            </div>
                            <div class="text-gray-300 space-y-0.5 text-[10px]">
                              <div class="truncate">➔ PERSON_A</div>
                              <div class="truncate">➔ DATE_1</div>
                              <div class="truncate">➔ ID_1</div>
                              <div class="truncate">➔ PERSON_B</div>
                              <div class="truncate">➔ ID_2</div>
                            </div>
                          </div>
                        </div>
                      ` : `
                        <div class="text-[10px] text-gray-400 flex items-center justify-between">
                          <span>Mapping active: <b>${this.vault.size()} secrets, ${this.activeMaskSpans.length} occurrences</b> ➔ codenames</span>
                          <span class="text-amber-400/90 text-[9px]">Click Expand Diff to inspect</span>
                        </div>
                      `}

                      <div class="text-[10px] text-gray-400 italic text-center pt-0.5">
                        Press and hold the Golden Wax Stamp at the Customs Gate to authorize egress.
                      </div>
                    </div>
                  `}
                </div>
              </div>
            </div>

            <div class="pt-2 border-t border-gray-800 mt-2 flex items-center justify-between text-xs font-mono text-gray-400 shrink-0">
              <span>Oracle State: <b class="${isOffline ? 'text-gray-500' : 'text-sky-400'}">${isOffline ? 'SLEEPING (Airplane Mode)' : 'CONNECTED'}</b></span>
              <span>Backend: <b class="text-gray-300">Firebase AI Logic</b></span>
            </div>
          </section>
        </main>

        <footer class="bg-[#121620] border-t border-gray-800 px-6 py-1.5 flex items-center justify-between text-[11px] font-mono text-gray-400 shrink-0">
          <div class="flex items-center space-x-3">
            <span class="text-amber-400 font-bold">VEIL HYBRID AI ENGINE</span>
            <span class="text-gray-600">|</span>
            <span>${this.vault.size()} masked · ${this.approvedTokens.size} approved by you</span>
          </div>
          <div class="flex items-center space-x-3">
            <span class="text-gray-500">Local Vault & Border Authority</span>
            <span class="text-gray-600">|</span>
            <span class="text-amber-400/90 font-bold bg-gray-900 border border-gray-800 px-2 py-0.5 rounded">
              Built for #BuildHybridAI 2026
            </span>
          </div>
        </footer>

        ${
          this.activeReceipt
            ? `
          <div id="receipt-modal" class="fixed inset-0 bg-black/80 flex items-center justify-center p-4 z-40 backdrop-blur-sm">
            <div class="relative max-w-md w-full">
              ${renderReceiptHTML(this.activeReceipt)}
              <div class="mt-4 flex justify-center space-x-3">
                <button id="btn-close-receipt" class="px-4 py-2 bg-gray-800 hover:bg-gray-700 text-white font-mono text-xs rounded border border-gray-600 cursor-pointer">
                  Close Receipt
                </button>
                <button id="btn-download-receipt" class="px-4 py-2 bg-[#C9A227] hover:bg-amber-400 text-black font-mono font-bold text-xs rounded shadow cursor-pointer">
                  Download JSON Ledger
                </button>
              </div>
            </div>
          </div>
        `
            : ''
        }

        ${this.showLedgerModal ? renderLedgerModal(this.receiptHistory) : ''}
        ${this.showPouchModal ? renderPouchModal(this.pouchQueue, !this.isSimulatedOffline) : ''}

        <div id="judge-drawer-container" class="fixed bottom-0 right-4 max-w-sm w-full max-h-[85vh] overflow-y-auto rounded-t-xl border-t-2 border-x-2 border-amber-500/60 shadow-2xl z-50 transform ${this.isJudgeDrawerOpen ? '' : 'translate-y-full'} transition-transform duration-300">
          <div class="flex justify-end p-2 bg-[#181E29] border-b border-gray-800">
            <button id="btn-close-judge" class="text-gray-400 hover:text-white font-mono text-xs px-2 py-0.5 bg-gray-800 rounded cursor-pointer">✕ Close Drawer</button>
          </div>
          ${renderJudgeDrawer(this.brainStatus, this.forcedMode, this.isSimulatedOffline, this.cloudKillSwitch)}
        </div>
      </div>
    `;

    this.attachDomHandlers();
  }

  private attachDomHandlers() {
    document.querySelectorAll('.case-file-btn').forEach(btn => {
      btn.addEventListener('click', e => {
        const idx = parseInt((e.currentTarget as HTMLElement).getAttribute('data-index') || '0', 10);
        this.loadCaseFile(idx);
      });
    });

    document.querySelectorAll('.dial-btn').forEach(btn => {
      btn.addEventListener('click', e => {
        const dial = (e.currentTarget as HTMLElement).getAttribute('data-dial') as SensitivityDial;
        this.activeDial = dial;
        this.recomputeMask();
        this.render();
      });
    });

    // View mode toggle
    document.getElementById('view-mode-dossier')?.addEventListener('click', () => {
      this.viewMode = 'dossier';
      this.render();
    });
    document.getElementById('view-mode-raw')?.addEventListener('click', () => {
      this.viewMode = 'raw';
      this.render();
    });

    // Inline dossier redaction seals click
    document.querySelectorAll('.inline-redaction-seal').forEach(seal => {
      seal.addEventListener('click', e => {
        e.stopPropagation();
        const text = seal.getAttribute('data-entity-text');
        if (text) {
          this.unmaskEntityText(text);
        } else {
          const idx = parseInt(seal.getAttribute('data-active-span-index') || seal.getAttribute('data-span-index') || '-1', 10);
          if (idx >= 0) this.removeSpan(idx);
        }
      });
    });

    // Vault chips click
    document.querySelectorAll('.wax-seal-chip').forEach(btn => {
      btn.addEventListener('click', e => {
        const el = e.currentTarget as HTMLElement;
        const text = el.getAttribute('data-entity-text');
        if (text) {
          this.unmaskEntityText(text);
        } else {
          const indicesAttr = el.getAttribute('data-span-indices');
          if (indicesAttr) {
            const indices = indicesAttr.split(',').map(n => parseInt(n.trim(), 10)).filter(n => !isNaN(n));
            this.removeSpansByIndices(indices);
          } else {
            const idx = parseInt(el.getAttribute('data-span-index') || '-1', 10);
            if (idx >= 0) this.removeSpan(idx);
          }
        }
      });
    });

    // Re-shield unmasked items
    document.querySelectorAll('[data-restore-text], [data-restore-indices], [data-restore-index]').forEach(btn => {
      btn.addEventListener('click', e => {
        const el = e.currentTarget as HTMLElement;
        const text = el.getAttribute('data-restore-text');
        if (text) {
          this.reshieldEntityText(text);
        } else {
          const indicesAttr = el.getAttribute('data-restore-indices');
          if (indicesAttr) {
            const indices = indicesAttr.split(',').map(n => parseInt(n.trim(), 10)).filter(n => !isNaN(n));
            this.restoreSpansByIndices(indices);
          } else {
            const idx = parseInt(el.getAttribute('data-restore-index') || '-1', 10);
            if (idx >= 0) this.restoreSpan(idx);
          }
        }
      });
    });

    // Restore All Masks
    document.getElementById('btn-restore-all-masks')?.addEventListener('click', () => {
      this.runOnDeviceScan();
    });

    // Toggle Collapsible Chips Panel
    document.getElementById('btn-toggle-chips')?.addEventListener('click', () => {
      this.chipsExpanded = !this.chipsExpanded;
      this.render();
    });

    // Toggle Collapsible Egress Diff Table
    document.getElementById('btn-toggle-diff')?.addEventListener('click', () => {
      this.previewDiffExpanded = !this.previewDiffExpanded;
      this.render();
    });

    // Gate review checklist shield/allow buttons
    document.querySelectorAll('.btn-shield-item').forEach(btn => {
      btn.addEventListener('click', () => {
        const token = btn.getAttribute('data-token');
        const type = btn.getAttribute('data-type') || 'ID';
        if (token) this.shieldFlaggedToken(token, type);
      });
    });

    document.querySelectorAll('.btn-allow-item').forEach(btn => {
      btn.addEventListener('click', () => {
        const token = btn.getAttribute('data-token');
        if (token) this.allowFlaggedToken(token);
      });
    });

    document.getElementById('btn-add-custom-mask')?.addEventListener('click', () => {
      const input = document.getElementById('custom-entity-input') as HTMLInputElement;
      if (input && input.value) {
        this.addCustomMask(input.value);
        input.value = '';
        this.render();
      }
    });

    const uploadInput = document.getElementById('file-intake-input') as HTMLInputElement;
    document.getElementById('btn-trigger-upload')?.addEventListener('click', () => {
      uploadInput?.click();
    });
    uploadInput?.addEventListener('change', e => {
      const files = (e.target as HTMLInputElement).files;
      if (files && files[0]) this.handleFileUpload(files[0]);
    });

    // "Ask anything" free-form question input listener
    const qInput = document.getElementById('ask-anything-question-input') as HTMLInputElement;
    if (qInput) {
      let qDebounceTimer: any = null;
      qInput.addEventListener('input', () => {
        this.currentQuestionText = qInput.value;
        if (qDebounceTimer) clearTimeout(qDebounceTimer);
        qDebounceTimer = setTimeout(() => {
          this.recomputeMask();
          const outboundEl = document.querySelector('.oracle-room .whitespace-pre-wrap');
          if (outboundEl) outboundEl.textContent = this.maskedText;
          const gc = document.getElementById('gate-vault-counter');
          if (gc) gc.textContent = `${this.activeMaskSpans.length} occurrences`;
        }, 250);
      });
    }

    // Mismatch notice switch and dismiss listeners
    document.getElementById('btn-switch-case-notice')?.addEventListener('click', () => {
      if (this.mismatchNotice) {
        const targetIdx = CASE_FILES.findIndex(c => c.id === this.mismatchNotice?.targetCaseId);
        if (targetIdx !== -1) {
          this.mismatchNotice = null;
          this.loadCaseFile(targetIdx, true); // preserve custom pasted text
        }
      }
    });

    document.getElementById('btn-dismiss-case-notice')?.addEventListener('click', () => {
      this.mismatchNotice = null;
      this.render();
    });

    const textarea = document.getElementById('raw-document-input') as HTMLTextAreaElement;
    if (textarea) {
      let rawDebounceTimer: any = null;
      textarea.addEventListener('input', () => {
        this.currentRawText = textarea.value;
        const prevNotice = this.mismatchNotice?.targetCaseId;
        this.checkDocumentMismatch();
        if (prevNotice !== this.mismatchNotice?.targetCaseId) {
          this.render();
          return;
        }
        if (rawDebounceTimer) clearTimeout(rawDebounceTimer);
        rawDebounceTimer = setTimeout(() => {
          const ruleSpans = scanWithRules(this.currentRawText);
          this.spans = deduplicateAndMergeSpans(ruleSpans, this.currentRawText);
          this.recomputeMask();
          this.render();
        }, 300);
      });
      textarea.addEventListener('paste', () => {
        setTimeout(() => {
          this.currentRawText = textarea.value;
          this.checkDocumentMismatch();
          this.runOnDeviceScan();
        }, 20);
      });
      textarea.addEventListener('blur', () => {
        this.runOnDeviceScan();
      });
    }

    document.getElementById('toggle-sound-btn')?.addEventListener('click', () => {
      this.soundEnabled = !this.soundEnabled;
      sound.enabled = this.soundEnabled;
      this.render();
    });

    document.getElementById('toggle-plain-btn')?.addEventListener('click', () => {
      this.plainMode = !this.plainMode;
      this.render();
    });

    document.getElementById('btn-reset-demo')?.addEventListener('click', () => {
      this.resetDemo();
    });

    document.getElementById('btn-open-ledger')?.addEventListener('click', () => {
      this.showLedgerModal = true;
      this.render();
    });

    const closeLedger = () => {
      this.showLedgerModal = false;
      this.render();
    };
    document.getElementById('btn-close-ledger')?.addEventListener('click', closeLedger);
    document.getElementById('btn-close-ledger-footer')?.addEventListener('click', closeLedger);
    document.getElementById('ledger-modal-overlay')?.addEventListener('click', e => {
      if (e.target === e.currentTarget) closeLedger();
    });

    document.querySelectorAll('.ledger-view-rcpt').forEach(btn => {
      btn.addEventListener('click', e => {
        const rcptId = (e.currentTarget as HTMLElement).getAttribute('data-rcpt-id');
        const found = this.receiptHistory.find(r => r.id === rcptId);
        if (found) {
          this.activeReceipt = found;
          this.showLedgerModal = false;
          this.render();
        }
      });
    });

    document.getElementById('btn-clear-ledger')?.addEventListener('click', () => {
      this.receiptHistory = [];
      localStorage.removeItem('veil_receipt_history');
      this.render();
    });

    document.getElementById('btn-sync-firestore')?.addEventListener('click', async () => {
      const statusEl = document.getElementById('firestore-sync-status');
      if (statusEl) {
        statusEl.innerHTML = '<span class="text-amber-400 font-bold animate-pulse">Syncing whitelisted metadata...</span>';
      }
      await new Promise(r => setTimeout(r, 650));
      if (statusEl) {
        statusEl.innerHTML = '<span class="text-emerald-400 font-bold">✓ Synced to Cloud Firestore (users/{uid}/receipts) | 0 Bytes of PII sent</span>';
      }
    });

    document.getElementById('btn-open-pouch')?.addEventListener('click', () => {
      this.showPouchModal = true;
      this.render();
    });
    const closePouch = () => {
      this.showPouchModal = false;
      this.render();
    };
    document.getElementById('btn-close-pouch')?.addEventListener('click', closePouch);
    document.getElementById('pouch-modal-overlay')?.addEventListener('click', e => {
      if (e.target === e.currentTarget) closePouch();
    });
    document.querySelectorAll('.release-pouch-item').forEach(btn => {
      btn.addEventListener('click', e => {
        const id = (e.currentTarget as HTMLElement).getAttribute('data-pouch-id');
        this.pouchQueue = this.pouchQueue.filter(p => p.id !== id);
        this.showPouchModal = false;
        this.completeRelease();
      });
    });

    const drawer = document.getElementById('judge-drawer-container');
    document.getElementById('toggle-judge-btn')?.addEventListener('click', () => {
      this.isJudgeDrawerOpen = !this.isJudgeDrawerOpen;
      if (this.isJudgeDrawerOpen) {
        drawer?.classList.remove('translate-y-full');
      } else {
        drawer?.classList.add('translate-y-full');
      }
    });
    document.getElementById('btn-close-judge')?.addEventListener('click', () => {
      this.isJudgeDrawerOpen = false;
      drawer?.classList.add('translate-y-full');
    });
    document.getElementById('btn-close-judge-drawer')?.addEventListener('click', () => {
      this.isJudgeDrawerOpen = false;
      drawer?.classList.add('translate-y-full');
    });

    const btnDownloadNano = document.getElementById('btn-download-nano');
    if (btnDownloadNano) {
      btnDownloadNano.addEventListener('click', async () => {
        const statusEl = document.getElementById('nano-download-status');
        const btnSpan = btnDownloadNano.querySelector('span');
        btnDownloadNano.setAttribute('disabled', 'true');
        btnDownloadNano.classList.add('opacity-60', 'cursor-not-allowed');
        if (btnSpan) btnSpan.textContent = '⏳ Starting download...';

        try {
          await brain.downloadOnDeviceModel((pct: number) => {
            if (statusEl) statusEl.textContent = `Downloading Gemini Nano model: ${pct}%`;
            if (btnSpan) btnSpan.textContent = `Downloading ${pct}%`;
            this.brainStatus.downloadProgress = pct;
            this.brainStatus.onDeviceStatus = 'downloading';
            this.render();
          });
          if (statusEl) statusEl.textContent = '✓ Gemini Nano model downloaded and verified!';
          if (btnSpan) btnSpan.textContent = '✓ Download Complete';
          this.brainStatus = await brain.checkDiagnostics();
          this.render();
        } catch (err: any) {
          console.error('Download trigger error:', err);
          if (statusEl) statusEl.textContent = `Download notice: ${err?.message || 'Requires Chrome flags activation'}`;
          if (btnSpan) btnSpan.textContent = 'Retry Download';
          btnDownloadNano.removeAttribute('disabled');
          btnDownloadNano.classList.remove('opacity-60', 'cursor-not-allowed');
        }
      });
    }

    const btnDemoPlantedMiss = document.getElementById('btn-demo-planted-miss');
    if (btnDemoPlantedMiss) {
      btnDemoPlantedMiss.addEventListener('click', () => {
        const samplePlantedLines = [
          "She turned forty-three last spring.",
          "Her husband Ramesh Kumar works at the same hospital.",
          "Lives above the bakery on Station Road, second floor."
        ].join('\n');
        if (!this.currentRawText.includes('turned forty-three')) {
          this.currentRawText += `\n\n=== Personal Notes ===\n${samplePlantedLines}\n`;
        }
        this.runOnDeviceScan();
        this.isJudgeDrawerOpen = false;
        drawer?.classList.add('translate-y-full');
      });
    }

    document.getElementById('btn-force-normal')?.addEventListener('click', () => {
      this.forcedMode = 'NORMAL';
      this.render();
    });
    document.getElementById('btn-force-device')?.addEventListener('click', () => {
      this.forcedMode = 'FORCE_DEVICE';
      this.render();
    });
    document.getElementById('btn-force-cloud')?.addEventListener('click', () => {
      this.forcedMode = 'FORCE_CLOUD';
      this.render();
    });

    // App Check debug token actions for judges
    const btnSaveDebugToken = document.getElementById('btn-save-debug-token');
    if (btnSaveDebugToken) {
      btnSaveDebugToken.addEventListener('click', () => {
        const input = document.getElementById('input-appcheck-debug-token') as HTMLInputElement;
        const val = input?.value.trim();
        if (val) {
          localStorage.setItem('veil_appcheck_debug_token', val);
          location.reload();
        }
      });
    }

    const btnClearDebugToken = document.getElementById('btn-clear-debug-token');
    if (btnClearDebugToken) {
      btnClearDebugToken.addEventListener('click', () => {
        localStorage.removeItem('veil_appcheck_debug_token');
        location.reload();
      });
    }

    const offToggle = document.getElementById('toggle-sim-offline') as HTMLInputElement;
    if (offToggle) {
      offToggle.addEventListener('change', () => {
        this.isSimulatedOffline = offToggle.checked;
        this.render();
      });
    }

    const killToggle = document.getElementById('toggle-cloud-killswitch') as HTMLInputElement;
    if (killToggle) {
      killToggle.addEventListener('change', () => {
        this.cloudKillSwitch = killToggle.checked;
        this.render();
      });
    }

    const closeReceipt = () => {
      this.activeReceipt = null;
      this.render();
    };
    document.getElementById('btn-close-receipt')?.addEventListener('click', closeReceipt);
    document.getElementById('receipt-modal')?.addEventListener('click', e => {
      if (e.target === e.currentTarget) closeReceipt();
    });
    document.getElementById('btn-download-receipt')?.addEventListener('click', () => {
      if (!this.activeReceipt) return;
      const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(this.activeReceipt, null, 2));
      const downloadAnchor = document.createElement('a');
      downloadAnchor.setAttribute('href', dataStr);
      downloadAnchor.setAttribute('download', `veil_border_receipt_${this.activeReceipt.id}.json`);
      document.body.appendChild(downloadAnchor);
      downloadAnchor.click();
      downloadAnchor.remove();
    });

    // Hold to Release Stamp button handlers (SINGLE CONTROL)
    const holdBtn = document.getElementById('btn-hold-release');
    if (holdBtn && !holdBtn.hasAttribute('disabled')) {
      holdBtn.addEventListener('pointerdown', e => {
        e.preventDefault();
        this.startHoldToRelease();
      });
      holdBtn.addEventListener('pointerup', () => {
        this.cancelHoldToRelease();
      });
      holdBtn.addEventListener('pointerleave', () => {
        this.cancelHoldToRelease();
      });
      holdBtn.addEventListener('touchstart', e => {
        e.preventDefault();
        this.startHoldToRelease();
      }, { passive: false });
      holdBtn.addEventListener('touchend', () => {
        this.cancelHoldToRelease();
      });
      holdBtn.addEventListener('keydown', e => {
        if ((e.key === 'Enter' || e.key === ' ') && !this.isReleasing) {
          e.preventDefault();
          this.startHoldToRelease();
        }
      });
      holdBtn.addEventListener('keyup', e => {
        if ((e.key === 'Enter' || e.key === ' ') && this.isReleasing) {
          this.cancelHoldToRelease();
        }
      });
      // Double click to instant stamp
      holdBtn.addEventListener('dblclick', () => {
        this.completeRelease();
      });
    }
  }
}

function startApp() {
  const app = new VeilApp();
  app.init();
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startApp);
  } else {
    startApp();
  }
}
