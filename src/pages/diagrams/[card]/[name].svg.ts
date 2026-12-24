import type { APIRoute, GetStaticPaths } from 'astro';
import { diagramSvg, getCards } from '../../../lib/cards';

// Reviewed editorial SVGs (diagrams, art patterns, hero illustrations) as
// standalone files, so remixes, local previews and CSS backgrounds can show
// them safely through <img> or url() (never inline for untrusted contexts).
export const getStaticPaths: GetStaticPaths = async () => {
  const out = [];
  for (const c of await getCards()) {
    const files = new Set<string>([...c.diagrams.map((d) => d.src).filter((s): s is string => !!s)]);
    if (c.art?.pattern) files.add(c.art.pattern);
    if (c.art?.hero) files.add(c.art.hero);
    for (const f of files) {
      const svg = diagramSvg(c.id, f);
      if (svg) out.push({ params: { card: c.id, name: f.replace(/\.svg$/, '') }, props: { svg, art: c.art ?? null, isPattern: f === c.art?.pattern } });
    }
  }
  return out;
};

export const GET: APIRoute = ({ props }) => {
  let svg = props.svg as string;
  const art = props.art as { palette: { bg: string; ink: string; accent: string; accent2?: string } } | null;
  if (!/xmlns=/.test(svg)) svg = svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
  // Standalone files cannot inherit page CSS variables: give them a palette.
  const p = art?.palette;
  const vars = p && props.isPattern
    ? `color:${p.ink};--d-ink:${p.ink};--d-line:${p.ink};--d-fill:transparent;--d-accent:${p.accent};--d-hot:${p.accent2 ?? p.accent};--d-cool:${p.accent2 ?? p.accent};--d-dim:${p.ink}`
    : 'color:#eef3f8;background:#1f2f52;--d-ink:#eef3f8;--d-line:#b9cbe0;--d-fill:#2d4372;--d-accent:#f2c75c;--d-hot:#f08a5d;--d-cool:#9fd3f0;--d-dim:#8ea0bb';
  svg = svg.replace(/<svg([^>]*)>/, `<svg$1><style>svg{${vars}}</style>`);
  return new Response(svg, { headers: { 'Content-Type': 'image/svg+xml; charset=utf-8' } });
};
