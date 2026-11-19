import type { BrainStatus } from '../../packages/engine/src/brain.ts';

export function renderJudgeDrawer(
  status: BrainStatus,
  forcedMode: 'NORMAL' | 'FORCE_DEVICE' | 'FORCE_CLOUD',
  isSimulatedOffline: boolean,
  cloudKillSwitch: boolean
): string {
  return `
    <div id="judge-drawer-content" class="p-6 bg-[#181E29] text-[#EAE4D9] font-mono text-xs space-y-6">
      <div class="flex items-center justify-between pb-3 border-b border-gray-700">
        <div class="flex items-center space-x-2">
          <span class="inline-block w-3 h-3 rounded-full bg-emerald-500 animate-pulse"></span>
          <h2 class="text-sm font-bold tracking-wider text-amber-400 uppercase">#BuildHybridAI Judge Diagnostics</h2>
        </div>
        <span class="text-[10px] bg-slate-800 px-2 py-0.5 rounded text-gray-400">Section 3.9 Spec</span>
      </div>

      <!-- Environment & On-Device Status -->
      <div class="grid grid-cols-2 gap-3 bg-[#111620] p-4 rounded border border-gray-800">
        <div>
          <span class="text-gray-400 block text-[10px]">CHROME VERSION:</span>
          <span class="font-bold text-white text-xs">${status.chromeVersion}</span>
        </div>
        <div>
          <span class="text-gray-400 block text-[10px]">ON-DEVICE NANO MODEL:</span>
          <span class="font-bold ${status.onDeviceAvailable ? 'text-emerald-400' : 'text-amber-400'}">
            ${status.onDeviceAvailable ? 'ACTIVE (Readily Available)' : 'RULES FALLBACK (Prompt API in setup)'}
          </span>
        </div>
        <div>
          <span class="text-gray-400 block text-[10px]">FIREBASE AI LOGIC:</span>
          <span class="font-bold text-sky-400">READY (brain.ts)</span>
        </div>
        <div>
          <span class="text-gray-400 block text-[10px]">APP CHECK STATUS:</span>
          <span class="font-bold text-emerald-400">DEBUG TOKEN ACTIVE</span>
        </div>
      </div>

      <!-- Live Controls for Judges -->
      <div class="space-y-3 bg-[#111620] p-4 rounded border border-gray-800">
        <div class="text-[11px] font-bold text-amber-300 uppercase tracking-wide">Judge Forced Inference Overrides</div>
        
        <div class="flex space-x-2">
          <button id="btn-force-normal" class="px-3 py-1.5 rounded text-xs font-bold transition ${
            forcedMode === 'NORMAL' ? 'bg-[#C9A227] text-black shadow-md' : 'bg-slate-700 text-gray-300'
          }">
            Hybrid Optimal (Default)
          </button>
          <button id="btn-force-device" class="px-3 py-1.5 rounded text-xs font-bold transition ${
            forcedMode === 'FORCE_DEVICE' ? 'bg-[#C9A227] text-black shadow-md' : 'bg-slate-700 text-gray-300'
          }">
            Force Device Only
          </button>
          <button id="btn-force-cloud" class="px-3 py-1.5 rounded text-xs font-bold transition ${
            forcedMode === 'FORCE_CLOUD' ? 'bg-[#5B8CFF] text-white shadow-md' : 'bg-slate-700 text-gray-300'
          }">
            Force Cloud Only
          </button>
        </div>

        <div class="flex items-center justify-between pt-2 border-t border-gray-800">
          <label class="flex items-center space-x-2 cursor-pointer">
            <input type="checkbox" id="toggle-sim-offline" ${isSimulatedOffline ? 'checked' : ''} class="w-4 h-4 rounded text-amber-500">
            <span class="text-xs text-gray-200">Simulate Offline Mode (Airplane Mode Test)</span>
          </label>
        </div>

        <div class="flex items-center justify-between">
          <label class="flex items-center space-x-2 cursor-pointer">
            <input type="checkbox" id="toggle-cloud-killswitch" ${cloudKillSwitch ? 'checked' : ''} class="w-4 h-4 rounded text-rose-500">
            <span class="text-xs text-gray-200">Remote Config Kill Switch (<code class="text-rose-400">cloud_enabled</code>)</span>
          </label>
        </div>
      </div>

      <!-- 5-Line Setup Guide for Judges -->
      <div class="bg-[#0D1117] p-4 rounded border border-amber-900/60">
        <div class="text-[11px] font-bold text-amber-400 uppercase mb-2">5-Line Chrome On-Device Setup Guide:</div>
        <ol class="list-decimal list-inside space-y-1 text-[11px] text-gray-300 font-sans leading-relaxed">
          <li>Install Chrome Dev / Canary (version 128+) or latest Chrome desktop.</li>
          <li>Navigate to <code class="bg-gray-800 px-1 py-0.5 rounded text-amber-300">chrome://flags/#prompt-api-for-gemini-nano</code> and set to <b>Enabled</b>.</li>
          <li>Navigate to <code class="bg-gray-800 px-1 py-0.5 rounded text-amber-300">chrome://flags/#optimization-guide-on-device-model</code> and set to <b>Enabled BypassPerfRequirement</b>.</li>
          <li>Relaunch Chrome, go to <code class="bg-gray-800 px-1 py-0.5 rounded text-amber-300">chrome://components</code>, and click <b>Check for update</b> on <i>Optimization Guide On Device Model</i>.</li>
          <li>Reload this page. The diagnostics indicator above will turn to <b class="text-emerald-400">ACTIVE</b>!</li>
        </ol>
      </div>
    </div>
  `;
}
