/* -- Hover FX (pointer) ----------
  Tells hoverFx.css where the pointer is. Usage and notes are in hoverFx.css.

  Notes
  - Every .hover-fx within 58 units (3rem) of the cursor gets a rim, the closer the brighter: the hovered one fully, its neighbors by their distance to the cursor. The glow is only on the hovered one, fading in as the pointer arrives
  - The glow leaves a trail: spots along the path the cursor took, starting as wide as the glow, then narrowing and fading out over TRAIL_MS
  - The glow stretches along the way the cursor is moving, the faster the longer (and a bit narrower), and eases back to a circle when it stops. No trail or stretch with reduced motion
  - A hitbox can name its surface by id in data-hover-fx when the surface isn't inside it (the dock's pills, dock.js)
  - --shift-x / --shift-y follow the cursor on a spring, so they start from rest even when it arrives at an edge, far from the center. A CSS transition can't: ease-out is fastest at the start
  - That momentum carries over: a surface the cursor arrives on within CARRY_MS of leaving another starts with the other's velocity (not its position, which would be a jump)
  - The rim's angle and the glow's position stay put when the pointer leaves, so the light fades out where it was instead of jumping
  - A .hover-fx-lift surface bounces when the cursor stops short on it from a fast move (over BOUNCE_FROM): it overshoots the way the cursor was going, further the faster, and eases back. Not with reduced motion
  - Does nothing for touch, or while a <dialog> is open (what's behind it isn't hovered)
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

  const BOUNCE_FROM = 40;     // rem a second: the cursor has to have been this fast
  const BOUNCE_FULL = 150;    // the speed of the biggest bounce
  const BOUNCE_REM = 0.35;    // how far the biggest one goes
  const BOUNCE_MS = 450;
  const SPRING = 0.018;   // how stiff the lean is, per ms: higher follows the cursor sooner
  const CARRY_MS = 150;   // how long after leaving a surface its momentum can be picked up: enough to cross a gap

  const STOP_MS = 30;     // no moves for this long: the cursor has stopped
  const SUDDEN_MS = 150;  // and it was fast no longer than this ago, so it didn't slow down gradually
  let velocity = { x: 0, y: 0, t: 0 };   // the pointer's, in px/ms, and when it last moved
  let fast = null;        // the velocity the last time it was over BOUNCE_FROM
  let stopping = 0;       // the timer that runs out when it stops
  let over = null;        // the surface the cursor is on
  let pointer = null;     // { x, y } of the last mouse / pen position, or null
  let frame = 0;
  let lit = new Set();    // the surfaces that had light the last time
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
  // The lean: a critically damped spring per axis (no overshoot), stepped every frame until it arrives.
  const shifts = new Map();   // surface -> { x, y, vx, vy, tx, ty }: where it is, its velocity and where it's headed
  let shifting = 0, shifted = 0;   // the next frame, and when the last one was
  const aim = (fx, tx, ty) => {
    let shift = shifts.get(fx);
    if (!shift) shifts.set(fx, shift = { x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0 });
    shift.tx = tx;
    shift.ty = ty;
    if (!shifting) { shifted = performance.now(); shifting = requestAnimationFrame(lean); }
  };
  const lean = () => {
    shifting = 0;
    const now = performance.now(), dt = Math.min(now - shifted, 50);
    shifted = now;
    const decay = Math.exp(-SPRING * dt);
    for (const [fx, shift] of shifts) {
      let moving = false;
      for (const axis of ['x', 'y']) {
        const target = shift[`t${axis}`], velocity = shift[`v${axis}`], away = shift[axis] - target;
        const pull = velocity + SPRING * away;
        shift[axis] = target + (away + pull * dt) * decay;
        shift[`v${axis}`] = (velocity - SPRING * pull * dt) * decay;
        if (Math.abs(shift[axis] - target) > 0.001 || Math.abs(shift[`v${axis}`]) > 0.00001) moving = true;
        else { shift[axis] = target; shift[`v${axis}`] = 0; }
      }
      if (!moving && !shift.tx && !shift.ty) {
        fx.style.removeProperty('--shift-x');
        fx.style.removeProperty('--shift-y');
        shifts.delete(fx);
        continue;
      }
      fx.style.setProperty('--shift-x', shift.x.toFixed(3));
      fx.style.setProperty('--shift-y', shift.y.toFixed(3));
      if (moving) shifting ||= requestAnimationFrame(lean);
    }
  };
  const unshift = (fx) => { if (shifts.has(fx)) aim(fx, 0, 0); };
  let left = null;    // { fx, vx, vy, t }: the momentum of the surface the cursor was last on, as it left
  // Called when the hovered surface changes, before either one is aimed anew.
  const handOff = (from, to) => {
    const now = performance.now(), shift = shifts.get(from);
    if (shift) left = { fx: from, vx: shift.vx, vy: shift.vy, t: now };
    if (!to || !left || left.fx === to || now - left.t > CARRY_MS) return;   // back on the same one: it has its own
    aim(to, 0, 0);    // makes sure it has a spring; update() gives it its target
    Object.assign(shifts.get(to), { vx: left.vx, vy: left.vy });
    left = null;
  };
  const off = (fx) => { fx.style.removeProperty('--lit'); fx.style.removeProperty('--hover'); unshift(fx); };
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

  // Overshoots the way the cursor was going and eases back. It animates transform, which adds to the
  // translate and scale that hover-fx-lift already has (hoverFx.css).
  const bounce = () => {
    if (!over?.classList.contains('hover-fx-lift') || still.matches || !fast || performance.now() - fast.t > SUDDEN_MS) return;
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const speed = Math.hypot(fast.x, fast.y);
    const far = BOUNCE_REM * rem * Math.min(speed * 1000 / rem / BOUNCE_FULL, 1) / speed;
    over.animate([
      { transform: 'translate(0, 0)', easing: 'ease-out' },
      { transform: `translate(${(fast.x * far).toFixed(2)}px, ${(fast.y * far).toFixed(2)}px)`, offset: 0.3, easing: 'ease-in-out' },
      { transform: 'translate(0, 0)' },
    ], BOUNCE_MS);
    fast = null;
  };

  const update = () => {
    frame = 0;
    const target = pointer && document.elementFromPoint(pointer.x, pointer.y);
    if (!target || document.querySelector('dialog[open]')) { clear(); over = null; return; }
    const hit = target.closest('.hover-fx-hit');
    const hovered = hit && (hit.dataset.hoverFx ? document.getElementById(hit.dataset.hoverFx) : hit.matches('.hover-fx') ? hit : hit.querySelector('.hover-fx'));
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const reach = REACH * rem;
    if ((hovered || null) !== over) handOff(over, hovered);
    over = hovered || null;
    for (const [fx, trail] of trails) if (fx !== hovered) trail.prev = null;   // coming back doesn't draw a line across

    // All reads first, then all writes.
    const measured = [];
    for (const fx of document.querySelectorAll('.hover-fx')) {
      ensureGlow(fx);
      const box = fx.getBoundingClientRect();
      const dx = Math.max(box.left - pointer.x, 0, pointer.x - box.right);
      const dy = Math.max(box.top - pointer.y, 0, pointer.y - box.bottom);
      const amount = fx === hovered ? 1 : Math.max(0, 1 - Math.hypot(dx, dy) / reach);
      if (amount > 0 || lit.has(fx)) measured.push({ fx, box, amount, scaled: box.width / fx.offsetWidth || 1 });
    }
    const next = new Set();
    for (const { fx, box, amount, scaled } of measured) {
      if (!amount) { off(fx); continue; }
      next.add(fx);
      const angle = Math.atan2(pointer.x - (box.left + box.right) / 2, (box.top + box.bottom) / 2 - pointer.y) * 180 / Math.PI;
      fx.style.setProperty('--lit', amount.toFixed(3));
      fx.style.setProperty('--rim-angle', `${angle.toFixed(1)}deg`);
      if (fx === hovered) {
        fx.style.setProperty('--hover', 1);
        // In the surface's own px, which aren't the screen's while it is scaled up (card.css).
        const x = (pointer.x - box.left) / scaled, y = (pointer.y - box.top) / scaled;
        fx.style.setProperty('--hover-x', `${x}px`);
        fx.style.setProperty('--hover-y', `${y}px`);
        // Where the cursor is from the center: -1 at the left or top edge, 1 at the right or bottom.
        const fromCenter = (from, size) => Math.max(-1, Math.min(1, from / size * 2 - 1));
        aim(fx, fromCenter(pointer.x - box.left, box.width), fromCenter(pointer.y - box.top, box.height));
        track(fx, x, y, rem);
      } else {
        fx.style.removeProperty('--hover');
        unshift(fx);
      }
    }
    lit = next;
  };
  const schedule = () => { frame ||= requestAnimationFrame(update); };

  document.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    const now = performance.now(), dt = now - velocity.t;
    // Averaged with the last move, so one jittery sample doesn't decide the bounce. After a pause it starts from rest.
    const from = pointer && dt < 100 ? velocity : null;
    velocity = from
      ? { x: (from.x + (e.clientX - pointer.x) / Math.max(dt, 8)) / 2, y: (from.y + (e.clientY - pointer.y) / Math.max(dt, 8)) / 2, t: now }
      : { x: 0, y: 0, t: now };
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    if (Math.hypot(velocity.x, velocity.y) * 1000 / rem >= BOUNCE_FROM) fast = velocity;
    clearTimeout(stopping);
    stopping = setTimeout(bounce, STOP_MS);
    pointer = { x: e.clientX, y: e.clientY };
    schedule();
  }, { passive: true });
  document.addEventListener('focusin', (e) => { e.target.closest?.('.hover-fx-hit')?.querySelectorAll('.hover-fx').forEach(ensureGlow); });
  document.addEventListener('scroll', () => { if (pointer) schedule(); }, { capture: true, passive: true });
  document.documentElement.addEventListener('mouseleave', () => { pointer = null; schedule(); });
  addEventListener('blur', () => { pointer = null; schedule(); });
})();
