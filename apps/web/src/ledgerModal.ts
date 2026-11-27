import type { BorderReceipt } from '../../../packages/engine/src/types.ts';

export function renderLedgerModal(receipts: BorderReceipt[]): string {
  const totalRuns = receipts.length;
  let totalMasked = 0;
  let totalCharsKept = 0;
  let totalDeviceSteps = 0;
  let totalSteps = 0;

  for (const r of receipts) {
    totalMasked += r.maskedCount || 0;
    totalCharsKept += r.charsKeptPrivate || 0;
    for (const s of r.steps) {
      totalSteps++;
      if (s.brain === 'DEVICE') totalDeviceSteps++;
    }
  }

  const overallDevicePct = totalSteps > 0 ? Math.round((totalDeviceSteps / totalSteps) * 100) : 100;

  const rows = receipts.slice(0, 20).map(r => `
    <tr class="border-b border-gray-800 hover:bg-slate-800/40 font-mono text-xs">
      <td class="py-2.5 px-3 text-gray-400">${new Date(r.ts).toLocaleTimeString()}</td>
      <td class="py-2.5 px-3 font-bold text-amber-300 uppercase">${r.caseFile}</td>
      <td class="py-2.5 px-3">
        <span class="px-2 py-0.5 rounded text-[10px] font-bold ${
          r.outcome === 'SUCCESS' ? 'bg-emerald-900/60 text-emerald-300 border border-emerald-700' : 'bg-rose-900/60 text-rose-300'
        }">${r.outcome}</span>
      </td>
      <td class="py-2.5 px-3 text-emerald-400 font-bold">${r.onDevicePercentage}%</td>
      <td class="py-2.5 px-3 text-gray-300">${r.maskedCount} items</td>
      <td class="py-2.5 px-3 text-right">
        <button class="ledger-view-rcpt text-sky-400 hover:text-sky-300 hover:underline text-[11px] font-bold cursor-pointer" data-rcpt-id="${r.id}">View Ticket</button>
      </td>
    </tr>
  `).join('');

  return `
    <div id="ledger-modal-overlay" class="fixed inset-0 bg-black/85 flex items-center justify-center p-4 z-50 backdrop-blur-md">
      <div class="bg-[#121620] border border-gray-700 rounded-lg max-w-3xl w-full p-6 text-gray-200 shadow-2xl space-y-6 max-h-[90vh] flex flex-col">
        <!-- Header -->
        <div class="flex items-center justify-between pb-3 border-b border-gray-800">
          <div class="flex items-center space-x-3">
            <span class="text-xl">📜</span>
            <div>
              <h2 class="text-base font-bold text-amber-400 uppercase tracking-wider font-mono">Veil Privacy Ledger & Audit Archive</h2>
              <p class="text-xs text-gray-400 font-sans">Strictly zero document text or secrets are retained. Metadata only.</p>
            </div>
          </div>
          <button id="btn-close-ledger" class="text-gray-400 hover:text-white font-mono text-sm px-2.5 py-1 bg-gray-800 hover:bg-gray-700 rounded cursor-pointer transition" title="Close Ledger">✕</button>
        </div>

        <!-- Aggregate Brain Meter Totals -->
        <div class="grid grid-cols-2 md:grid-cols-4 gap-3 bg-[#181E29] p-4 rounded border border-gray-800 font-mono text-center">
          <div class="p-2 border-r border-gray-800">
            <span class="text-[10px] text-gray-400 uppercase block">Total Executions</span>
            <span class="text-xl font-black text-white">${totalRuns}</span>
          </div>
          <div class="p-2 border-r border-gray-800">
            <span class="text-[10px] text-gray-400 uppercase block">On-Device Share</span>
            <span class="text-xl font-black text-emerald-400">${overallDevicePct}%</span>
          </div>
          <div class="p-2 border-r border-gray-800">
            <span class="text-[10px] text-gray-400 uppercase block">Secrets Masked</span>
            <span class="text-xl font-black text-amber-400">${totalMasked}</span>
          </div>
          <div class="p-2">
            <span class="text-[10px] text-gray-400 uppercase block">Private Bytes Saved</span>
            <span class="text-xl font-black text-sky-400">${(totalCharsKept / 1024).toFixed(1)} KB</span>
          </div>
        </div>

        <!-- Receipts History Table -->
        <div class="flex-1 overflow-y-auto border border-gray-800 rounded bg-[#0E121A]">
          ${receipts.length === 0 ? `
            <div class="p-8 text-center text-gray-500 font-mono text-xs">
              No historical receipts found in local storage. Complete a document run to generate an audit ticket.
            </div>
          ` : `
            <table class="w-full text-left border-collapse">
              <thead>
                <tr class="border-b border-gray-800 text-[10px] uppercase text-gray-400 font-mono bg-[#181E29]">
                  <th class="py-2 px-3">Time</th>
                  <th class="py-2 px-3">Case</th>
                  <th class="py-2 px-3">Gate Outcome</th>
                  <th class="py-2 px-3">Local Ratio</th>
                  <th class="py-2 px-3">Masked</th>
                  <th class="py-2 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                ${rows}
              </tbody>
            </table>
          `}
        </div>

        <!-- Footer -->
        <div class="flex justify-between items-center pt-3 border-t border-gray-800 text-xs font-mono">
          <div class="flex items-center space-x-3">
            <button id="btn-sync-firestore" class="px-3 py-1 bg-sky-950/80 hover:bg-sky-900 border border-sky-500/60 rounded text-sky-300 font-bold transition flex items-center space-x-1 cursor-pointer">
              <span>☁️ Sync to Cloud Firestore</span>
            </button>
            <span id="firestore-sync-status" class="text-gray-400 text-[11px]">Firestore Invariant: Whitelisted schema only.</span>
          </div>
          <div class="flex items-center space-x-3">
            <button id="btn-clear-ledger" class="text-rose-400 hover:text-rose-300 hover:underline text-[11px] cursor-pointer">Clear Local History</button>
            <button id="btn-close-ledger-footer" class="px-3 py-1 bg-gray-800 hover:bg-gray-700 text-gray-200 rounded font-mono text-xs cursor-pointer transition">Close</button>
          </div>
        </div>
      </div>
    </div>
  `;
}
