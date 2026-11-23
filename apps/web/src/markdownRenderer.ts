import type { UnsealResult } from '../../../packages/engine/src/types.ts';

/**
 * Escapes unsafe HTML characters to prevent XSS attacks while permitting
 * safe rendering of formatted content.
 */
export function sanitizeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface MedicalLabNeedAttention {
  test: string;
  value: string;
  range: string;
  explanation: string;
}

export interface MedicalLabStructure {
  needsAttention: MedicalLabNeedAttention[];
  normal: string[];
  questionsForDoctor: string[];
  safetyNote: string;
}

/**
 * Renders structured medical lab results as clean, accessible visual cards.
 */
export function renderMedicalLabCards(data: MedicalLabStructure): string {
  const needsAttention = Array.isArray(data.needsAttention) ? data.needsAttention : [];
  const normal = Array.isArray(data.normal) ? data.normal : [];
  const questions = Array.isArray(data.questionsForDoctor) ? data.questionsForDoctor : [];
  const safetyNote = data.safetyNote || 'This summary is for informational purposes only and is not a medical diagnosis.';

  return `
    <div class="space-y-3 font-sans">
      <!-- 1. CLINICAL SAFETY DISCLAIMER (NOT A DIAGNOSIS) -->
      <div class="p-3 bg-[#1F170E] border-2 border-amber-500/80 rounded-lg text-amber-200 text-xs shadow-md">
        <div class="flex items-center space-x-2 font-bold text-amber-400 mb-1 text-[11px] uppercase tracking-wide">
          <span class="text-base">⚠️</span>
          <span>Important Clinical Safety Notice</span>
        </div>
        <p class="text-[11px] text-amber-100/90 leading-relaxed font-sans">
          ${sanitizeHtml(safetyNote)}
        </p>
      </div>

      <!-- 2. LAB FINDINGS NEEDING ATTENTION -->
      <div class="space-y-2">
        <div class="flex items-center justify-between border-b border-rose-900/60 pb-1">
          <div class="text-[11px] font-bold uppercase tracking-wider text-rose-400 flex items-center space-x-1.5 font-mono">
            <span>🚨</span>
            <span>Indicators Needing Attention (${needsAttention.length})</span>
          </div>
          <span class="text-[9px] text-gray-400 font-mono">Prioritize with Attending Physician</span>
        </div>

        <div class="grid grid-cols-1 gap-2">
          ${needsAttention.map(item => `
            <div class="p-2.5 bg-[#171113] border border-rose-800/70 rounded-lg space-y-1 shadow">
              <div class="flex items-center justify-between">
                <span class="font-bold text-white text-xs">${sanitizeHtml(item.test)}</span>
                <span class="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-rose-950 text-rose-300 border border-rose-700">
                  ${sanitizeHtml(item.value)} [ELEVATED]
                </span>
              </div>
              <div class="text-[10px] text-gray-400 font-mono">
                Standard Range: <span class="text-gray-300">${sanitizeHtml(item.range)}</span>
              </div>
              <p class="text-[11px] text-gray-200 font-sans leading-relaxed pt-0.5">
                ${sanitizeHtml(item.explanation)}
              </p>
            </div>
          `).join('')}
        </div>
      </div>

      <!-- 3. NORMAL FINDINGS -->
      <div class="space-y-1.5">
        <div class="flex items-center justify-between border-b border-emerald-900/60 pb-1">
          <div class="text-[11px] font-bold uppercase tracking-wider text-emerald-400 flex items-center space-x-1.5 font-mono">
            <span>✓</span>
            <span>Normal & Reassuring Markers (${normal.length})</span>
          </div>
          <span class="text-[9px] text-emerald-500/80 font-mono">Within standard thresholds</span>
        </div>

        <div class="flex flex-wrap gap-1.5 pt-1">
          ${normal.map(n => `
            <span class="px-2 py-1 rounded bg-[#0D1814] border border-emerald-800/80 text-[10px] text-emerald-200 font-mono">
              ✓ ${sanitizeHtml(n)}
            </span>
          `).join('')}
        </div>
      </div>

      <!-- 4. QUESTIONS FOR YOUR PHYSICIAN -->
      <div class="space-y-1.5">
        <div class="flex items-center justify-between border-b border-sky-900/60 pb-1">
          <div class="text-[11px] font-bold uppercase tracking-wider text-sky-400 flex items-center space-x-1.5 font-mono">
            <span>💬</span>
            <span>Prepared Questions for Your Doctor (${questions.length})</span>
          </div>
          <span class="text-[9px] text-sky-400/80 font-mono">Take to your next visit</span>
        </div>

        <div class="space-y-1 pt-0.5">
          ${questions.map((q, idx) => `
            <div class="p-2 bg-[#0E1522] border border-sky-800/60 rounded text-[11px] text-gray-200 font-sans flex items-start space-x-2">
              <span class="font-mono font-bold text-sky-400 shrink-0">${idx + 1}.</span>
              <span class="leading-relaxed">${sanitizeHtml(q)}</span>
            </div>
          `).join('')}
        </div>
      </div>
    </div>
  `;
}

/**
 * Safely parses and renders Markdown text with styled headings, bold text,
 * lists, code blocks, and blockquotes.
 */
export function renderSafeMarkdown(markdown: string): string {
  const lines = markdown.split('\n');
  const htmlParts: string[] = [];
  let inUl = false;
  let inOl = false;

  const closeLists = () => {
    if (inUl) {
      htmlParts.push('</ul>');
      inUl = false;
    }
    if (inOl) {
      htmlParts.push('</ol>');
      inOl = false;
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const line = rawLine.trim();

    if (!line) {
      closeLists();
      continue;
    }

    // Headings
    if (line.startsWith('#### ')) {
      closeLists();
      const content = formatInlineMarkdown(line.slice(5));
      htmlParts.push(`<h4 class="text-xs font-bold font-mono text-gray-200 mt-2 mb-1 uppercase tracking-wide">${content}</h4>`);
      continue;
    }
    if (line.startsWith('### ')) {
      closeLists();
      const content = formatInlineMarkdown(line.slice(4));
      htmlParts.push(`<h3 class="text-xs font-bold font-serif text-amber-300 mt-3 mb-1 border-b border-gray-700/60 pb-1 tracking-wide">${content}</h3>`);
      continue;
    }
    if (line.startsWith('## ')) {
      closeLists();
      const content = formatInlineMarkdown(line.slice(3));
      htmlParts.push(`<h2 class="text-sm font-bold font-serif text-amber-400 mt-3.5 mb-1.5 border-b border-gray-700 pb-1">${content}</h2>`);
      continue;
    }
    if (line.startsWith('# ')) {
      closeLists();
      const content = formatInlineMarkdown(line.slice(2));
      htmlParts.push(`<h1 class="text-base font-black font-serif text-amber-400 mt-4 mb-2">${content}</h1>`);
      continue;
    }

    // Unordered lists (- or *)
    if (/^[-*]\s+/.test(line)) {
      if (inOl) {
        htmlParts.push('</ol>');
        inOl = false;
      }
      if (!inUl) {
        htmlParts.push('<ul class="space-y-1 my-1.5 list-disc list-inside text-gray-200 text-xs font-sans">');
        inUl = true;
      }
      const itemText = line.replace(/^[-*]\s+/, '');
      htmlParts.push(`<li>${formatInlineMarkdown(itemText)}</li>`);
      continue;
    }

    // Ordered lists (1. 2.)
    if (/^\d+\.\s+/.test(line)) {
      if (inUl) {
        htmlParts.push('</ul>');
        inUl = false;
      }
      if (!inOl) {
        htmlParts.push('<ol class="space-y-1 my-1.5 list-decimal list-inside text-gray-200 text-xs font-sans">');
        inOl = true;
      }
      const itemText = line.replace(/^\d+\.\s+/, '');
      htmlParts.push(`<li>${formatInlineMarkdown(itemText)}</li>`);
      continue;
    }

    // Blockquote
    if (line.startsWith('>')) {
      closeLists();
      const quoteText = line.replace(/^>\s*/, '');
      htmlParts.push(`<blockquote class="border-l-2 border-amber-500/80 pl-2.5 my-2 text-gray-300 italic text-xs font-sans">${formatInlineMarkdown(quoteText)}</blockquote>`);
      continue;
    }

    // Normal paragraph
    closeLists();
    htmlParts.push(`<p class="text-xs text-gray-200 font-sans my-1 leading-relaxed">${formatInlineMarkdown(line)}</p>`);
  }

  closeLists();
  return htmlParts.join('\n');
}

/**
 * Formats inline Markdown features (bold, italics, code) with sanitization.
 */
function formatInlineMarkdown(text: string): string {
  // First sanitize raw text to prevent XSS
  let formatted = sanitizeHtml(text);

  // Bold: **text**
  formatted = formatted.replace(/\*\*(.+?)\*\*/g, '<strong class="text-amber-200 font-bold">$1</strong>');

  // Italics: *text* (excluding already formatted bold)
  formatted = formatted.replace(/(?<!\*)\*(?!\*)([^*]+?)(?<!\*)\*(?!\*)/g, '<em class="text-gray-300 italic">$1</em>');

  // Inline code: `code`
  formatted = formatted.replace(/`([^`]+)`/g, '<code class="bg-[#181E29] border border-gray-700 px-1 py-0.5 rounded text-[11px] text-amber-300 font-mono">$1</code>');

  return formatted;
}

/**
 * Master unsealed output renderer:
 * 1. Checks for and renders generic stand-in warnings.
 * 2. Parses and renders structured JSON cards if available.
 * 3. Falls back to sanitized Markdown with styled headings.
 */
export function renderUnsealedOutput(
  rawText: string,
  caseId: string,
  unsealResult?: UnsealResult | null
): string {
  if (!rawText || !rawText.trim()) {
    return '<span class="text-gray-500 italic">No output received.</span>';
  }

  let htmlPrefix = '';

  // For 'Ask anything' case file, render answer directly as clean markdown (never lab cards)
  if (caseId === 'ask_anything') {
    return htmlPrefix + renderSafeMarkdown(rawText);
  }

  // Generic stand-in warning banner
  if (unsealResult?.hasGenericStandIns) {
    const standIns = unsealResult.genericStandInsFound.join(', ');
    htmlPrefix = `
      <div class="mb-3 p-2.5 bg-amber-950/90 border-2 border-amber-500 rounded-lg text-amber-200 font-mono text-xs space-y-1 shadow">
        <div class="flex items-center space-x-1.5 font-bold text-amber-400">
          <span class="text-base">⚠️</span>
          <span>Model Generic Stand-in Warning</span>
        </div>
        <div class="text-[11px] text-gray-300 font-sans leading-relaxed">
          The cloud response contains generic stand-in token(s) <span class="bg-amber-400 text-black px-1 rounded font-bold">${sanitizeHtml(standIns)}</span> instead of reproducing exact placeholder codenames. Codenames should be faithfully preserved by the model.
        </div>
      </div>
    `;
  }

  // Attempt to parse structured JSON (for Medical Lab Translator or any structured response)
  const trimmed = rawText.trim();
  let jsonString = '';
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    jsonString = trimmed;
  } else {
    // Check if JSON is enclosed in markdown codeblock ```json ... ```
    const match = trimmed.match(/```(?:json)?\s*(\{[\s\S]*?\})\s*```/);
    if (match) {
      jsonString = match[1];
    }
  }

  if (jsonString) {
    try {
      const parsed = JSON.parse(jsonString);
      if (parsed && (parsed.needsAttention || parsed.normal || parsed.questionsForDoctor || parsed.safetyNote)) {
        return htmlPrefix + renderMedicalLabCards(parsed);
      }
    } catch {
      try {
        // Repair any unescaped newlines inside string literals (e.g. from multi-line unsealed organization headers)
        const repaired = jsonString.replace(/"([^"\\]*(?:\\.[^"\\]*)*)"/g, (_, inner) => {
          return '"' + inner.replace(/\r?\n/g, ' ') + '"';
        });
        const parsed = JSON.parse(repaired);
        if (parsed && (parsed.needsAttention || parsed.normal || parsed.questionsForDoctor || parsed.safetyNote)) {
          return htmlPrefix + renderMedicalLabCards(parsed);
        }
      } catch {
        // JSON parse error handled below
      }
    }
  }

  // If this is an offline rules summary or flagged as offline fallback, render directly without clinical card parsing notice
  if (trimmed.startsWith('### 📋 Rules-Based Offline Summary') || unsealResult?.isOfflineRulesFallback) {
    return htmlPrefix + renderSafeMarkdown(rawText);
  }

  // If this was expected to be a medical lab response, render an honest fallback notice instead of raw JSON
  if (caseId === 'medical' || rawText.includes('needsAttention') || rawText.includes('safetyNote')) {
    return htmlPrefix + `
      <div class="p-3 bg-amber-950/40 border border-amber-800/80 rounded text-amber-200 text-xs space-y-2 font-sans">
        <div class="font-bold flex items-center space-x-1.5 text-amber-300">
          <span>⚠️</span>
          <span>Structured Clinical Card Parsing Notice</span>
        </div>
        <div class="text-[11px] text-gray-300 leading-relaxed">
          The model output did not parse as structured laboratory cards. Displaying sanitized narrative summary:
        </div>
        <div class="p-2.5 bg-[#121620] rounded border border-gray-800 font-mono text-[11px] text-gray-200 whitespace-pre-wrap leading-relaxed">
          ${renderSafeMarkdown(rawText)}
        </div>
      </div>
    `;
  }

  // Render with styled sanitized Markdown
  return htmlPrefix + renderSafeMarkdown(rawText);
}
