import type { BorderReceipt } from '../../../packages/engine/src/types.ts';

export function renderReceiptHTML(receipt: BorderReceipt): string {
  const dateStr = new Date(receipt.ts).toISOString().replace('T', ' ').substring(0, 19);

  const deviceSteps = receipt.steps.filter((s: any) => s.brain === 'DEVICE').length;
  const totalSteps = receipt.steps.length;

  const stepsRows = receipt.steps
    .map(
      (s: any) => `
    <div class="flex justify-between items-center py-1.5 border-b border-dashed border-gray-300 text-xs font-mono">
      <div class="flex items-center space-x-2 min-w-0">
        <span class="px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${
          s.brain === 'DEVICE' ? 'bg-amber-100 text-amber-900' : 'bg-blue-100 text-blue-900'
        }">${s.brain}</span>
        <div class="flex flex-col min-w-0">
          <span class="font-bold text-[11px] truncate max-w-[210px] text-gray-900" title="${s.name}">${s.name}</span>
          ${
            s.engine && s.engine !== s.name
              ? `<span class="text-[9px] text-gray-500 truncate max-w-[210px]">${s.engine}${s.inferenceMode ? ` · ${s.inferenceMode}` : ''}</span>`
              : (s.inferenceMode ? `<span class="text-[9px] text-gray-500 truncate max-w-[210px]">${s.inferenceMode}</span>` : '')
          }
        </div>
      </div>
      <div class="text-right font-mono shrink-0 pl-2">
        <span class="font-bold text-gray-800">${s.ms < 1 ? '<1ms' : `${s.ms}ms`}</span>
      </div>
    </div>
  `
    )
    .join('');

  return `
    <div class="receipt-ticket bg-[#FAF8F5] text-[#14110F] p-5 shadow-2xl rounded-sm max-w-sm mx-auto font-mono text-xs border border-gray-300 relative">
      <!-- Perforated top teeth -->
      <div class="perforated-edge-top"></div>

      <!-- Header -->
      <div class="text-center pb-3 border-b border-black">
        <div class="text-base font-black tracking-widest uppercase">BORDER RECEIPT</div>
        <div class="text-[10px] text-gray-600 font-sans tracking-tight">Veil Customs Authority</div>
        <div class="text-[10px] text-gray-500 mt-1">${dateStr} UTC</div>
        <div class="text-[9px] text-gray-400">ID: ${receipt.id}</div>
      </div>

      <!-- Brain Split Badge (3-Way Compute Figure) -->
      <div class="my-3 py-2 px-3 bg-[#EAE4D9] rounded text-xs border border-gray-300">
        <div class="font-bold flex justify-between items-center text-gray-800 mb-1.5">
          <span>COMPUTE SPLIT:</span>
          <span class="text-[#B3261E] font-black">${receipt.onDevicePercentage}% ON-DEVICE (${deviceSteps} of ${totalSteps} steps)</span>
        </div>
        <div class="grid grid-cols-3 gap-1 text-center font-mono text-[10px]">
          <div class="bg-amber-100/90 p-1 rounded border border-amber-300">
            <div class="text-amber-900 font-bold">${receipt.computeSplit?.onDeviceModel ?? 0}%</div>
            <div class="text-amber-800 text-[8px] uppercase tracking-tight">On-Device Model</div>
          </div>
          <div class="bg-gray-100 p-1 rounded border border-gray-300">
            <div class="text-gray-900 font-bold">${receipt.computeSplit?.localRules ?? 100}%</div>
            <div class="text-gray-700 text-[8px] uppercase tracking-tight">Local Rules</div>
          </div>
          <div class="bg-blue-100/90 p-1 rounded border border-blue-300">
            <div class="text-blue-900 font-bold">${receipt.computeSplit?.cloud ?? 0}%</div>
            <div class="text-blue-800 text-[8px] uppercase tracking-tight">Cloud</div>
          </div>
        </div>
      </div>

      <!-- Steps Ledger -->
      <div class="py-2">
        <div class="text-[10px] uppercase font-bold text-gray-500 mb-1">Execution Steps Ledger:</div>
        ${stepsRows}
      </div>

      <!-- Summary Metrics -->
      <div class="py-2 mt-2 border-t border-black space-y-1 text-xs">
        <div class="flex justify-between">
          <span class="text-gray-600">Protected in Vault:</span>
          <span class="font-bold text-emerald-700">${receipt.maskedCount} secrets, ${receipt.occurrencesCount || receipt.maskedCount} occurrences</span>
        </div>
        <div class="flex justify-between">
          <span class="text-gray-600">Outbound Payload:</span>
          <span class="font-bold">${receipt.charsSent} B</span>
        </div>
        <div class="flex justify-between">
          <span class="text-gray-600">Customs Route:</span>
          <span class="font-bold">${receipt.route === 'MAP_REDUCE' ? 'Map-Reduce' : 'Hybrid'}</span>
        </div>
        <div class="flex justify-between">
          <span class="text-gray-600">Gate Audit Outcome:</span>
          <span class="font-bold ${receipt.outcome === 'SUCCESS' ? 'text-emerald-700' : 'text-[#B3261E]'}">${receipt.outcome}</span>
        </div>
        ${receipt.approvedTokens && receipt.approvedTokens.length > 0 ? `
        <div class="flex justify-between items-start text-amber-900 bg-amber-50 p-1.5 rounded border border-amber-200 mt-1">
          <span class="text-amber-800 font-bold">Approved by You:</span>
          <span class="font-mono text-right max-w-[140px] truncate" title="${receipt.approvedTokens.join(', ')}">${receipt.approvedTokens.join(', ')}</span>
        </div>
        ` : ''}
      </div>

      <!-- Closing Motto Line -->
      <div class="mt-4 pt-3 border-t-2 border-dashed border-gray-400 text-center">
        <div class="font-serif italic text-sm text-[#14110F] font-bold">
          "${receipt.closingLine}"
        </div>
        <div class="text-[9px] text-gray-500 mt-2 font-mono">
          Routed through Firebase AI Logic · Built for #BuildHybridAI 2026
        </div>
      </div>

      <!-- Barcode simulation -->
      <div class="mt-4 pt-2 text-center text-xs tracking-widest select-none opacity-70 font-mono">
        ||| | |||| | |||||| || | |||| ||| ||||
      </div>

      <!-- Perforated bottom teeth -->
      <div class="perforated-edge-bottom"></div>
    </div>
  `;
}
