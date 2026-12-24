// Site-wide progressive enhancement. Everything works without it.
import { local } from '../lib/providers/index';

document.documentElement.classList.add('js');

// Mobile menu
const toggle = document.querySelector<HTMLButtonElement>('[data-menu-toggle]');
const nav = document.getElementById('site-nav');
if (toggle && nav) {
  toggle.addEventListener('click', () => {
    const open = toggle.getAttribute('aria-expanded') !== 'true';
    toggle.setAttribute('aria-expanded', String(open));
    nav.dataset.collapsed = String(!open);
  });
}

// "Collected" counter: real local count, hidden when zero.
async function refreshTray(bump = false) {
  const el = document.querySelector<HTMLElement>('[data-tray-count]');
  if (!el) return;
  try {
    const cols = await local.listCollections();
    const n = new Set(cols.flatMap((c) => c.items.map((i) => i.ref))).size;
    el.textContent = String(n);
    el.hidden = n === 0;
    if (bump && n > 0) {
      el.classList.remove('bump');
      void el.offsetWidth;
      el.classList.add('bump');
    }
  } catch {
    el.hidden = true;
  }
}
refreshTray();
window.addEventListener('gatecard:changed', (e) => {
  const what = (e as CustomEvent).detail?.what;
  if (what === 'collections' || what === 'all') refreshTray(true);
});

// One reveal, visible by default (only hidden once JS runs).
const reveal = document.querySelectorAll<HTMLElement>('[data-reveal]');
if ('IntersectionObserver' in window && reveal.length) {
  const io = new IntersectionObserver((entries) => {
    for (const en of entries) if (en.isIntersecting) { en.target.classList.add('is-in'); io.unobserve(en.target); }
  }, { rootMargin: '0px 0px -8% 0px' });
  reveal.forEach((el) => io.observe(el));
} else reveal.forEach((el) => el.classList.add('is-in'));

// Table of contents: highlight the section in view.
const tocLinks = Array.from(document.querySelectorAll<HTMLAnchorElement>('.toc a[href^="#"]'));
if (tocLinks.length && 'IntersectionObserver' in window) {
  const map = new Map(tocLinks.map((a) => [a.getAttribute('href')!.slice(1), a]));
  const io = new IntersectionObserver((entries) => {
    for (const en of entries) {
      if (en.isIntersecting) {
        tocLinks.forEach((a) => a.removeAttribute('aria-current'));
        map.get(en.target.id)?.setAttribute('aria-current', 'true');
      }
    }
  }, { rootMargin: '-30% 0px -60% 0px' });
  map.forEach((_a, id) => { const s = document.getElementById(id); if (s) io.observe(s); });
}

// Flip tiles: front = pitch, back = evidence. Keyboard: the flip button; Escape flips back.
document.querySelectorAll<HTMLElement>('[data-tile]').forEach((tile) => {
  tile.classList.add('has-js');
  const btns = tile.querySelectorAll<HTMLButtonElement>('[data-flip]');
  const front = tile.querySelector<HTMLElement>('.tile-front');
  const back = tile.querySelector<HTMLElement>('.tile-back');
  const set = (flipped: boolean) => {
    tile.classList.toggle('is-flipped', flipped);
    btns.forEach((b) => b.setAttribute('aria-pressed', String(flipped)));
    front?.toggleAttribute('inert', flipped);
    back?.toggleAttribute('inert', !flipped);
    if (back) back.setAttribute('aria-hidden', String(!flipped));
    if (front) front.setAttribute('aria-hidden', String(flipped));
  };
  set(false);
  btns.forEach((b) => b.addEventListener('click', (ev) => {
    ev.preventDefault();
    const flipped = !tile.classList.contains('is-flipped');
    set(flipped);
    (flipped ? back : front)?.querySelector<HTMLElement>('[data-flip]')?.focus({ preventScroll: true });
  }));
  tile.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && tile.classList.contains('is-flipped')) { set(false); front?.querySelector<HTMLElement>('[data-flip]')?.focus(); } });
});

// Exploded hero: scrolling pulls the illustration's layers apart (if it has data-layer hooks)
// and tilts the drawing slightly. Off under reduced motion.
const explodedHero = document.querySelector<HTMLElement>('[data-layout="exploded"] .hero-art');
if (explodedHero && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const layers = Array.from(explodedHero.querySelectorAll<SVGElement>('[data-layer]'));
  let ticking = false;
  const update = () => {
    ticking = false;
    const r = explodedHero.getBoundingClientRect();
    const t = Math.min(1, Math.max(0, (window.innerHeight * 0.6 - r.top) / (r.height + window.innerHeight * 0.4)));
    explodedHero.style.setProperty('--scroll', t.toFixed(3));
    for (const l of layers) {
      const dx = Number(l.getAttribute('data-explode-dx') ?? 0) * t;
      const dy = Number(l.getAttribute('data-explode-dy') ?? 0) * t;
      l.style.transform = `translate(${dx}px, ${dy}px)`;
    }
  };
  window.addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
  update();
}
