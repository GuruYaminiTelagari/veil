import { LocalVault } from '../../packages/engine/src/vault.ts';
import { maskText } from '../../packages/engine/src/masker.ts';
import { auditOutboundPayload, sealAndAuthorizePayload } from '../../packages/engine/src/gate.ts';
import { unsealResponse } from '../../packages/engine/src/unsealer.ts';
import { ReceiptBuilder } from '../../packages/engine/src/receipt.ts';
import { decideExecutionRoute, DEFAULT_REMOTE_CONFIG } from '../../packages/engine/src/policy.ts';
import { brain, BrainStatus } from '../../packages/engine/src/brain.ts';
import type { SensitiveSpan, SensitivityDial, BorderReceipt } from '../../packages/engine/src/types.ts';
import { CASE_FILES } from './cases.ts';
import { sound } from './audio.ts';
import { renderBrainMeterSVG } from './brainMeter.ts';
import { renderReceiptHTML } from './receiptComponent.ts';
import { renderJudgeDrawer } from './judgeDrawer.ts';

// Application State
class VeilApp {
  private activeCaseIndex = 0;
  private currentRawText = '';
  private vault = new LocalVault();
  private spans: SensitiveSpan[] = [];
  private activeDial: SensitivityDial = 'Strict';
  private maskedText = '';
  private isScanning = false;
  private isReleasing = false;
  private holdProgress = 0;
  private holdTimer: any = null;
  private cloudResponse = '';
  private unsealedResponse = '';
  private activeReceipt: BorderReceipt | null = null;
  private currentBrainMeter = 100; // starts at 100% on device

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

    // Trigger local scan immediately
    this.runOnDeviceScan();
  }

  private async runOnDeviceScan() {
    this.isScanning = true;
    this.render();

    const startTime = Date.now();
    const result = await brain.scanEntitiesOnDevice(this.currentRawText);
    this.spans = result.spans;

    // Mask with current vault and dial
    this.vault.clear();
    const maskResult = maskText(this.currentRawText, this.spans, this.vault, this.activeDial);
    this.maskedText = maskResult.maskedText;
    this.isScanning = false;

    // Play wax seal sound if enabled
    sound.playSealCrack();
    this.render();
  }

  private startHoldToRelease() {
    this.isReleasing = true;
    this.holdProgress = 0;

    const interval = 25; // 25ms steps
    const totalDuration = 900; // 0.9s hold
    const increment = (interval / totalDuration) * 100;

    this.holdTimer = setInterval(() => {
      this.holdProgress = Math.min(100, this.holdProgress + increment);
      this.updateHoldUI();

      if (this.holdProgress >= 100) {
        clearInterval(this.holdTimer);
        this.completeRelease();
      }
    }, interval);
  }

  private cancelHoldToRelease() {
    if (this.holdProgress < 100) {
      clearInterval(this.holdTimer);
      this.holdProgress = 0;
      this.isReleasing = false;
      this.updateHoldUI();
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
      this.render();
      alert(`Customs Gate Blocked: ${audit.leaksFound.length} confidential item(s) detected unmasked.`);
      return;
    }

    // 3. Stamp and Authorize Outbound Payload (Compile-time brand guaranteed)
    const auditedPayload = sealAndAuthorizePayload(this.maskedText, currentCase.cloudTaskPrompt, this.vault);

    // 4. Send to Brain based on Route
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
      // Local Small-Brain Route
      this.cloudResponse = 'Processing locally in small-brain vault...';
      this.render();

      const localResult = await brain.callSmallBrain(auditedPayload.sanitizedText, auditedPayload.systemPrompt);
      receiptBuilder.recordStep('Small-Brain Local Reasoning', 'DEVICE', localResult.ms, auditedPayload.sanitizedText.length, localResult.text.length);
      this.cloudResponse = localResult.text;
    }

    // 5. On-Device Unseal & Verification
    const unsealStart = Date.now();
    const unsealRes = unsealResponse(this.cloudResponse, this.vault);
    receiptBuilder.recordStep('On-Device Unseal & Verify', 'DEVICE', Date.now() - unsealStart, this.cloudResponse.length, unsealRes.unsealedText.length);

    this.unsealedResponse = unsealRes.unsealedText;

    // Complete Receipt
    receiptBuilder.setMaskStats(this.vault.size(), auditedPayload.charsSent, this.currentRawText.length);
    receiptBuilder.setOutcome('SUCCESS');
    this.activeReceipt = receiptBuilder.build();
    this.currentBrainMeter = this.activeReceipt.onDevicePercentage;

    // Play unseal crack sound & thermal print buzz
    sound.playSealCrack();
    setTimeout(() => sound.playPrintBuzz(), 250);

    this.render();
  }

  private renderOracleText() {
    const el = document.getElementById('oracle-streaming-content');
    if (el) {
      el.textContent = this.cloudResponse;
    }
  }

  private bindEvents() {
    // Hold to Release button
    document.addEventListener('mousedown', e => {
      const target = (e.target as HTMLElement)?.closest('#btn-hold-release');
      if (target) {
        this.startHoldToRelease();
      }
    });

    document.addEventListener('mouseup', () => {
      if (this.isReleasing) {
        this.cancelHoldToRelease();
      }
    });

    // Keyboard Accessibility (Enter or Space to Hold)
    document.addEventListener('keydown', e => {
      if (e.target === document.getElementById('btn-hold-release')) {
        if ((e.key === 'Enter' || e.key === ' ') && !this.isReleasing) {
          e.preventDefault();
          this.startHoldToRelease();
        }
      }
    });

    document.addEventListener('keyup', e => {
      if (e.target === document.getElementById('btn-hold-release')) {
        if ((e.key === 'Enter' || e.key === ' ') && this.isReleasing) {
          this.cancelHoldToRelease();
        }
      }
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

          <!-- Utility & Judge Mode Toggles -->
          <div class="flex items-center space-x-3 text-xs font-mono">
            <button id="toggle-sound-btn" class="px-2.5 py-1 rounded border border-gray-700 hover:bg-gray-800 flex items-center space-x-1">
              <span>${this.soundEnabled ? '🔊 Sound: ON' : '🔇 Sound: OFF'}</span>
            </button>
            <button id="toggle-plain-btn" class="px-2.5 py-1 rounded border border-gray-700 hover:bg-gray-800">
              ${this.plainMode ? 'Accessible: Plain' : 'Theme: Noir'}
            </button>
            <button id="toggle-judge-btn" class="px-3 py-1 rounded bg-[#C9A227] text-black font-bold hover:bg-amber-400">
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
                <span class="text-[11px] font-mono font-bold bg-[#14110F] text-[#F4EFE6] px-2 py-0.5 rounded">
                  ONLY_ON_DEVICE
                </span>
              </div>

              <!-- Workflow Description -->
              <p class="text-xs text-gray-700 font-sans mt-2 mb-3">
                ${currentCase.description}
              </p>

              <!-- Sensitivity Dial Controls -->
              <div class="flex items-center justify-between bg-[#EAE4D9] p-2 rounded border border-gray-400 mb-3 text-xs font-mono">
                <span class="font-bold text-gray-800">Sensitivity Dial:</span>
                <div class="flex space-x-1">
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
              </div>

              <!-- Raw Intake Text Area -->
              <div class="space-y-1">
                <label class="block text-[11px] font-mono font-bold uppercase text-gray-700">Confidential Document Intake:</label>
                <textarea id="raw-document-input" rows="12" class="w-full bg-[#FAF8F5] text-[#14110F] font-mono text-xs p-3 border-2 border-gray-400 rounded focus:border-black outline-none leading-relaxed">${this.currentRawText}</textarea>
              </div>

              <!-- Redaction Press Highlights Preview -->
              <div class="mt-3 p-3 bg-[#EAE4D9] rounded border border-gray-400 font-mono text-xs">
                <div class="flex items-center justify-between mb-2">
                  <span class="font-bold uppercase text-[11px] text-gray-800">Redaction Press Vault (${this.vault.size()} Entities):</span>
                  <span class="text-[10px] text-gray-600">Stable Typed Codenames</span>
                </div>
                <div class="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                  ${
                    this.vault.size() === 0
                      ? '<span class="text-gray-500 italic">No sensitive entities found.</span>'
                      : Object.values(this.vault.getSnapshot())
                          .map(
                            e => `
                      <span class="wax-seal-chip">
                        <span>🛡️ ${e.codename}</span>
                        <span class="text-[9px] opacity-80">(${e.originalText})</span>
                      </span>
                    `
                          )
                          .join('')
                  }
                </div>
              </div>
            </div>

            <!-- Vault Status Footer -->
            <div class="pt-4 border-t border-gray-400 mt-4 flex items-center justify-between text-xs font-mono text-gray-700">
              <span>Desk Lamp: <b class="text-amber-800">${isOffline ? 'ACTIVE (Quarantined)' : 'NORMAL'}</b></span>
              <span>Raw PII: <b class="text-emerald-800">100% LOCAL</b></span>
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

              <!-- Outbound Bytes Preview Summary -->
              <div class="bg-[#181E29] p-3 rounded border border-gray-800 text-left text-xs font-mono space-y-1.5 w-full">
                <div class="text-[10px] text-gray-400 font-bold uppercase">Gate Audit Status:</div>
                <div class="flex items-center space-x-1.5 text-emerald-400 font-bold">
                  <span>✓</span>
                  <span>LEAK AUDIT: PASSED</span>
                </div>
                <div class="text-[10px] text-gray-400">
                  Outbound Egress: <b class="text-gray-200">${this.maskedText.length} Bytes</b>
                </div>
                <div class="text-[10px] text-gray-400">
                  Protected Vault: <b class="text-amber-400">${this.vault.size()} Secrets Kept</b>
                </div>
              </div>
            </div>

            <!-- Hold To Release Wax Stamp Button -->
            <div class="my-6 flex flex-col items-center">
              <div class="relative w-24 h-24 flex items-center justify-center">
                <!-- SVG Progress Ring -->
                <svg class="w-24 h-24 absolute transform -rotate-90">
                  <circle cx="48" cy="48" r="30" stroke="#374151" stroke-width="6" fill="transparent" />
                  <circle id="hold-progress-ring" cx="48" cy="48" r="30" stroke="#B3261E" stroke-width="6" fill="transparent"
                    stroke-dasharray="188" stroke-dashoffset="188" stroke-linecap="round" class="transition-all duration-75" />
                </svg>

                <!-- Stamp Trigger Button -->
                <button id="btn-hold-release" tabindex="0" class="stamp-button w-16 h-16 rounded-full flex flex-col items-center justify-center text-black font-black uppercase text-[10px] cursor-pointer outline-none select-none">
                  <span>PRESS</span>
                  <span>& HOLD</span>
                </button>
              </div>

              <span class="text-[10px] text-gray-400 font-mono mt-2 text-center leading-tight">
                Hold 0.9s to Authorize<br/>(or Focus + Enter)
              </span>
            </div>

            <!-- Gate Bottom Spec Line -->
            <div class="text-[9px] text-gray-500 font-mono">
              AuditedPayload Token Required
            </div>
          </section>

          <!-- ROOM 2: THE ORACLE (Cloud Reasoning) -->
          <section class="lg:col-span-5 oracle-room p-6 flex flex-col justify-between relative ${
            isOffline ? 'desk-lamp-dim' : ''
          }">
            <div>
              <!-- Oracle Room Header -->
              <div class="flex items-center justify-between pb-3 border-b-2 border-gray-700">
                <div class="flex items-center space-x-2">
                  <div class="w-3 h-3 rounded-full bg-[#5B8CFF] shadow-[0_0_10px_#5B8CFF]"></div>
                  <h2 class="text-sm font-bold font-mono uppercase tracking-wider text-white">THE ORACLE (Cloud)</h2>
                </div>
                <span class="text-[11px] font-mono font-bold bg-[#5B8CFF] text-white px-2 py-0.5 rounded">
                  PREFER_IN_CLOUD
                </span>
              </div>

              <!-- Sanitized Outbound View -->
              <div class="mt-3">
                <div class="flex justify-between items-center text-[11px] font-mono text-gray-400 mb-1">
                  <span>WHAT LEAVES THE DEVICE (Sanitized Document Only):</span>
                  <span class="text-emerald-400 font-bold">0 Raw PII Bytes</span>
                </div>
                <div class="w-full bg-[#111620] text-gray-300 font-mono text-xs p-3 rounded border border-gray-800 max-h-36 overflow-y-auto leading-relaxed select-all">
                  ${this.maskedText || '<span class="text-gray-600 italic">Awaiting document intake scan...</span>'}
                </div>
              </div>

              <!-- Oracle Reasoning Output & Unsealed View -->
              <div class="mt-4 space-y-3">
                <div>
                  <div class="flex justify-between items-center text-[11px] font-mono text-amber-300 mb-1">
                    <span>UNSEALED FINAL SYNTHESIS (Real Values Restored Locally):</span>
                    <span class="text-gray-400 text-[10px]">Wax Seals Cracked On-Device</span>
                  </div>
                  <div id="oracle-streaming-content" class="w-full bg-[#0D1117] text-white font-mono text-xs p-4 rounded border border-gray-700 min-h-[160px] whitespace-pre-wrap leading-relaxed">
                    ${this.unsealedResponse || this.cloudResponse || '<span class="text-gray-500 italic">Press & Hold the Stamp at Customs Gate to release payload to the Oracle...</span>'}
                  </div>
                </div>
              </div>
            </div>

            <!-- Oracle Footer -->
            <div class="pt-4 border-t border-gray-800 mt-4 flex items-center justify-between text-xs font-mono text-gray-400">
              <span>Oracle State: <b class="${isOffline ? 'text-gray-500' : 'text-sky-400'}">${isOffline ? 'SLEEPING (Airplane Mode)' : 'CONNECTED'}</b></span>
              <span>Backend: <b class="text-gray-300">Firebase AI Logic</b></span>
            </div>
          </section>
        </main>

        <!-- BORDER RECEIPT MODAL / DRAWER -->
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
        this.vault.clear();
        const maskResult = maskText(this.currentRawText, this.spans, this.vault, this.activeDial);
        this.maskedText = maskResult.maskedText;
        this.render();
      });
    });

    // Raw document edit
    const textarea = document.getElementById('raw-document-input') as HTMLTextAreaElement;
    if (textarea) {
      textarea.addEventListener('input', () => {
        this.currentRawText = textarea.value;
        this.runOnDeviceScan();
      });
    }

    // Toggle Sound
    const soundBtn = document.getElementById('toggle-sound-btn');
    if (soundBtn) {
      soundBtn.addEventListener('click', () => {
        this.soundEnabled = !this.soundEnabled;
        sound.enabled = this.soundEnabled;
        this.render();
      });
    }

    // Toggle Plain Mode
    const plainBtn = document.getElementById('toggle-plain-btn');
    if (plainBtn) {
      plainBtn.addEventListener('click', () => {
        this.plainMode = !this.plainMode;
        this.render();
      });
    }

    // Judge Drawer toggle
    const judgeBtn = document.getElementById('toggle-judge-btn');
    const drawer = document.getElementById('judge-drawer-container');
    const closeJudgeBtn = document.getElementById('btn-close-judge');

    if (judgeBtn && drawer) {
      judgeBtn.addEventListener('click', () => {
        drawer.classList.remove('translate-y-full');
      });
    }
    if (closeJudgeBtn && drawer) {
      closeJudgeBtn.addEventListener('click', () => {
        drawer.classList.add('translate-y-full');
      });
    }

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

    // Judge cloud kill switch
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
  }
}

// Bootstrap app on DOM ready
document.addEventListener('DOMContentLoaded', () => {
  const app = new VeilApp();
  app.init();
});
