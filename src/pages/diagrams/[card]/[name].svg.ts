import type { APIRoute, GetStaticPaths } from 'astro';
import { diagramSvg, getCards } from '../../../lib/cards';

// Reviewed editorial diagrams as standalone files, so remixes and local
// previews can show them safely through <img> (no inline SVG for drafts).
export const getStaticPaths: GetStaticPaths = async () => {
  const out = [];
  for (const c of await getCards()) {
    for (const d of c.diagrams) {
      const svg = d.src ? diagramSvg(c.id, d.src) : null;
      if (svg) out.push({ params: { card: c.id, name: d.src!.replace(/\.svg$/, '') }, props: { svg } });
    }
  }
  return out;
};

export const GET: APIRoute = ({ props }) => {
  let svg = props.svg as string;
  if (!/xmlns=/.test(svg)) svg = svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
  // Standalone files cannot inherit page CSS variables: give them the plate palette.
  const style = '<style>svg{color:#eef3f8;background:#1f2f52;--d-ink:#eef3f8;--d-line:#b9cbe0;--d-fill:#2d4372;--d-accent:#f2c75c;--d-hot:#f08a5d;--d-cool:#9fd3f0;--d-dim:#8ea0bb}</style>';
  svg = svg.replace(/<svg([^>]*)>/, `<svg$1>${style}`);
  return new Response(svg, { headers: { 'Content-Type': 'image/svg+xml; charset=utf-8' } });
};
