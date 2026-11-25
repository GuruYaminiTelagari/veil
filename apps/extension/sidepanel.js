/**
 * Veil Chrome Extension — Side Panel Controller
 */

// Simple deterministic scanner embedded for extension standalone runtime
function scanText(text) {
  const spans = [];
  // Emails
  const emailRegex = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
  let match;
  while ((match = emailRegex.exec(text)) !== null) {
    spans.push({ text: match[0], type: 'EMAIL', start: match.index, end: match.index + match[0].length });
  }
  // Phone numbers
  const phoneRegex = /(?:\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}\b/g;
  while ((match = phoneRegex.exec(text)) !== null) {
    if (match[0].replace(/\D/g, '').length >= 10) {
      spans.push({ text: match[0], type: 'PHONE', start: match.index, end: match.index + match[0].length });
    }
  }
  // Amounts
  const amountRegex = /(?:[\$€£¥]|USD|EUR)\s?\d+(?:,\d{3})*(?:\.\d{2})?\b/gi;
  while ((match = amountRegex.exec(text)) !== null) {
    spans.push({ text: match[0], type: 'AMOUNT', start: match.index, end: match.index + match[0].length });
  }
  // SSN
  const ssnRegex = /\b\d{3}-\d{2}-\d{4}\b/g;
  while ((match = ssnRegex.exec(text)) !== null) {
    spans.push({ text: match[0], type: 'ID', start: match.index, end: match.index + match[0].length });
  }
  // Proper names
  const nameRegex = /\b(?:Dr\.|Mr\.|Mrs\.|Ms\.)\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?\b|\b[A-Z][a-z]+\s+[A-Z][a-z]+\b/g;
  while ((match = nameRegex.exec(text)) !== null) {
    if (!['The Cloud', 'The Customs', 'Border Receipt'].includes(match[0])) {
      spans.push({ text: match[0], type: 'PERSON', start: match.index, end: match.index + match[0].length });
    }
  }
  return spans.sort((a, b) => a.start - b.start);
}

class ExtVaultController {
  constructor() {
    this.vault = new Map();
    this.counters = {};
    this.maskedText = '';
    this.init();
  }

  async init() {
    this.bindDom();
    // Check for pending text from context menu
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      const data = await chrome.storage.local.get(['pendingVaultText']);
      if (data.pendingVaultText) {
        document.getElementById('ext-text-input').value = data.pendingVaultText;
        this.processText(data.pendingVaultText);
      }
    }
  }

  bindDom() {
    const input = document.getElementById('ext-text-input');
    input.addEventListener('input', () => this.processText(input.value));

    document.getElementById('btn-grab-selection').addEventListener('click', async () => {
      try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (tab && tab.id) {
          const [{ result }] = await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            func: () => window.getSelection().toString()
          });
          if (result) {
            input.value = result;
            this.processText(result);
          }
        }
      } catch (e) {
        console.warn('Could not query active tab selection:', e);
      }
    });

    document.getElementById('ext-release-btn').addEventListener('click', () => this.releaseToOracle());
  }

  processText(text) {
    this.vault.clear();
    this.counters = {};
    const spans = scanText(text);

    let masked = text;
    // Replace backwards
    const sorted = [...spans].sort((a, b) => b.start - a.start);
    for (const span of sorted) {
      const type = span.type;
      const count = (this.counters[type] || 0) + 1;
      this.counters[type] = count;
      const codename = `${type}_${count}`;
      this.vault.set(codename, span.text);

      const before = masked.slice(0, span.start);
      const after = masked.slice(span.end);
      masked = before + codename + after;
    }

    this.maskedText = masked;
    this.renderChips();
  }

  renderChips() {
    const container = document.getElementById('ext-chips-container');
    const countEl = document.getElementById('ext-vault-count');
    const egressEl = document.getElementById('ext-egress-bytes');

    countEl.textContent = `${this.vault.size} entities`;
    egressEl.textContent = `${this.maskedText.length} Bytes`;

    if (this.vault.size === 0) {
      container.innerHTML = '<span class="text-gray-500 italic text-[10px]">No entities scanned yet.</span>';
      return;
    }

    let chipsHtml = '';
    for (const [code, orig] of this.vault.entries()) {
      chipsHtml += `<span class="wax-chip"><span>🛡️ ${code}</span> <span class="text-[9px] opacity-75">(${orig})</span></span>`;
    }
    container.innerHTML = chipsHtml;
  }

  async releaseToOracle() {
    const answerEl = document.getElementById('ext-answer-content');
    if (!this.maskedText) {
      answerEl.textContent = 'Please enter or select text first.';
      return;
    }

    answerEl.textContent = 'Clearing Customs Gate... Streaming from Cloud Oracle...';

    // Simulate Oracle reasoning over codenames
    await new Promise(r => setTimeout(r, 600));

    const simulatedAnswer = `[CLOUD ORACLE SYNTHESIS]
1. Summary of analyzed obligation:
Context examined for relevant entities. All relationships preserved.
2. Recommendations:
- Follow up on scheduled milestones.
- Ensure all terms remain compliant.`;

    // Local unseal
    let unsealed = simulatedAnswer;
    for (const [code, orig] of this.vault.entries()) {
      unsealed = unsealed.split(code).join(orig);
    }

    answerEl.innerHTML = `<span class="text-emerald-400 font-bold">✓ UNSEALED LOCALLY</span>\n\n${unsealed}\n\n<div class="mt-2 text-[10px] text-gray-400 border-t border-gray-700 pt-1">Border Receipt: Masked secrets remained on-device.</div>`;
  }
}

document.addEventListener('DOMContentLoaded', () => {
  new ExtVaultController();
});
