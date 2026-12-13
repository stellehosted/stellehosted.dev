/* -- Hover FX (pointer) ----------
  Tells hoverFx.css where the pointer is. Usage and notes are in hoverFx.css.

  Notes
  - Every .hover-fx within 150 units (7.8125rem) of the cursor gets a rim, the closer the brighter: the hovered one fully, its neighbors by their distance to the cursor. The glow is only on the hovered one, fading in as the pointer arrives
  - A hitbox can name its surface by id in data-hover-fx when the surface isn't inside it (the dock's pills, dock.js)
  - The rim's angle and the glow's position stay put when the pointer leaves, so the light fades out where it was instead of jumping
  - Does nothing for touch. While a <dialog> is open only the surfaces inside it react (the cards behind it aren't hovered)
  - One update a frame, whatever the pointer's rate; it also runs when the page scrolls under a still pointer
*/

(() => {
  const REACH = 7.8125;   // rem
  let pointer = null;     // { x, y } of the last mouse / pen position, or null
  let frame = 0;
  let lit = new Set();    // the surfaces that had light the last time
  let scope = document;   // where the surfaces are: the open <dialog>, or the whole page

  // The glow needs an element of its own: the surface's ::before is the rim.
  const ensureGlow = (fx) => {
    if (!fx.querySelector(':scope > .hover-fx-glow')) {
      const glow = document.createElement('i');
      glow.className = 'hover-fx-glow';
      glow.setAttribute('aria-hidden', 'true');
      fx.append(glow);
    }
  };
  const off = (fx) => { fx.style.removeProperty('--lit'); fx.style.removeProperty('--hover'); };
  const clear = () => { lit.forEach(off); lit = new Set(); };

  const update = () => {
    frame = 0;
    const target = pointer && document.elementFromPoint(pointer.x, pointer.y);
    const dialog = document.querySelector('dialog[open]');
    if (!target || (dialog || document) !== scope) { clear(); scope = dialog || document; }
    if (!target) return;
    const hit = target.closest('.hover-fx-hit');
    const inScope = hit && (scope === document || scope.contains(hit));
    const hovered = inScope && (hit.dataset.hoverFx ? document.getElementById(hit.dataset.hoverFx) : hit.matches('.hover-fx') ? hit : hit.querySelector('.hover-fx'));
    const reach = REACH * parseFloat(getComputedStyle(document.documentElement).fontSize);

    // All reads first, then all writes.
    const measured = [];
    for (const fx of scope.querySelectorAll('.hover-fx')) {
      ensureGlow(fx);
      const box = fx.getBoundingClientRect();
      const dx = Math.max(box.left - pointer.x, 0, pointer.x - box.right);
      const dy = Math.max(box.top - pointer.y, 0, pointer.y - box.bottom);
      const amount = fx === hovered ? 1 : Math.max(0, 1 - Math.hypot(dx, dy) / reach);
      if (amount > 0 || lit.has(fx)) measured.push({ fx, box, amount });
    }
    const next = new Set();
    for (const { fx, box, amount } of measured) {
      if (!amount) { off(fx); continue; }
      next.add(fx);
      const angle = Math.atan2(pointer.x - (box.left + box.right) / 2, (box.top + box.bottom) / 2 - pointer.y) * 180 / Math.PI;
      fx.style.setProperty('--lit', amount.toFixed(3));
      fx.style.setProperty('--rim-angle', `${angle.toFixed(1)}deg`);
      if (fx === hovered) {
        fx.style.setProperty('--hover', 1);
        fx.style.setProperty('--hover-x', `${pointer.x - box.left}px`);
        fx.style.setProperty('--hover-y', `${pointer.y - box.top}px`);
      } else {
        fx.style.removeProperty('--hover');
      }
    }
    lit = next;
  };
  const schedule = () => { frame ||= requestAnimationFrame(update); };

  document.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    pointer = { x: e.clientX, y: e.clientY };
    schedule();
  }, { passive: true });
  document.addEventListener('focusin', (e) => { e.target.closest?.('.hover-fx-hit')?.querySelectorAll('.hover-fx').forEach(ensureGlow); });
  document.addEventListener('scroll', () => { if (pointer) schedule(); }, { capture: true, passive: true });
  document.documentElement.addEventListener('mouseleave', () => { pointer = null; schedule(); });
  addEventListener('blur', () => { pointer = null; schedule(); });
})();
