import { JSDOM } from 'jsdom';
import createDOMPurify from 'dompurify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cleanText, escapeHtml, renderMarkdown, setPurifier, sniffImageType } from '../../src/lib/sanitize';

// A corpus of classic XSS payloads, in markdown and raw HTML form.
export const XSS = [
  '<script>window.__xss = 1</script>',
  '<img src=x onerror="window.__xss=1">',
  '<svg onload="window.__xss=1"></svg>',
  '<svg><script>window.__xss=1</script></svg>',
  '[click](javascript:window.__xss=1)',
  '[click](JaVaScRiPt:window.__xss=1)',
  '[click](  javascript:window.__xss=1)',
  '[x](vbscript:msgbox(1))',
  '[x](data:text/html;base64,PHNjcmlwdD53aW5kb3cuX194c3M9MTwvc2NyaXB0Pg==)',
  '![img](javascript:window.__xss=1)',
  '<a href="javascript:window.__xss=1">a</a>',
  '<iframe src="javascript:window.__xss=1"></iframe>',
  '<details open ontoggle="window.__xss=1">',
  '<math><mtext><table><mglyph><style><img src=x onerror=window.__xss=1>',
  '"><img src=x onerror=window.__xss=1>',
  '<style>@import "javascript:window.__xss=1"</style>',
  '<object data="javascript:window.__xss=1"></object>',
  '<body onload=window.__xss=1>',
  '<a href="&#106;avascript:window.__xss=1">x</a>',
  '[x](&#106;avascript:window.__xss=1)',
];

/** Structural check: no dangerous elements, no event-handler attributes, no script-capable URLs. */
function dangerous(html: string): string[] {
  const doc = new JSDOM(`<body>${html}</body>`).window.document;
  const bad: string[] = [];
  doc.body.querySelectorAll('*').forEach((el) => {
    if (/^(script|iframe|object|embed|svg|math|style|img|link|meta|base|form|body)$/i.test(el.tagName)) bad.push(el.tagName);
    for (const a of Array.from(el.attributes)) {
      if (/^on/i.test(a.name)) bad.push(a.name);
      if (/^(href|src|action|data|xlink:href)$/i.test(a.name) && /^s*(javascript|vbscript|data):/i.test(a.value)) bad.push(a.value);
    }
  });
  return bad;
}

function executes(html: string): boolean {
  const dom = new JSDOM(`<!doctype html><body><div id="r"></div></body>`, { runScripts: 'dangerously', pretendToBeVisual: true });
  const w = dom.window as unknown as { __xss?: number; document: Document };
  w.document.getElementById('r')!.innerHTML = html;
  // Fire anything that might be wired to events.
  w.document.querySelectorAll('*').forEach((el) => {
    for (const ev of ['load', 'error', 'toggle', 'click', 'mouseover', 'focus']) el.dispatchEvent(new w.document.defaultView!.Event(ev));
    if (el instanceof w.document.defaultView!.HTMLAnchorElement) (el as HTMLAnchorElement).click();
  });
  const hit = w.__xss === 1;
  dom.window.close();
  return hit;
}

describe('markdown + DOMPurify pipeline', () => {
  beforeAll(() => {
    const win = new JSDOM('').window;
    setPurifier(createDOMPurify(win as unknown as Window & typeof globalThis));
  });
  afterAll(() => setPurifier(null));

  it('the payloads would execute if inserted raw (control)', () => {
    expect(executes('<img src=x onerror="window.__xss=1">')).toBe(true);
  });

  it.each(XSS)('neutralises %s', (payload) => {
    const html = renderMarkdown(payload);
    expect(dangerous(html)).toEqual([]);
    expect(executes(html)).toBe(false);
  });

  it('keeps safe formatting and hardens external links', () => {
    const html = renderMarkdown('**bold** and [a link](https://example.org) and `code`');
    expect(html).toContain('<strong>bold</strong>');
    expect(html).toContain('<code>code</code>');
    expect(html).toMatch(/<a href="https:\/\/example.org" rel="noopener noreferrer nofollow ugc" target="_blank">/);
  });

  it('also neutralises payloads without DOMPurify (server path relies on html:false)', () => {
    setPurifier(null);
    for (const p of XSS) {
      const html = renderMarkdown(p);
      expect(dangerous(html)).toEqual([]);
      expect(executes(html)).toBe(false);
    }
    const win = new JSDOM('').window;
    setPurifier(createDOMPurify(win as unknown as Window & typeof globalThis));
  });
});

describe('text and image helpers', () => {
  it('strips control and bidi-override characters and caps length', () => {
    expect(cleanText('a\u0000b‮c⁦d', 100)).toBe('abcd');
    expect(cleanText('x'.repeat(50), 10)).toHaveLength(10);
    expect(cleanText(42 as unknown as string)).toBe('');
  });
  it('escapes HTML', () => {
    expect(escapeHtml('<a href="x">\'&')).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&amp;');
  });
  it('sniffs real image types by magic bytes, ignoring claimed types', () => {
    expect(sniffImageType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe('image/png');
    expect(sniffImageType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(sniffImageType(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]))).toBe('image/webp');
    expect(sniffImageType(new TextEncoder().encode('<svg onload=alert(1)>'))).toBeNull();
    expect(sniffImageType(new TextEncoder().encode('GIF89a'))).toBeNull();
  });
});
