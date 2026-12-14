/* -- Hover FX (pointer) ----------
  Tells hoverFx.css where the pointer is. Usage and notes are in hoverFx.css.

  Notes
  - Every .hover-fx within 58 units (3rem) of the cursor gets a rim, the closer the brighter: the hovered one fully, its neighbors by their distance to the cursor. The glow is only on the hovered one, fading in as the pointer arrives
  - The glow leaves a trail: spots along the path the cursor took, starting as wide as the glow, then narrowing and fading out over TRAIL_MS
  - The glow stretches along the way the cursor is moving, the faster the longer (and a bit narrower), and eases back to a circle when it stops. No trail or stretch with reduced motion
  - A hitbox can name its surface by id in data-hover-fx when the surface isn't inside it (the dock's pills, dock.js)
  - The rim's angle and the glow's position stay put when the pointer leaves, so the light fades out where it was instead of jumping
  - Does nothing for touch. While a <dialog> is open only the surfaces inside it react (the cards behind it aren't hovered)
  - One update a frame, whatever the pointer's rate; it also runs when the page scrolls under a still pointer
*/

(() => {
  const REACH = 3.0;   // rem
  const TRAIL_MS = 500;   // how long a spot of the trail takes to fade out
  const TRAIL_STEP = 0.75;    // rem between spots
  const TRAIL_MAX = 25;   // spots per surface, the oldest dropped first
  const TRAIL_ALPHA = 1.5;   // how bright the trail builds up along its middle (the spots overlap and add up)
  const STRETCH_MAX = 0.25;    // how much longer the glow gets at full speed (0.6 = 1.6 times)
  const STRETCH_SPEED = 100;  // full speed, in rem a second
  const EASE_MS = 80;     // how quickly the stretch follows changes of speed
  let pointer = null;     // { x, y } of the last mouse / pen position, or null
  let frame = 0;
  let lit = new Set();    // the surfaces that had light the last time
  let scope = document;   // where the surfaces are: the open <dialog>, or the whole page
  const trails = new Map();   // surface -> { spots: [{ x, y, t }], last: where the newest one went, prev: the cursor's last position (both only while hovered),
                              //              vx, vy: the eased velocity in px/ms, tx, ty: the measured one it eases towards }
  let fading = 0;
  const still = matchMedia('(prefers-reduced-motion: reduce)');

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
  const clear = () => { lit.forEach(off); lit = new Set(); trails.forEach((trail) => { trail.prev = null; }); };

  // Notes the cursor's velocity, and lays spots from the last one to the cursor, evenly spaced however fast it moved.
  const track = (fx, x, y, rem) => {
    if (still.matches) return;
    let trail = trails.get(fx);
    if (!trail) trails.set(fx, trail = { spots: [], last: null, prev: null, vx: 0, vy: 0, tx: 0, ty: 0 });
    const t = performance.now();
    const { prev, last } = trail;
    trail.prev = { x, y, t };
    fading ||= requestAnimationFrame(animate);
    if (!prev) { trail.last = { x, y }; return; }
    const dt = Math.max(t - prev.t, 16);   // at least a frame, so a late first sample can't spike
    trail.tx = (x - prev.x) / dt;
    trail.ty = (y - prev.y) / dt;
    const steps = Math.floor(Math.hypot(x - last.x, y - last.y) / (TRAIL_STEP * rem));
    if (!steps) return;
    const width = 1 - 0.4 * (parseFloat(fx.style.getPropertyValue('--hover-stretch')) || 0);   // as narrow as the stretched glow is now (hoverFx.css)
    for (let i = 1; i <= steps; i++) trail.spots.push({ x: last.x + (x - last.x) * i / steps, y: last.y + (y - last.y) * i / steps, t, width });
    trail.spots.splice(0, trail.spots.length - TRAIL_MAX);
    trail.last = { x, y };
  };
  // Repaints the trails and the stretch every frame until both have died down, whether or not the pointer moves.
  let animated = 0;   // when the last frame was
  const animate = () => {
    fading = 0;
    const now = performance.now();
    const ease = 1 - Math.exp(-Math.min(now - animated, 50) / EASE_MS);
    animated = now;
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    for (const [fx, trail] of trails) {
      if (!trail.prev || now - trail.prev.t > 50) trail.tx = trail.ty = 0;   // no moves: it has stopped
      trail.vx += (trail.tx - trail.vx) * ease;
      trail.vy += (trail.ty - trail.vy) * ease;
      const speed = Math.hypot(trail.vx, trail.vy) * 1000 / rem;
      const stretch = speed < 1 ? 0 : STRETCH_MAX * Math.min(speed / STRETCH_SPEED, 1);
      if (stretch) {
        fx.style.setProperty('--hover-angle', `${Math.atan2(trail.vy, trail.vx).toFixed(3)}rad`);
        fx.style.setProperty('--hover-stretch', stretch.toFixed(3));
      } else {
        fx.style.removeProperty('--hover-angle');
        fx.style.removeProperty('--hover-stretch');
      }

      trail.spots = trail.spots.filter((spot) => now - spot.t < TRAIL_MS);
      if (trail.spots.length) {
        const glow = parseFloat(fx.style.getPropertyValue('--hover-fx-glow')) || 6;   // rem, for the alpha only
        fx.style.setProperty('--hover-trail', trail.spots.map(({ x, y, t, width }) => {
          const life = 1 - (now - t) / TRAIL_MS;   // the spot narrows as well as fades: a tapering tail
          const size = width * (0.15 + 0.85 * life);
          // The bigger a spot is against the spacing, the more of them overlap, so the fainter each one has to be.
          const alpha = TRAIL_ALPHA * TRAIL_STEP / (glow * size) * life;
          return `radial-gradient(circle calc(var(--hover-fx-glow, 7rem) * ${size.toFixed(3)}) at ${x.toFixed(1)}px ${y.toFixed(1)}px, rgba(255,255,255,${alpha.toFixed(3)}), rgba(255,255,255,0))`;
        }).join(','));
      } else {
        fx.style.removeProperty('--hover-trail');
      }

      if (trail.spots.length || stretch || trail.tx || trail.ty) fading ||= requestAnimationFrame(animate);
      else if (!trail.prev) trails.delete(fx);
    }
  };

  const update = () => {
    frame = 0;
    const target = pointer && document.elementFromPoint(pointer.x, pointer.y);
    const dialog = document.querySelector('dialog[open]');
    if (!target || (dialog || document) !== scope) { clear(); scope = dialog || document; }
    if (!target) return;
    const hit = target.closest('.hover-fx-hit');
    const inScope = hit && (scope === document || scope.contains(hit));
    const hovered = inScope && (hit.dataset.hoverFx ? document.getElementById(hit.dataset.hoverFx) : hit.matches('.hover-fx') ? hit : hit.querySelector('.hover-fx'));
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const reach = REACH * rem;
    for (const [fx, trail] of trails) if (fx !== hovered) trail.prev = null;   // coming back doesn't draw a line across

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
        track(fx, pointer.x - box.left, pointer.y - box.top, rem);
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
