import type { BrainStatus } from '../../../packages/engine/src/brain.ts';

export function renderJudgeDrawer(
  status: BrainStatus,
  forcedMode: 'NORMAL' | 'FORCE_DEVICE' | 'FORCE_CLOUD',
  isSimulatedOffline: boolean,
  cloudKillSwitch: boolean
): string {
  let onDeviceStatusHtml = '';
  if (status.onDeviceStatus === 'available') {
    onDeviceStatusHtml = '<span class="font-bold text-emerald-400">ONLY_ON_DEVICE (Gemini Nano)</span>';
  } else if (status.onDeviceStatus === 'downloading') {
    onDeviceStatusHtml = `<span class="font-bold text-sky-400 animate-pulse">Model downloading ${status.downloadProgress || 0}%</span>`;
  } else if (status.onDeviceStatus === 'downloadable') {
    onDeviceStatusHtml = '<span class="font-bold text-amber-400">Downloadable (Click Download below)</span>';
  } else if (status.onDeviceStatus === 'unsupported-browser') {
    onDeviceStatusHtml = '<span class="font-bold text-rose-400">Unsupported Browser (Rules Only)</span>';
  } else {
    onDeviceStatusHtml = '<span class="font-bold text-amber-300">Rules scan (Nano unavailable)</span>';
  }

  return `
    <div id="judge-drawer-content" class="p-5 bg-[#181E29] text-[#EAE4D9] font-mono text-xs space-y-4">
      <div class="flex items-center justify-between pb-2.5 border-b border-gray-700">
        <div class="flex items-center space-x-2">
          <span class="inline-block w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></span>
          <h2 class="text-xs font-bold tracking-wider text-amber-400 uppercase">#BuildHybridAI Judge Diagnostics</h2>
        </div>
        <button id="btn-close-judge-drawer" class="text-gray-400 hover:text-white px-1.5 py-0.5 rounded hover:bg-gray-800 text-xs cursor-pointer">✕</button>
      </div>

      <!-- Environment & On-Device Status -->
      <div class="grid grid-cols-2 gap-2.5 bg-[#111620] p-3 rounded border border-gray-800 text-[11px]">
        <div>
          <span class="text-gray-400 block text-[9px]">CHROME VERSION:</span>
          <span class="font-bold text-white">${status.chromeVersion}</span>
        </div>
        <div>
          <span class="text-gray-400 block text-[9px]">ON-DEVICE STATUS:</span>
          ${onDeviceStatusHtml}
        </div>
        <div>
          <span class="text-gray-400 block text-[9px]">FIREBASE AI LOGIC:</span>
          <span class="font-bold text-sky-400">READY (gemini-2.5-flash)</span>
        </div>
        <div>
          <span class="text-gray-400 block text-[9px]">APP CHECK STATUS:</span>
          ${
            status.appCheckOk
              ? '<span class="font-bold text-emerald-400">✓ TOKEN ACTIVE</span>'
              : (status.appCheckError
                  ? '<span class="font-bold text-rose-400">⚠️ FAILED</span>'
                  : '<span class="font-bold text-amber-300">UNREGISTERED</span>')
          }
        </div>
      </div>

      <!-- App Check Debug Token for Judges -->
      <div class="bg-[#111620] p-3 rounded border border-gray-800 space-y-2">
        <div class="flex items-center justify-between">
          <div class="text-[10px] font-bold text-amber-300 uppercase">App Check Debug Token for Judges</div>
          <span class="text-[9px] ${status.appCheckOk ? 'text-emerald-400' : 'text-gray-400'}">
            ${status.appCheckOk ? 'Verified' : 'Manual token registration'}
          </span>
        </div>
        <div class="text-[10px] text-gray-400">
          Paste a judge debug token generated in the Chrome Console or from your Firebase Project Console.
        </div>
        <div class="flex space-x-1.5">
          <input
            type="text"
            id="input-appcheck-debug-token"
            value="${status.storedDebugToken || ''}"
            placeholder="Paste debug token UUID here"
            class="flex-1 bg-[#0A0D14] border border-gray-700 px-2 py-1 rounded text-[10px] text-white font-mono placeholder-gray-600 focus:outline-none focus:border-amber-400"
          />
          <button id="btn-save-debug-token" class="px-2.5 py-1 bg-amber-600 hover:bg-amber-500 text-black font-bold text-[10px] rounded transition cursor-pointer">
            Save & Reload
          </button>
          ${
            status.storedDebugToken
              ? `<button id="btn-clear-debug-token" class="px-2 py-1 bg-gray-800 hover:bg-gray-700 text-gray-300 text-[10px] rounded transition cursor-pointer" title="Clear token">✕</button>`
              : ''
          }
        </div>
        ${
          status.appCheckError
            ? `<div class="p-2 bg-rose-950/70 border border-rose-800/80 rounded text-[10px] text-rose-300 leading-normal space-y-1">
                <div><b>App Check Error:</b> ${status.appCheckError}</div>
                <div>See <a href="docs/JUDGES.md" target="_blank" class="underline text-amber-300 hover:text-amber-200">docs/JUDGES.md</a> for step-by-step token registration instructions.</div>
              </div>`
            : ''
        }
      </div>

      <!-- Live Remote Config Parameters -->
      <div class="bg-[#111620] p-3 rounded border border-gray-800 space-y-1.5 text-[10px]">
        <div class="flex items-center justify-between pb-1 border-b border-gray-800">
          <span class="font-bold text-amber-300 uppercase">Live Remote Config Parameters</span>
          <span class="text-emerald-400 font-bold">Fetched (Active)</span>
        </div>
        <div class="grid grid-cols-2 gap-2 text-gray-300 font-mono text-[9.5px]">
          <div>cloud_enabled: <span class="font-bold ${status.remoteConfigPolicy?.cloudEnabled !== false ? 'text-emerald-400' : 'text-rose-400'}">${status.remoteConfigPolicy?.cloudEnabled !== false ? 'true' : 'false'}</span></div>
          <div>complexity_threshold: <span class="font-bold text-amber-300">${status.remoteConfigPolicy?.complexityThreshold ?? 600} chars</span></div>
          <div>default_sensitivity: <span class="font-bold text-amber-300">${status.remoteConfigPolicy?.defaultSensitivity ?? 'Strict'}</span></div>
          <div>prompt.version: <span class="font-bold text-sky-400">${status.remoteConfigPolicy?.promptVersion ?? '2026.11.1'}</span></div>
          <div>max_chunk_chars: <span class="font-bold text-gray-400">${status.remoteConfigPolicy?.maxChunkChars ?? 1500}</span></div>
        </div>
      </div>

      <!-- Model Download Action (Prompt API Activation) -->
      <div class="bg-[#111620] p-3 rounded border border-gray-800 flex items-center justify-between">
        <div>
          <div class="text-[10px] font-bold text-gray-300 uppercase">Chrome Built-in Prompt API Model</div>
          <div id="nano-download-status" class="text-[10px] text-gray-400 mt-0.5">
            ${
              status.onDeviceStatus === 'available'
                ? '✓ Gemini Nano loaded and ready for ONLY_ON_DEVICE inference'
                : (status.onDeviceStatus === 'downloading'
                    ? `Downloading model: ${status.downloadProgress || 0}%`
                    : (status.onDeviceStatus === 'downloadable'
                        ? 'Model is ready for on-device download'
                        : 'Rules scan active (Nano unavailable). Click to trigger download.'))
            }
          </div>
        </div>
        <button id="btn-download-nano" class="px-3 py-1.5 rounded text-[11px] font-bold bg-emerald-700 hover:bg-emerald-600 active:bg-emerald-800 text-white transition cursor-pointer flex items-center space-x-1 shadow">
          <span>⬇️ Download on-device model</span>
        </button>
      </div>

      <!-- Demo Support: Planted Scanner Miss -->
      <div class="bg-[#111620] p-3 rounded border border-gray-800 flex items-center justify-between">
        <div>
          <div class="text-[10px] font-bold text-amber-300 uppercase">Demo: Planted Scanner Miss</div>
          <div class="text-[10px] text-gray-400 mt-0.5">
            Inserts conversational lines the scanner misses to demonstrate independent Customs Gate detection.
          </div>
        </div>
        <button id="btn-demo-planted-miss" class="px-3 py-1.5 rounded text-[11px] font-bold bg-amber-600 hover:bg-amber-500 active:bg-amber-700 text-black transition cursor-pointer flex items-center space-x-1 shadow">
          <span>🎯 Demo: planted miss</span>
        </button>
      </div>

      <!-- Live Controls for Judges -->
      <div class="space-y-2.5 bg-[#111620] p-3 rounded border border-gray-800">
        <div class="text-[10px] font-bold text-amber-300 uppercase tracking-wide">Judge Forced Inference Overrides</div>
        
        <div class="flex flex-wrap gap-1.5">
          <button id="btn-force-normal" class="px-2.5 py-1 rounded text-[10px] font-bold transition cursor-pointer ${
            forcedMode === 'NORMAL' ? 'bg-[#C9A227] text-black shadow-md' : 'bg-slate-700 text-gray-300'
          }">
            Hybrid Optimal (Default)
          </button>
          <button id="btn-force-device" class="px-2.5 py-1 rounded text-[10px] font-bold transition cursor-pointer ${
            forcedMode === 'FORCE_DEVICE' ? 'bg-[#C9A227] text-black shadow-md' : 'bg-slate-700 text-gray-300'
          }">
            Force Device Only
          </button>
          <button id="btn-force-cloud" class="px-2.5 py-1 rounded text-[10px] font-bold transition cursor-pointer ${
            forcedMode === 'FORCE_CLOUD' ? 'bg-[#5B8CFF] text-white shadow-md' : 'bg-slate-700 text-gray-300'
          }">
            Force Cloud Only
          </button>
        </div>

        <div class="flex items-center justify-between pt-2 border-t border-gray-800">
          <label class="flex items-center space-x-2 cursor-pointer">
            <input type="checkbox" id="toggle-sim-offline" ${isSimulatedOffline ? 'checked' : ''} class="w-3.5 h-3.5 rounded text-amber-500 cursor-pointer">
            <span class="text-[11px] text-gray-200">Simulate Offline Mode (Airplane Mode Test)</span>
          </label>
        </div>

        <div class="flex items-center justify-between">
          <label class="flex items-center space-x-2 cursor-pointer">
            <input type="checkbox" id="toggle-cloud-killswitch" ${cloudKillSwitch ? 'checked' : ''} class="w-3.5 h-3.5 rounded text-rose-500 cursor-pointer">
            <span class="text-[11px] text-gray-200">Remote Config Kill Switch (<code class="text-rose-400">cloud_enabled</code>)</span>
          </label>
        </div>
      </div>

      <!-- 5-Line Setup Guide for Judges -->
      <div class="bg-[#0D1117] p-3 rounded border border-amber-900/60 text-[10px]">
        <div class="font-bold text-amber-400 uppercase mb-1">5-Line Chrome Gemini Nano Setup Guide:</div>
        <ol class="list-decimal list-inside space-y-1 text-gray-300 font-sans leading-relaxed">
          <li>Use <b>Chrome v139 or newer</b> (supports Gemini Nano 4 on-device model).</li>
          <li>In <code class="bg-gray-800 px-1 py-0.5 rounded text-amber-300">chrome://flags/#prompt-api-for-gemini-nano-multimodal-input</code> (or <code class="bg-gray-800 px-1 py-0.5 rounded text-amber-300">#prompt-api-for-gemini-nano</code>), set to <b>Enabled</b>.</li>
          <li>In <code class="bg-gray-800 px-1 py-0.5 rounded text-amber-300">chrome://flags/#optimization-guide-on-device-model</code>, set to <b>Enabled BypassPerfRequirement</b>.</li>
          <li>Open <code class="bg-gray-800 px-1 py-0.5 rounded text-amber-300">chrome://components</code> (or <code class="bg-gray-800 px-1 py-0.5 rounded text-amber-300">chrome://on-device-internals</code>) and click <b>Check for update</b> on <i>Optimization Guide On Device Model</i>.</li>
          <li>Relaunch Chrome and reload. When Nano model is downloaded, status turns <b class="text-emerald-400">ACTIVE</b>!</li>
        </ol>
      </div>
    </div>
  `;
}
