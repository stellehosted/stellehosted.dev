/* -- Sidebar ---------------------
  The left column from the Sketch pages. Adds the progressive-blur + tint strip behind a page's <nav class="sidebar">, builds each heading's pill parts, and marks the heading whose section is on screen. The nav markup and its classes (.sidebar-title, .sidebar-heading) are documented at the top of sidebar.css.

  Usage
    <head>       /lib/styles/scale.js (the mobile class)
    <head>       <link rel="stylesheet" href="/lib/styles/text.css"> and <link rel="stylesheet" href="/lib/components/sidebar.css">  (text.css first, so the nav is styled on first paint)
    <nav class="sidebar"> after the page content
    <body> end   <script src="/lib/components/sidebar.js"></script>

  Notes
  - In the mobile layout (the rail) holding a light shows its heading's name, and sliding to another light shows that one's. Letting go only closes it; a tap is what goes to the section
  - The strip is inserted directly before the nav, so the nav should come after the page content
*/

(() => {
  const sidebar = document.querySelector('.sidebar');
  if (!sidebar || document.querySelector('.sidebar-bg')) return;

  // 6 stacked backdrop-blur layers, layer i masked to a triangle peaking i/6 of the way across the
  // 384px, so the blur radius ramps ~linearly from 16px to 0 (see .sidebar-bg in sidebar.css).
  const bg = document.createElement('div');
  bg.className = 'sidebar-bg';
  bg.setAttribute('aria-hidden', 'true');
  const blur = document.createElement('div');
  blur.className = 'blur';
  for (let i = 1; i <= 6; i++) {
    const layer = document.createElement('div');
    layer.className = 'layer';
    layer.style.setProperty('--i', i);
    blur.appendChild(layer);
  }
  bg.appendChild(blur);
  sidebar.before(bg);

  // Heading parts, in paint order: glow, light, then the text (the pill itself is ::before).
  const span = (className) => {
    const node = document.createElement('span');
    node.className = className;
    return node;
  };
  const headings = [...sidebar.querySelectorAll('.sidebar-heading')];
  for (const heading of headings) {
    const text = span('heading sidebar-heading-text');
    text.append(...heading.childNodes);
    const glow = span('sidebar-glow');
    const light = span('sidebar-light');
    glow.setAttribute('aria-hidden', 'true');
    light.setAttribute('aria-hidden', 'true');
    heading.append(glow, light, text);
  }

  const mobile = window.mobileLayout;   // the mobile rail, see sidebar.css

  // Shrink-to-fit: a heading too long for its pill scales its font down until it fits on one line.
  // The ratio is the same at any canvas scale (everything is rem), but fonts and resizes can change it.
  // On the rail the pill is sized to the name instead (--name-w), which only shrinks to stay on screen.
  const fit = () => {
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const size = mobile.matches ? 2.0833 : 1.6667;   // rem: sidebar.css, text.css
    for (const heading of headings) {
      const text = heading.querySelector('.sidebar-heading-text');
      text.style.fontSize = '';
      const room = mobile.matches
        ? innerWidth - (5.729 + 1.667 + 1.146) * rem   // less the name's left edge, the pill's right padding and a margin
        : heading.clientWidth - parseFloat(getComputedStyle(heading).paddingLeft) * 1.4;   // leaves a right margin
      const { width } = text.getBoundingClientRect();
      if (width > room) {
        text.style.fontSize = `calc(${size}rem * ${room / width})`;
      }
      heading.style.setProperty('--name-w', `${Math.min(width, room)}px`);
    }
  };
  // The page title ("Photos") gets the same treatment, against the same right limit as the heading
  // text: its right edge must stay inside the pill's. It has its own size (4.1667rem, text.css).
  const fitTitle = () => {
    const title = document.querySelector('.sidebar-title');
    if (!title) return;
    title.style.fontSize = '';
    if (mobile.matches) return;   // on its side, it has plenty of room
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const room = (15.625 - 2.708 * 1.4) * rem;   // pill width - 1.4 x the text inset, as in fit()
    const { width } = title.getBoundingClientRect();
    if (width > room) title.style.fontSize = `calc(4.1667rem * ${room / width})`;
  };
  const fitAll = () => { fit(); fitTitle(); };
  fitAll();
  document.fonts?.ready.then(fitAll);
  addEventListener('resize', fitAll);

  // Mobile: hold a light to see its heading's name, and slide to see the others'.
  const HOLD = 350;    // ms. Under the ~500 at which browsers open their own long-press menu
  const SLOP = 10;     // px a finger may drift before it counts as a drag, not a hold
  let press = null;    // the pointer that's down: { id, x, y, timer }
  let held = false;    // the last press was a hold, so its click doesn't navigate
  const peek = (heading) => { for (const h of headings) h.classList.toggle('is-peek', h === heading); };
  const endPress = () => {
    if (press) clearTimeout(press.timer);
    press = null;
    peek(null);
  };
  for (const heading of headings) {
    heading.draggable = false;   // dragging a link would cancel the press
    heading.addEventListener('pointerdown', (e) => {
      if (!mobile.matches || !e.isPrimary || e.button !== 0) return;
      endPress();
      held = false;
      press = { id: e.pointerId, x: e.clientX, y: e.clientY };
      press.timer = setTimeout(() => { held = true; peek(heading); }, HOLD);
    });
  }
  addEventListener('pointermove', (e) => {
    if (e.pointerId !== press?.id) return;
    if (!held) {
      if (Math.hypot(e.clientX - press.x, e.clientY - press.y) > SLOP) endPress();
      return;
    }
    const over = headings.find((h) => {
      const { top, bottom } = h.getBoundingClientRect();
      return e.clientY >= top && e.clientY < bottom;
    });
    if (over) peek(over);
  });
  for (const type of ['pointerup', 'pointercancel']) {
    addEventListener(type, (e) => { if (e.pointerId === press?.id) endPress(); });
  }
  addEventListener('blur', endPress);
  sidebar.addEventListener('contextmenu', (e) => { if (press && mobile.matches) e.preventDefault(); });
  sidebar.addEventListener('click', (e) => {
    if (held && e.detail) e.preventDefault();   // detail is 0 for a keyboard click
    held = false;
  });

  // Active heading: the last one whose section has scrolled up past 40% of the window (the first
  // one before that). Listens in the capture phase so it also hears pages that scroll an inner
  // element instead of the document.
  const targets = headings
    .map((heading) => ({ heading, section: document.getElementById(decodeURIComponent(heading.hash.slice(1))) }))
    .filter((t) => t.section);
  if (!targets.length) return;
  let frame = 0;
  const update = () => {
    frame = 0;
    const line = innerHeight * 0.4;
    let active = targets[0];
    for (const t of targets) if (t.section.getBoundingClientRect().top <= line) active = t;
    // At the very bottom, the last section wins even if it's too short to reach the line.
    if (innerHeight + scrollY >= document.documentElement.scrollHeight - 2) active = targets[targets.length - 1];
    for (const t of targets) {
      t.heading.classList.toggle('is-active', t === active);
      if (t === active) t.heading.setAttribute('aria-current', 'location');
      else t.heading.removeAttribute('aria-current');
    }
  };
  const schedule = () => { frame ||= requestAnimationFrame(update); };
  document.addEventListener('scroll', schedule, { capture: true, passive: true });
  addEventListener('resize', schedule);
  new ResizeObserver(schedule).observe(document.body);   // content that loads in later moves sections
  update();
})();
