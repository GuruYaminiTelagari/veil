export interface PouchItem {
  id: string;
  timestamp: number;
  caseTitle: string;
  maskedText: string;
  prompt: string;
}

export function renderPouchModal(pouchItems: PouchItem[], isOnline: boolean): string {
  const itemsHtml = pouchItems.map(item => `
    <div class="p-4 bg-[#181E29] rounded border border-amber-900/40 font-mono text-xs space-y-2">
      <div class="flex items-center justify-between">
        <div class="flex items-center space-x-2">
          <span class="text-amber-400">👝</span>
          <span class="font-bold text-amber-300 uppercase">${item.caseTitle}</span>
        </div>
        <span class="text-[10px] text-gray-400">${new Date(item.timestamp).toLocaleTimeString()}</span>
      </div>
      
      <div class="text-[11px] text-gray-300 bg-[#0E121A] p-2 rounded max-h-20 overflow-y-auto leading-relaxed border border-gray-800">
        ${item.maskedText.slice(0, 200)}...
      </div>

      <div class="flex justify-between items-center pt-2 border-t border-gray-800 text-[10px]">
        <span class="text-gray-400">Status: <b class="text-amber-400">SEALED IN DIPLOMATIC POUCH</b></span>
        <button class="release-pouch-item px-3 py-1 bg-[#C9A227] hover:bg-amber-400 text-black font-bold rounded" data-pouch-id="${item.id}" ${!isOnline ? 'disabled title="Connect to network first"' : ''}>
          ${isOnline ? 'Confirm & Release at Gate' : 'Waiting for Connection'}
        </button>
      </div>
    </div>
  `).join('');

  return `
    <div id="pouch-modal-overlay" class="fixed inset-0 bg-black/85 flex items-center justify-center p-4 z-50 backdrop-blur-md">
      <div class="bg-[#121620] border border-gray-700 rounded-lg max-w-2xl w-full p-6 text-gray-200 shadow-2xl space-y-6 max-h-[85vh] flex flex-col">
        <!-- Header -->
        <div class="flex items-center justify-between pb-3 border-b border-gray-800">
          <div class="flex items-center space-x-3">
            <span class="text-2xl">👝</span>
            <div>
              <h2 class="text-base font-bold text-amber-400 uppercase tracking-wider font-mono">The Diplomatic Pouch Queue</h2>
              <p class="text-xs text-gray-400 font-sans">Heavy tasks queued while offline or under Remote Config cloud kill switches.</p>
            </div>
          </div>
          <button id="btn-close-pouch" class="text-gray-400 hover:text-white font-mono text-sm px-2 py-1 bg-gray-800 rounded">✕</button>
        </div>

        <!-- Online / Offline Banner -->
        <div class="p-3 rounded text-xs font-mono flex items-center justify-between ${
          isOnline ? 'bg-emerald-950/60 border border-emerald-700 text-emerald-300' : 'bg-amber-950/60 border border-amber-700 text-amber-300'
        }">
          <div class="flex items-center space-x-2">
            <span class="w-2.5 h-2.5 rounded-full ${isOnline ? 'bg-emerald-400 animate-pulse' : 'bg-amber-500'}"></span>
            <span>Network Gateway: <b>${isOnline ? 'ONLINE (Ready for Customs Release)' : 'OFFLINE (Quarantined in Pouch)'}</b></span>
          </div>
          <span class="text-[10px] opacity-75">${pouchItems.length} queued package(s)</span>
        </div>

        <!-- Items Container -->
        <div class="flex-1 overflow-y-auto space-y-3">
          ${pouchItems.length === 0 ? `
            <div class="p-8 text-center text-gray-500 font-mono text-xs">
              The Pouch Queue is empty. No tasks currently pending reconnection.
            </div>
          ` : itemsHtml}
        </div>

        <!-- Footer -->
        <div class="flex justify-between items-center pt-3 border-t border-gray-800 text-xs font-mono">
          <span class="text-gray-500">Security Rule: Queued tasks must be re-confirmed by user before Gate release.</span>
        </div>
      </div>
    </div>
  `;
}
