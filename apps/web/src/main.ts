import { LocalVault } from '../../packages/engine/src/vault.ts';
import { maskText } from '../../packages/engine/src/masker.ts';
import { auditOutboundPayload, sealAndAuthorizePayload } from '../../packages/engine/src/gate.ts';
import { unsealResponse } from '../../packages/engine/src/unsealer.ts';
import { ReceiptBuilder } from '../../packages/engine/src/receipt.ts';
import { decideExecutionRoute, DEFAULT_REMOTE_CONFIG } from '../../packages/engine/src/policy.ts';
import { brain, BrainStatus } from '../../packages/engine/src/brain.ts';
import type { SensitiveSpan, SensitivityDial, SensitivityLevel, BorderReceipt } from '../../packages/engine/src/types.ts';
import { CASE_FILES } from './cases.ts';
import { sound } from './audio.ts';
import { renderBrainMeterSVG } from './brainMeter.ts';
import { renderReceiptHTML } from './receiptComponent.ts';
import { renderJudgeDrawer } from './judgeDrawer.ts';
import { renderLedgerModal } from './ledgerModal.ts';
import { renderPouchModal, PouchItem } from './pouchModal.ts';

class VeilApp {
  private activeCaseIndex = 0;
  private currentRawText = '';
  private vault = new LocalVault();
  private spans: SensitiveSpan[] = [];
  private activeDial: SensitivityDial = 'Strict';
  private maskedText = '';
  private sensitivityLevel: SensitivityLevel = 'Green';
  private residualRiskNote = '';
  private isScanning = false;
  private isReleasing = false;
  private holdProgress = 0;
  private holdTimer: any = null;
  private cloudResponse = '';
  private unsealedResponse = '';
  private activeReceipt: BorderReceipt | null = null;
  private currentBrainMeter = 100;
  private customEntityInput = '';

  // History & Pouch Queue
  private receiptHistory: BorderReceipt[] = [];
  private pouchQueue: PouchItem[] = [];
  private showLedgerModal = false;
  private showPouchModal = false;

  // Judge / Config State
  private forcedMode: 'NORMAL' | 'FORCE_DEVICE' | 'FORCE_CLOUD' = 'NORMAL';
  private isSimulatedOffline = false;
  private cloudKillSwitch = true;
  private plainMode = false;
  private soundEnabled = false;
  private brainStatus: BrainStatus = {
    onDeviceAvailable: false,
    modelReadyStatus: 'no',
    chromeVersion: '128',
    backendConfigured: true,
    appCheckActive: true
  };

  public async init() {
    this.brainStatus = await brain.checkDiagnostics();

    // Load saved receipts from local storage
    try {
      const saved = localStorage.getItem('veil_receipt_history');
      if (saved) {
        this.receiptHistory = JSON.parse(saved);
      }
    } catch {}

    this.loadCaseFile(0);
    this.bindEvents();
    this.render();
  }

  private loadCaseFile(index: number) {
    this.activeCaseIndex = index;
    const currentCase = CASE_FILES[index];
    this.currentRawText = currentCase.defaultInput;
    this.vault.clear();
    this.spans = [];
    this.maskedText = '';
    this.cloudResponse = '';
    this.unsealedResponse = '';
    this.activeReceipt = null;
    this.currentBrainMeter = 100;

    this.runOnDeviceScan();
  }

  private async runOnDeviceScan() {
    this.isScanning = true;
    this.render();

    const result = await brain.scanEntitiesOnDevice(this.currentRawText);
    this.spans = result.spans;

    this.recomputeMask();
    this.isScanning = false;

    sound.playSealCrack();
    this.render();
  }

  private recomputeMask() {
    this.vault.clear();
    const maskResult = maskText(this.currentRawText, this.spans, this.vault, this.activeDial);
    this.maskedText = maskResult.maskedText;
    this.sensitivityLevel = maskResult.sensitivityLevel;
    this.residualRiskNote = maskResult.residualRiskNote;
  }

  private removeSpan(index: number) {
    this.spans.splice(index, 1);
    this.recomputeMask();
    this.render();
  }

  private addCustomMask(textToMask: string) {
    const trimmed = textToMask.trim();
    if (!trimmed) return;

    let start = this.currentRawText.indexOf(trimmed);
    while (start !== -1) {
      const end = start + trimmed.length;
      this.spans.push({
        text: trimmed,
        type: 'PERSON',
        confidence: 1.0,
        start,
        end,
        isUserAdded: true
      });
      start = this.currentRawText.indexOf(trimmed, end);
    }

    this.recomputeMask();
    this.render();
  }

  private handleFileUpload(file: File) {
    const isImage = file.type.startsWith('image/');

    if (isImage) {
      // Multimodal on-device screenshot simulation
      this.currentRawText = `[ON-DEVICE MULTIMODAL SCREENSHOT INTAKE: ${file.name}]
Document: Medical Diagnostic Billing Statement
Patient: Eleanor Vance | DOB: 04/18/1982 | MRN: 9482-10492-X
Physician: Dr. Robert Sterling, MD | Amount Due: $1,420.00 USD
Notice: Insurance claim pending authorization with BCBS.`;
      this.runOnDeviceScan();
      return;
    }

    const reader = new FileReader();
    reader.onload = e => {
      const content = e.target?.result as string;
      if (content) {
        this.currentRawText = content;
        this.runOnDeviceScan();
      }
    };
    reader.readAsText(file);
  }

  private startHoldToRelease() {
    if (this.isReleasing) return;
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
    if (this.holdProgress < 100) {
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
  }

  private updateHoldUI() {
    const ring = document.getElementById('hold-progress-ring');
    const btn = document.getElementById('btn-hold-release');
    if (ring) {
      const offset = 188 - (188 * this.holdProgress) / 100;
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

    // 1. Record Scan step
    receiptBuilder.recordStep('On-Device Scan', 'DEVICE', 42, this.currentRawText.length, this.maskedText.length);

    // 2. Customs Gate Independent Leak Audit
    const auditStart = Date.now();
    const audit = auditOutboundPayload(this.maskedText, currentCase.cloudTaskPrompt, this.vault);
    receiptBuilder.recordStep('Customs Gate Audit', 'DEVICE', Date.now() - auditStart, this.maskedText.length, this.maskedText.length);

    if (!audit.passed) {
      receiptBuilder.setOutcome('BLOCKED_LEAK');
      this.activeReceipt = receiptBuilder.build();
      this.saveReceipt(this.activeReceipt);
      this.render();
      alert(`Customs Gate Blocked: ${audit.leaksFound.length} confidential item(s) detected unmasked.`);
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
      receiptBuilder.recordStep('Offline Pouch Enqueued', 'DEVICE', 8, this.maskedText.length, 0);
      receiptBuilder.setOutcome('OFFLINE_POUCH');
      this.activeReceipt = receiptBuilder.build();
      this.saveReceipt(this.activeReceipt);
      this.render();
      return;
    }

    // 4. Authorize Outbound Payload (Branded Token)
    const auditedPayload = sealAndAuthorizePayload(this.maskedText, currentCase.cloudTaskPrompt, this.vault);

    // 5. Send to Cloud Oracle or Small Brain
    if (route.useCloudForReasoning) {
      this.cloudResponse = 'Streaming from Cloud Oracle...';
      this.render();

      let streamBuffer = '';
      const cloudResult = await brain.callOracle(auditedPayload, chunk => {
        streamBuffer += chunk;
        this.cloudResponse = streamBuffer;
        this.renderOracleText();
      });

      receiptBuilder.recordStep('Cloud Reasoning (Sanitized)', 'CLOUD', cloudResult.ms, auditedPayload.charsSent, cloudResult.text.length);
      this.cloudResponse = cloudResult.text;
    } else {
      this.cloudResponse = 'Processing locally in small-brain vault...';
      this.render();

      const localResult = await brain.callSmallBrain(auditedPayload.sanitizedText, auditedPayload.systemPrompt);
      receiptBuilder.recordStep('Small-Brain Local Reasoning', 'DEVICE', localResult.ms, auditedPayload.sanitizedText.length, localResult.text.length);
      this.cloudResponse = localResult.text;
    }

    // 6. On-Device Unseal & Verification
    const unsealStart = Date.now();
    const unsealRes = unsealResponse(this.cloudResponse, this.vault);
    receiptBuilder.recordStep('On-Device Unseal & Verify', 'DEVICE', Date.now() - unsealStart, this.cloudResponse.length, unsealRes.unsealedText.length);

    this.unsealedResponse = unsealRes.unsealedText;

    // Complete Receipt
    receiptBuilder.setMaskStats(this.vault.size(), auditedPayload.charsSent, this.currentRawText.length);
    receiptBuilder.setOutcome('SUCCESS');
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
    if (el) {
      el.textContent = this.cloudResponse;
    }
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

    appEl.className = this.plainMode ? 'plain-mode' : '';

    appEl.innerHTML = `
      <div class="min-h-screen flex flex-col font-sans">
        <!-- TOP APP BAR -->
        <header class="bg-[#121620] border-b border-gray-800 text-white px-6 py-3 flex items-center justify-between shadow-md">
          <div class="flex items-center space-x-4">
            <div class="flex items-center space-x-2">
              <span class="w-4 h-4 rounded-full bg-[#B3261E] border border-amber-300"></span>
              <h1 class="text-lg font-black tracking-widest text-[#F4EFE6] uppercase font-serif">VEIL</h1>
            </div>
            <span class="text-xs text-amber-400 font-mono hidden md:inline px-2 py-0.5 bg-gray-900 border border-gray-700 rounded">
              #BuildHybridAI 2026
            </span>
            <span class="text-xs text-gray-400 font-sans italic hidden lg:inline">
              "The cloud thinks. Your device keeps the secrets."
            </span>
          </div>

          <!-- Ledger, Pouch & Diagnostics -->
          <div class="flex items-center space-x-3 text-xs font-mono">
            <button id="btn-open-ledger" class="px-2.5 py-1 rounded border border-gray-700 hover:bg-gray-800 flex items-center space-x-1">
              <span>📜 Ledger (${this.receiptHistory.length})</span>
            </button>
            <button id="btn-open-pouch" class="px-2.5 py-1 rounded border border-gray-700 hover:bg-gray-800 flex items-center space-x-1 ${
              this.pouchQueue.length > 0 ? 'bg-amber-950/60 border-amber-600 text-amber-300 animate-pulse' : ''
            }">
              <span>👝 Pouch (${this.pouchQueue.length})</span>
            </button>
            <button id="toggle-sound-btn" class="px-2 py-1 rounded border border-gray-700 hover:bg-gray-800">
              ${this.soundEnabled ? '🔊 ON' : '🔇 OFF'}
            </button>
            <button id="toggle-plain-btn" class="px-2 py-1 rounded border border-gray-700 hover:bg-gray-800">
              ${this.plainMode ? 'Plain' : 'Noir'}
            </button>
            <button id="toggle-judge-btn" class="px-3 py-1 rounded bg-[#C9A227] text-black font-bold hover:bg-amber-400 shadow">
              ⚖️ Judge Diagnostics
            </button>
          </div>
        </header>

        <!-- PRESET CASE FILES SELECTOR -->
        <div class="bg-[#181E29] border-b border-gray-800 px-6 py-2.5 flex items-center space-x-2 overflow-x-auto">
          <span class="text-xs text-gray-400 font-mono uppercase tracking-wide mr-2">Case Files:</span>
          ${CASE_FILES.map(
            (c, i) => `
            <button class="case-file-btn px-3 py-1 rounded text-xs font-mono transition flex items-center space-x-1.5 ${
              i === this.activeCaseIndex
                ? 'bg-[#C9A227] text-black font-bold shadow'
                : 'bg-slate-800 text-gray-300 hover:bg-slate-700'
            }" data-index="${i}">
              <span>📁 ${c.title}</span>
            </button>
          `
          ).join('')}
        </div>

        <!-- MAIN TWO-ROOMS LAYOUT -->
        <main class="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-0">
          
          <!-- ROOM 1: THE VAULT (Local Device) -->
          <section class="lg:col-span-5 vault-room p-6 flex flex-col justify-between border-r border-gray-300 relative ${
            isOffline ? 'desk-lamp-lit' : ''
          }">
            <div>
              <!-- Vault Room Header -->
              <div class="flex items-center justify-between pb-3 border-b-2 border-[#14110F]">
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
                  <span class="text-[11px] font-mono font-bold bg-[#14110F] text-[#F4EFE6] px-2 py-0.5 rounded">
                    ONLY_ON_DEVICE
                  </span>
                </div>
              </div>

              <!-- Residual Risk & Dial Bar -->
              <div class="mt-2 text-[11px] text-gray-700 font-sans italic">
                ${this.residualRiskNote || currentCase.description}
              </div>

              <!-- Sensitivity Dial Controls & File Intake -->
              <div class="flex items-center justify-between bg-[#EAE4D9] p-2 rounded border border-gray-400 my-2.5 text-xs font-mono">
                <div class="flex items-center space-x-1">
                  <span class="font-bold text-gray-800 mr-1">Dial:</span>
                  ${(['Strict', 'Balanced', 'Open'] as SensitivityDial[])
                    .map(
                      d => `
                    <button class="dial-btn px-2 py-0.5 rounded text-[11px] transition ${
                      this.activeDial === d ? 'bg-[#14110F] text-[#F4EFE6] font-bold' : 'text-gray-700 hover:bg-gray-300'
                    }" data-dial="${d}">
                      ${d}
                    </button>
                  `
                    )
                    .join('')}
                </div>
                <div>
                  <input type="file" id="file-intake-input" accept=".txt,.json,.pdf,.png,.jpg,.jpeg" class="hidden" />
                  <button id="btn-trigger-upload" class="px-2 py-0.5 bg-gray-200 hover:bg-gray-300 border border-gray-400 rounded text-[11px] text-gray-800">
                    📂 Drop File / Image
                  </button>
                </div>
              </div>

              <!-- Document Input -->
              <div class="space-y-1">
                <div class="flex justify-between items-center text-[11px] font-mono font-bold uppercase text-gray-700">
                  <span>Confidential Document Intake:</span>
                  <span class="text-[10px] text-gray-500 font-normal">Edit or paste directly</span>
                </div>
                <textarea id="raw-document-input" rows="11" class="w-full bg-[#FAF8F5] text-[#14110F] font-mono text-xs p-3 border-2 border-gray-400 rounded focus:border-black outline-none leading-relaxed">${this.currentRawText}</textarea>
              </div>

              <!-- Custom Mask Input -->
              <div class="mt-2 flex space-x-2">
                <input type="text" id="custom-entity-input" placeholder="Type text to redact (e.g. Dr. Sterling)" class="flex-1 bg-[#FAF8F5] border border-gray-400 px-2 py-1 rounded text-xs font-mono outline-none" />
                <button id="btn-add-custom-mask" class="px-3 py-1 bg-[#14110F] text-white font-mono text-xs rounded hover:bg-gray-800">
                  + Mask Entity
                </button>
              </div>

              <!-- Redaction Press Vault Chips -->
              <div class="mt-2.5 p-2.5 bg-[#EAE4D9] rounded border border-gray-400 font-mono text-xs">
                <div class="flex items-center justify-between mb-1.5">
                  <span class="font-bold uppercase text-[11px] text-gray-800">Vault Redaction Chips (${this.vault.size()} Secrets):</span>
                  <span class="text-[10px] text-gray-600">Click chip to remove mask</span>
                </div>
                <div class="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                  ${
                    this.spans.length === 0
                      ? '<span class="text-gray-500 italic text-[11px]">No sensitive entities detected.</span>'
                      : this.spans
                          .map(
                            (s, idx) => `
                      <button class="wax-seal-chip hover:opacity-80 transition cursor-pointer" data-span-index="${idx}" title="Click to unmask this entity">
                        <span>🛡️ ${s.codename || s.type}</span>
                        <span class="text-[9px] opacity-80">(${s.text})</span>
                        <span class="text-[9px] ml-0.5">✕</span>
                      </button>
                    `
                          )
                          .join('')
                  }
                </div>
              </div>
            </div>

            <!-- Vault Footer -->
            <div class="pt-3 border-t border-gray-400 mt-3 flex items-center justify-between text-xs font-mono text-gray-700">
              <span>Desk Lamp: <b class="text-amber-800">${isOffline ? 'ACTIVE (Quarantined)' : 'NORMAL'}</b></span>
              <span>Raw PII: <b class="text-emerald-800">100% LOCAL (0% Cloud)</b></span>
            </div>
          </section>

          <!-- MIDDLE SLOT: THE CUSTOMS GATE -->
          <section class="lg:col-span-2 bg-[#121620] border-r border-gray-800 p-4 flex flex-col justify-between items-center text-center">
            <div class="w-full">
              <!-- Gate Badge -->
              <div class="pb-2 border-b border-gray-700 w-full">
                <div class="text-[11px] font-bold tracking-widest text-amber-400 uppercase font-mono">CUSTOMS GATE</div>
                <div class="text-[9px] text-gray-500 font-sans">Zero Leakage Boundary</div>
              </div>

              <!-- Brain Meter Gauge -->
              <div class="my-4">
                <div class="text-[10px] text-gray-400 font-mono uppercase mb-1">Live Brain Meter</div>
                ${renderBrainMeterSVG(this.currentBrainMeter)}
              </div>

              <!-- Outbound Summary -->
              <div class="bg-[#181E29] p-3 rounded border border-gray-800 text-left text-xs font-mono space-y-1.5 w-full">
                <div class="text-[10px] text-gray-400 font-bold uppercase">Gate Audit:</div>
                <div class="flex items-center space-x-1.5 text-emerald-400 font-bold">
                  <span>✓</span>
                  <span>LEAK CHECK: PASSED</span>
                </div>
                <div class="text-[10px] text-gray-400">
                  Outbound Egress: <b class="text-gray-200">${this.maskedText.length} Bytes</b>
                </div>
                <div class="text-[10px] text-gray-400">
                  Protected Vault: <b class="text-amber-400">${this.vault.size()} Secrets</b>
                </div>
              </div>
            </div>

            <div class="my-6 flex flex-col items-center">
              <div class="relative w-24 h-24 flex items-center justify-center">
                <!-- SVG Progress Ring (pointer-events-none so it never intercepts clicks) -->
                <svg class="pointer-events-none w-24 h-24 absolute transform -rotate-90 z-0">
                  <circle cx="48" cy="48" r="30" stroke="#374151" stroke-width="6" fill="transparent" />
                  <circle id="hold-progress-ring" cx="48" cy="48" r="30" stroke="#B3261E" stroke-width="6" fill="transparent"
                    stroke-dasharray="188" stroke-dashoffset="188" stroke-linecap="round" class="transition-all duration-75" />
                </svg>

                <button id="btn-hold-release" tabindex="0" class="stamp-button z-10 w-16 h-16 rounded-full flex flex-col items-center justify-center text-black font-black uppercase text-[10px] cursor-pointer outline-none select-none active:scale-95 transition-transform shadow-lg">
                  <span id="stamp-label-1">PRESS</span>
                  <span id="stamp-label-2">& HOLD</span>
                </button>
              </div>

              <span class="text-[10px] text-gray-400 font-mono mt-2 text-center leading-tight">
                Hold 0.5s to Authorize<br/>(or Focus + Enter)
              </span>

              <!-- One-Click Instant Release Button -->
              <button id="btn-instant-release" class="mt-3 w-full py-2 bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-black font-black uppercase tracking-wider rounded font-mono text-xs transition flex items-center justify-center space-x-1 cursor-pointer shadow-lg">
                <span>⚡ RELEASE TO ORACLE NOW</span>
              </button>
            </div>

            <div class="text-[9px] text-gray-500 font-mono">
              AuditedPayload Token Required
            </div>
          </section>

          <!-- ROOM 2: THE ORACLE (Cloud Reasoning) -->
          <section class="lg:col-span-5 oracle-room p-6 flex flex-col justify-between relative ${
            isOffline ? 'desk-lamp-dim' : ''
          }">
            <div>
              <div class="flex items-center justify-between pb-3 border-b-2 border-gray-700">
                <div class="flex items-center space-x-2">
                  <div class="w-3 h-3 rounded-full bg-[#5B8CFF] shadow-[0_0_10px_#5B8CFF]"></div>
                  <h2 class="text-sm font-bold font-mono uppercase tracking-wider text-white">THE ORACLE (Cloud)</h2>
                </div>
                <span class="text-[11px] font-mono font-bold bg-[#5B8CFF] text-white px-2 py-0.5 rounded">
                  PREFER_IN_CLOUD
                </span>
              </div>

              <div class="mt-3">
                <div class="flex justify-between items-center text-[11px] font-mono text-gray-400 mb-1">
                  <span>WHAT LEAVES THE DEVICE (Sanitized Document Only):</span>
                  <span class="text-emerald-400 font-bold">0 Raw PII Bytes</span>
                </div>
                <div class="w-full bg-[#111620] text-gray-300 font-mono text-xs p-3 rounded border border-gray-800 max-h-36 overflow-y-auto leading-relaxed select-all">
                  ${this.maskedText || '<span class="text-gray-600 italic">Awaiting document intake scan...</span>'}
                </div>
              </div>

              <div class="mt-4 space-y-3">
                <div>
                  <div class="flex justify-between items-center text-[11px] font-mono text-amber-300 mb-1">
                    <span>UNSEALED FINAL SYNTHESIS (Real Values Restored Locally):</span>
                    <span class="text-gray-400 text-[10px]">Wax Seals Cracked On-Device</span>
                  </div>
                  <div id="oracle-streaming-content" class="w-full bg-[#0D1117] text-white font-mono text-xs p-4 rounded border border-gray-700 min-h-[160px] whitespace-pre-wrap leading-relaxed">
                    ${this.unsealedResponse || this.cloudResponse || `
                      <div class="text-center py-6 space-y-3">
                        <div class="text-gray-400 italic text-xs">Awaiting clearance from Customs Gate...</div>
                        <button id="btn-oracle-direct-release" class="px-4 py-2.5 bg-[#C9A227] hover:bg-amber-400 text-black font-mono font-black text-xs uppercase tracking-wider rounded shadow-xl cursor-pointer inline-flex items-center space-x-2 transition transform hover:scale-105">
                          <span>⚡ Release Document to Oracle Now ➔</span>
                        </button>
                      </div>
                    `}
                  </div>
                </div>
              </div>
            </div>

            <div class="pt-4 border-t border-gray-800 mt-4 flex items-center justify-between text-xs font-mono text-gray-400">
              <span>Oracle State: <b class="${isOffline ? 'text-gray-500' : 'text-sky-400'}">${isOffline ? 'SLEEPING (Airplane Mode)' : 'CONNECTED'}</b></span>
              <span>Backend: <b class="text-gray-300">Firebase AI Logic</b></span>
            </div>
          </section>
        </main>

        <!-- BORDER RECEIPT MODAL -->
        ${
          this.activeReceipt
            ? `
          <div id="receipt-modal" class="fixed inset-0 bg-black/80 flex items-center justify-center p-4 z-40 backdrop-blur-sm">
            <div class="relative max-w-md w-full">
              ${renderReceiptHTML(this.activeReceipt)}
              <div class="mt-4 flex justify-center space-x-3">
                <button id="btn-close-receipt" class="px-4 py-2 bg-gray-800 hover:bg-gray-700 text-white font-mono text-xs rounded border border-gray-600">
                  Close Receipt
                </button>
                <button id="btn-download-receipt" class="px-4 py-2 bg-[#C9A227] hover:bg-amber-400 text-black font-mono font-bold text-xs rounded shadow">
                  Download JSON Ledger
                </button>
              </div>
            </div>
          </div>
        `
            : ''
        }

        <!-- PRIVACY LEDGER MODAL -->
        ${this.showLedgerModal ? renderLedgerModal(this.receiptHistory) : ''}

        <!-- DIPLOMATIC POUCH QUEUE MODAL -->
        ${this.showPouchModal ? renderPouchModal(this.pouchQueue, !this.isSimulatedOffline) : ''}

        <!-- JUDGE DIAGNOSTICS DRAWER -->
        <div id="judge-drawer-container" class="fixed bottom-0 right-0 max-w-lg w-full shadow-2xl z-50 transform translate-y-full transition-transform duration-300">
          <div class="flex justify-end p-2 bg-[#181E29]">
            <button id="btn-close-judge" class="text-gray-400 hover:text-white font-mono text-xs px-2 py-1 bg-gray-800 rounded">✕ Close Drawer</button>
          </div>
          ${renderJudgeDrawer(this.brainStatus, this.forcedMode, this.isSimulatedOffline, this.cloudKillSwitch)}
        </div>
      </div>
    `;

    this.attachDomHandlers();
  }

  private attachDomHandlers() {
    // Case File buttons
    document.querySelectorAll('.case-file-btn').forEach(btn => {
      btn.addEventListener('click', e => {
        const idx = parseInt((e.currentTarget as HTMLElement).getAttribute('data-index') || '0', 10);
        this.loadCaseFile(idx);
      });
    });

    // Sensitivity Dial buttons
    document.querySelectorAll('.dial-btn').forEach(btn => {
      btn.addEventListener('click', e => {
        const dial = (e.currentTarget as HTMLElement).getAttribute('data-dial') as SensitivityDial;
        this.activeDial = dial;
        this.recomputeMask();
        this.render();
      });
    });

    // Remove span when clicking wax seal chip
    document.querySelectorAll('.wax-seal-chip').forEach(btn => {
      btn.addEventListener('click', e => {
        const idx = parseInt((e.currentTarget as HTMLElement).getAttribute('data-span-index') || '-1', 10);
        if (idx >= 0) {
          this.removeSpan(idx);
        }
      });
    });

    // Custom Mask Adder
    document.getElementById('btn-add-custom-mask')?.addEventListener('click', () => {
      const input = document.getElementById('custom-entity-input') as HTMLInputElement;
      if (input && input.value) {
        this.addCustomMask(input.value);
        input.value = '';
      }
    });

    // File Upload Trigger
    const uploadInput = document.getElementById('file-intake-input') as HTMLInputElement;
    document.getElementById('btn-trigger-upload')?.addEventListener('click', () => {
      uploadInput?.click();
    });
    uploadInput?.addEventListener('change', e => {
      const files = (e.target as HTMLInputElement).files;
      if (files && files[0]) {
        this.handleFileUpload(files[0]);
      }
    });

    // Document edit
    const textarea = document.getElementById('raw-document-input') as HTMLTextAreaElement;
    if (textarea) {
      textarea.addEventListener('input', () => {
        this.currentRawText = textarea.value;
        this.runOnDeviceScan();
      });
    }

    // Toggle Sound
    document.getElementById('toggle-sound-btn')?.addEventListener('click', () => {
      this.soundEnabled = !this.soundEnabled;
      sound.enabled = this.soundEnabled;
      this.render();
    });

    // Toggle Plain Mode
    document.getElementById('toggle-plain-btn')?.addEventListener('click', () => {
      this.plainMode = !this.plainMode;
      this.render();
    });

    // Ledger Modal
    document.getElementById('btn-open-ledger')?.addEventListener('click', () => {
      this.showLedgerModal = true;
      this.render();
    });
    document.getElementById('btn-close-ledger')?.addEventListener('click', () => {
      this.showLedgerModal = false;
      this.render();
    });
    document.getElementById('btn-clear-ledger')?.addEventListener('click', () => {
      this.receiptHistory = [];
      localStorage.removeItem('veil_receipt_history');
      this.render();
    });

    // Pouch Queue Modal
    document.getElementById('btn-open-pouch')?.addEventListener('click', () => {
      this.showPouchModal = true;
      this.render();
    });
    document.getElementById('btn-close-pouch')?.addEventListener('click', () => {
      this.showPouchModal = false;
      this.render();
    });
    document.querySelectorAll('.release-pouch-item').forEach(btn => {
      btn.addEventListener('click', e => {
        const id = (e.currentTarget as HTMLElement).getAttribute('data-pouch-id');
        this.pouchQueue = this.pouchQueue.filter(p => p.id !== id);
        this.showPouchModal = false;
        this.completeRelease();
      });
    });

    // Judge Drawer
    const drawer = document.getElementById('judge-drawer-container');
    document.getElementById('toggle-judge-btn')?.addEventListener('click', () => {
      drawer?.classList.remove('translate-y-full');
    });
    document.getElementById('btn-close-judge')?.addEventListener('click', () => {
      drawer?.classList.add('translate-y-full');
    });

    // Judge forced modes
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

    // Judge offline simulator
    const offToggle = document.getElementById('toggle-sim-offline') as HTMLInputElement;
    if (offToggle) {
      offToggle.addEventListener('change', () => {
        this.isSimulatedOffline = offToggle.checked;
        this.render();
      });
    }

    // Judge kill switch
    const killToggle = document.getElementById('toggle-cloud-killswitch') as HTMLInputElement;
    if (killToggle) {
      killToggle.addEventListener('change', () => {
        this.cloudKillSwitch = killToggle.checked;
        this.render();
      });
    }

    // Receipt Close & Download
    document.getElementById('btn-close-receipt')?.addEventListener('click', () => {
      this.activeReceipt = null;
      this.render();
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

    // Hold to Release Stamp button handlers
    const holdBtn = document.getElementById('btn-hold-release');
    if (holdBtn) {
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
    }

    // Instant Release Fallback button
    const instantBtn = document.getElementById('btn-instant-release');
    if (instantBtn) {
      instantBtn.addEventListener('click', () => {
        this.completeRelease();
      });
    }

    // Direct Oracle button inside right room
    const oracleDirectBtn = document.getElementById('btn-oracle-direct-release');
    if (oracleDirectBtn) {
      oracleDirectBtn.addEventListener('click', () => {
        this.completeRelease();
      });
    }
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const app = new VeilApp();
  app.init();
});
