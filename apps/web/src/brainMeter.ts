export function renderBrainMeterSVG(onDevicePct: number): string {
  const clamped = Math.max(0, Math.min(100, onDevicePct));
  // Angle: 0% is 180 deg (left), 100% is 0 deg (right)
  const angle = 180 - (clamped / 100) * 180;
  const rad = (angle * Math.PI) / 180;

  // Arc path constants
  const cx = 100;
  const cy = 90;
  const r = 70;

  // Needle tip coordinates
  const needleLength = 58;
  const nx = cx + needleLength * Math.cos(rad);
  const ny = cy - needleLength * Math.sin(rad);

  return `
    <svg viewBox="0 0 200 120" class="w-48 h-28 mx-auto" role="img" aria-label="Brain Meter: ${clamped}% On-Device">
      <!-- Background track -->
      <path d="M 30 90 A 70 70 0 0 1 170 90" fill="none" stroke="#2D3748" stroke-width="14" stroke-linecap="round" />
      
      <!-- Oracle Cloud Arc (Blue, Left side) -->
      <path d="M 30 90 A 70 70 0 0 1 100 20" fill="none" stroke="#5B8CFF" stroke-width="14" stroke-dasharray="110" stroke-dashoffset="0" />
      
      <!-- Vault On-Device Arc (Brass, Right side) -->
      <path d="M 100 20 A 70 70 0 0 1 170 90" fill="none" stroke="#C9A227" stroke-width="14" stroke-dasharray="110" stroke-dashoffset="0" />
      
      <!-- Needle Pivot -->
      <circle cx="${cx}" cy="${cy}" r="7" fill="#F4EFE6" stroke="#14110F" stroke-width="2" />
      
      <!-- Needle Line -->
      <line x1="${cx}" y1="${cy}" x2="${nx}" y2="${ny}" stroke="#B3261E" stroke-width="3.5" stroke-linecap="round" />
      
      <!-- Percentage Text -->
      <text x="${cx}" y="${cy + 22}" text-anchor="middle" font-family="'IBM Plex Mono', monospace" font-size="12" font-weight="bold" fill="#F4EFE6">
        ${clamped}% ON-DEVICE
      </text>
    </svg>
  `;
}
