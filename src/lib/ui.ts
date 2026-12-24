// Small UI helpers shared by islands and page scripts.
export function toast(message: string, ms = 3200) {
  const host = document.querySelector('[data-toasts]');
  if (!host) return;
  const el = document.createElement('div');
  el.className = 'toast';
  el.setAttribute('role', 'status');
  el.textContent = message;
  host.appendChild(el);
  setTimeout(() => el.remove(), ms);
}

export const prefersReducedMotion = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The "collect" flight: a small card flies from the button to the Collected counter. */
export function flyToTray(from: Element) {
  const target = document.querySelector('[data-tray-count]')?.closest('a');
  if (!target || prefersReducedMotion()) return;
  const a = from.getBoundingClientRect();
  const b = target.getBoundingClientRect();
  const el = document.createElement('div');
  el.className = 'collect-fly';
  document.body.appendChild(el);
  const dx = b.left + b.width / 2 - (a.left + a.width / 2);
  const dy = b.top + b.height / 2 - (a.top + a.height / 2);
  el.style.left = `${a.left + a.width / 2 - 24}px`;
  el.style.top = `${a.top + a.height / 2 - 32}px`;
  const anim = el.animate(
    [
      { transform: 'translate(0,0) rotate(0deg) scale(1)', opacity: 1 },
      { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 80}px) rotate(-14deg) scale(0.9)`, opacity: 1, offset: 0.55 },
      { transform: `translate(${dx}px, ${dy}px) rotate(8deg) scale(0.25)`, opacity: 0.2 },
    ],
    { duration: 760, easing: 'cubic-bezier(0.3, 0.6, 0.2, 1)' },
  );
  anim.onfinish = () => el.remove();
}

export function downloadText(name: string, text: string, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function baseHref(path = '') {
  const base = document.body?.dataset.base ?? '/';
  return base + path.replace(/^\//, '');
}
