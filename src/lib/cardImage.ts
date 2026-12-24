import { escapeHtml } from './sanitize';
import { CLASS_LABELS, GATE_KEYS, GATE_LABELS, STATE_LABELS, type Card } from './types';
import { deriveClass } from './derive';

const STATE_FILL: Record<string, string> = { open: '#2f8f74', ajar: '#e0a52c', closed: '#d4492c', unassessed: '#8a93a3' };

function wrap(text: string, max: number, lines: number): string[] {
  const words = text.split(/\s+/);
  const out: string[] = [];
  let cur = '';
  for (const w of words) {
    if ((cur + ' ' + w).trim().length > max) { out.push(cur.trim()); cur = w; } else cur += ` ${w}`;
    if (out.length === lines) break;
  }
  if (out.length < lines && cur.trim()) out.push(cur.trim());
  if (out.length === lines && words.join(' ').length > out.join(' ').length) out[lines - 1] = `${out[lines - 1].replace(/[.,;:]?$/, '')}…`;
  return out;
}

/** A 1200×630 share image of a GateCard, as SVG text (rasterised in the browser). */
export function cardImageSvg(card: Card): string {
  const cls = deriveClass(card.gates);
  const title = wrap(card.title, 26, 2);
  const tag = wrap(card.tagline, 56, 2);
  const gates = GATE_KEYS.map((k, i) => {
    const x = 80 + i * 175;
    const s = card.gates[k].state;
    return `<g transform="translate(${x} 430)"><rect width="150" height="96" rx="12" fill="#ffffff" stroke="#d3dbe4"/><rect x="18" y="16" width="36" height="46" rx="3" fill="${STATE_FILL[s]}"/><text x="66" y="38" font-size="20" font-weight="700" fill="#1d2433">${escapeHtml(k === 'cost' ? 'Cost' : k === 'ethics' ? 'Ethics' : GATE_LABELS[k])}</text><text x="66" y="62" font-size="18" fill="#4a5568">${STATE_LABELS[s]}</text></g>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
<rect width="1200" height="630" fill="#eef2f5"/>
<rect x="40" y="40" width="1120" height="550" rx="28" fill="#fbfcfd" stroke="#c9d3de"/>
<text x="80" y="104" font-family="Segoe UI, Helvetica, Arial, sans-serif" font-size="24" fill="#3b4a6b" font-weight="700">GateCard</text>
<text x="1120" y="104" text-anchor="end" font-family="Segoe UI, Helvetica, Arial, sans-serif" font-size="22" fill="#4a5568">${escapeHtml(card.status === 'editorial-demo' ? 'Editorial demo' : card.status === 'draft' ? 'Draft, not reviewed' : 'Community card')}</text>
${title.map((l, i) => `<text x="80" y="${190 + i * 70}" font-family="Georgia, 'Times New Roman', serif" font-size="64" fill="#1d2433">${escapeHtml(l)}</text>`).join('')}
${tag.map((l, i) => `<text x="80" y="${190 + title.length * 70 + 10 + i * 34}" font-family="Segoe UI, Helvetica, Arial, sans-serif" font-size="26" fill="#4a5568">${escapeHtml(l)}</text>`).join('')}
<g font-family="Segoe UI, Helvetica, Arial, sans-serif">${gates}</g>
<text x="80" y="566" font-family="Segoe UI, Helvetica, Arial, sans-serif" font-size="24" font-weight="700" fill="#1d2433">Verdict: ${escapeHtml(CLASS_LABELS[cls])}</text>
<text x="1120" y="566" text-anchor="end" font-family="Segoe UI, Helvetica, Arial, sans-serif" font-size="20" fill="#4a5568">CC BY-SA 4.0</text>
</svg>`;
}

export async function svgToPng(svg: string, w: number, h: number): Promise<Blob> {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    img.decoding = 'async';
    await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error('decode')); img.src = url; });
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.getContext('2d')!.drawImage(img, 0, 0, w, h);
    return await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('encode'))), 'image/png'));
  } finally {
    URL.revokeObjectURL(url);
  }
}
