/* -- Dock ------------------------
  Navigation Dock at the bottom of the page: the complete "Dock" symbol from Sketch (the glass pill + icons AND the progressive-blur BG strip behind it).

  Usage
    <head>       <script src="/lib/styles/scale.js"></script>   (sizing, and the mobile class)
    <body> end   <script src="/lib/components/dock.js"></script>
    position: relative on the page content

  Notes
  - It loads its own stylesheet (dock.css) and builds everything else, so no page carries any dock markup or CSS. Assets (dock.css, dock.svg, dock-mobile.svg, glowFx.js) are resolved relative to this file, so it works from any page URL
  - The dock goes after the page content in the DOM and paints over it, so the content needs no transform / z-index (see dock.css)
  - The pills' rim and glow are hoverFx's (hoverFx.css/js, loaded here if the page hasn't): each pill's blur pane is a .hover-fx surface, and the pill's svg shapes and icon hitboxes point at it with data-hover-fx
*/

const BASE = document.currentScript.src;
const asset = (name) => new URL(name, BASE).href;

// The mobile layout (narrower than 4:3) gets its own drawing of the dock. See scale.js.
const mobile = window.mobileLayout;

// Where each dock icon goes, keyed by the icon group's id in both svgs. Icons without an entry
// (Stelle) aren't wired up until their pages exist.
const DOCK_LINKS = { Center: '/', Art: '/art', Photos: '/photos', Design: '/design', SpaceStation: '/spacestation' };

// Icon hover (scale + glow) is the shared glowFx module; skip if the page already includes it.
if (!document.querySelector('script[data-glow-fx]')) {
  const glowFx = document.createElement('script');
  glowFx.src = asset('../effects/glowFx.js');
  glowFx.dataset.glowFx = '';
  document.body.appendChild(glowFx);
}

// The pills' hover light is the shared hoverFx module; skip what the page already includes.
if (!document.querySelector('script[src*="hoverFx.js"]')) {
  const hoverFx = document.createElement('script');
  hoverFx.src = asset('../effects/hoverFx.js');
  document.body.appendChild(hoverFx);
}
if (!document.querySelector('link[href*="hoverFx.css"]')) {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = asset('../effects/hoverFx.css');
  document.head.appendChild(link);
}

// Wait for the stylesheet before inserting the svg, or it flashes at full size for a frame.
const stylesReady = new Promise((resolve) => {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = asset('dock.css');
  link.onload = link.onerror = resolve;
  document.head.appendChild(link);
});

// The dock is anchored to the bottom of the *viewport*, so it's a direct child of <body>, added
// last so it paints on top. Pages don't need to place it themselves.
if (!document.querySelector('.dock-wrap')) {
  const wrap = document.createElement('div');
  wrap.className = 'dock-wrap';
  document.body.appendChild(wrap);
}

// Sketch "BG" layer: 176px band, progressive glass blur 0->16px (6 stacked backdrop-blur
// layers, each masked to a triangle), plus a 100%->0% black gradient wash. See .dock-bg in dock.css.
// It is its own position:fixed layer rather than a child of .dock-wrap: Safari only blurs the
// page behind a backdrop-filter that sits in a fixed layer like this one.
function buildBackground() {
  const bg = document.createElement('div');
  bg.className = 'dock-bg';
  bg.setAttribute('aria-hidden', 'true');
  for (let i = 1; i <= 6; i++) {
    const layer = document.createElement('div');
    layer.className = 'layer';
    layer.style.setProperty('--i', i);
    bg.appendChild(layer);
  }
  const tint = document.createElement('div');
  tint.className = 'tint';
  bg.appendChild(tint);
  return bg;
}

// Sketch gives each pill (L, C, R) its own 16px background blur ("Glass"). SVG can't blur what's
// behind it, so each shape gets an HTML div with backdrop-filter, masked to the shape's outline.
// The outline and its transform are read from dock.svg (the fill <use> of each shape), so a
// re-export stays in sync. Boxes are in % of the viewBox, so they scale with .dock-glass.
// Like the BG strip, this has to be a position:fixed layer for Safari.
// `flats` (the .dock-rim-flat layer, filled here) gets a div per pill: the flat 25% overlay-blended inside rim.
// Each pane is also the pill's hoverFx surface (class hover-fx, id dock-fx-<L|C|R>): its ::after is the
// rim, a gradient seen through --rim-mask, the same outline stroked 4 wide (the pane's own mask keeps
// the inner 2), and hoverFx.js adds the glow inside it.
function buildGlass(svg, flats) {
  const glass = document.createElement('div');
  glass.className = 'dock-glass';
  glass.setAttribute('aria-hidden', 'true');
  const vb = svg.viewBox.baseVal;
  const toRoot = svg.getScreenCTM().inverse();
  svg.querySelectorAll('use[fill-opacity="0.2"]').forEach((use) => {
    const shape = svg.querySelector(use.href.baseVal);
    const m = toRoot.multiply(use.getScreenCTM());
    const b = use.getBBox();
    const pts = [[b.x, b.y], [b.x + b.width, b.y], [b.x, b.y + b.height], [b.x + b.width, b.y + b.height]]
      .map(([x, y]) => new DOMPoint(x, y).matrixTransform(m));
    const x0 = Math.min(...pts.map((p) => p.x)), x1 = Math.max(...pts.map((p) => p.x));
    const y0 = Math.min(...pts.map((p) => p.y)), y1 = Math.max(...pts.map((p) => p.y));

    const outline = shape.cloneNode(true);
    outline.removeAttribute('id');
    outline.setAttribute('fill', '#000');
    outline.setAttribute('fill-rule', 'evenodd');
    outline.setAttribute('transform', `matrix(${m.a} ${m.b} ${m.c} ${m.d} ${m.e - x0} ${m.f - y0})`);
    const svgMask = (path) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${x1 - x0} ${y1 - y0}" preserveAspectRatio="none">${path.outerHTML}</svg>`)}")`;
    const stroke = outline.cloneNode(true);
    stroke.setAttribute('fill', 'none');
    stroke.setAttribute('stroke', '#000');
    stroke.setAttribute('stroke-width', '4');
    // The same ring for the flat overlay rim, which has no parent mask to keep the inner half: clipped to the outline here.
    const clip = outline.cloneNode(true);
    const flatMask = `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${x1 - x0} ${y1 - y0}" preserveAspectRatio="none"><clipPath id="c">${clip.outerHTML}</clipPath><g clip-path="url(#c)">${stroke.outerHTML}</g></svg>`)}")`;

    const pane = document.createElement('div');
    pane.className = 'hover-fx hover-fx-rim';
    pane.id = `dock-fx-${use.closest('g[id]').id}`;
    pane.style.setProperty('--rim-mask', svgMask(stroke));
    pane.style.left = `${(x0 - vb.x) / vb.width * 100}%`;
    pane.style.top = `${(y0 - vb.y) / vb.height * 100}%`;
    pane.style.width = `${(x1 - x0) / vb.width * 100}%`;
    pane.style.height = `${(y1 - y0) / vb.height * 100}%`;
    pane.style.webkitMaskImage = pane.style.maskImage = svgMask(outline);
    glass.appendChild(pane);

    const flat = document.createElement('div');
    flat.style.cssText = `left:${pane.style.left};top:${pane.style.top};width:${pane.style.width};height:${pane.style.height}`;
    flat.style.webkitMaskImage = flat.style.maskImage = flatMask;
    flats.appendChild(flat);
  });
  return glass;
}

// Fills the dock with the svg for the current layout, and again whenever the layout changes.
document.querySelectorAll('.dock-wrap').forEach((el) => {
  let bg, glass, flats, wanted;
  const render = async () => {
    const file = wanted = mobile.matches ? 'dock-mobile.svg' : 'dock.svg';
    const [res] = await Promise.all([fetch(asset(file)), stylesReady]);
    const markup = await res.text();
    if (file !== wanted) return;   // the layout changed again while this one was loading
    el.innerHTML = markup;
    if (!bg) el.before(bg = buildBackground());
    glass?.remove();
    flats?.remove();
    flats = document.createElement('div');
    flats.className = 'dock-rim-flat';
    flats.setAttribute('aria-hidden', 'true');
    glass = buildGlass(el.querySelector('svg'), flats);
    el.before(glass);   // after the BG strip, before the dock itself
    el.after(flats);    // sibling, last in the DOM: see the layer notes at the top of dock.css
    wire(el.querySelector('svg'));
  };
  mobile.addEventListener('change', render);
  render();
});

// Hover and link behaviour for a freshly inserted dock svg.
function wire(dock) {
  // The svg's own rims are replaced by hoverFx's (on the panes above).
  dock.querySelectorAll('.dock-rim').forEach((r) => r.remove());
  // What counts as hovering a pill for hoverFx.js: its shapes, and the hitboxes of the icons on it.
  for (const id of ['L', 'C', 'R']) {
    const g = dock.querySelector(`#Dock g#${id}`);
    g.classList.add('hover-fx-hit');
    g.dataset.hoverFx = `dock-fx-${id}`;
  }
  const pillOf = { Left: 'L', Center: 'C', Right: 'R' };
  // Each hitbox is drawn right before its icon group.
  dock.querySelectorAll('.glow-fx-hit').forEach((hit) => {
    const icon = hit.nextElementSibling;
    const id = icon.id;
    hit.classList.add('hover-fx-hit');
    hit.dataset.hoverFx = `dock-fx-${pillOf[icon.closest('#Left, #Center, #Right')?.id]}`;
    const href = DOCK_LINKS[id];
    if (!href) return;
    const go = () => { if (location.pathname !== href) location.href = href; };
    hit.setAttribute('role', 'link');
    hit.setAttribute('aria-label', id === 'Center' ? 'Home' : id);
    hit.setAttribute('tabindex', '0');
    hit.addEventListener('click', go);
    hit.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  });
}
