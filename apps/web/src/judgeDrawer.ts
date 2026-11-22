import type { BrainStatus } from '../../packages/engine/src/brain.ts';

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
          <span class="font-bold text-sky-400">READY (brain.ts)</span>
        </div>
        <div>
          <span class="text-gray-400 block text-[9px]">APP CHECK STATUS:</span>
          <span class="font-bold text-emerald-400">DEBUG TOKEN ACTIVE</span>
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
