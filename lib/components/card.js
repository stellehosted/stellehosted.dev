/* -- Card ------------------------
  The Sketch "Card": the art, edge to edge, with its title, carousel dots and date in a bar over the bottom. Styles are in card.css.

  Usage
    <head>       <link rel="stylesheet" href="/lib/font/font.css">, text.css and card.css  (+ hoverFx.css for the hover light)
    <body> end   <script src="/lib/styles/text.js">, tint.js, then card.js, before the script that makes cards
    createCard({ title, date: 'YYYY-MM-DD' (optional), image: { src, width, height }, count (optional) })
      count   how many images the card opens into: more than one shows a dot for each, up to 6
      returns the card, ready to add to the page

  Notes
  - 412 wide on its own (narrower if its container is). A gallery sets its own width; the info bar and its text stay the same size
  - The height follows the art's aspect ratio, so nothing is cropped (4:3 if the size is unknown)
  - The title is 24 at most and shrinks until it fits on one line
  - The date is the day over the month; the year is left to the dialog
  - Uploaded images are requested resized to the card's width (and again if it grows), not at full size
  - Images load as they near the screen and unload once they're a screen away
  - The card is a .hover-fx, so a .hover-fx-hit around it lights its glow on hover (hoverFx.css, with hoverFx.js to aim the light at the cursor). The dots only show on hover
*/

(() => {
  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  // "2026-05-07" -> { day: "07", month: "May" }
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const dayMonth = (iso) => {
    const [, m, d] = iso.split('-');
    return { day: d, month: MONTHS[m - 1] };
  };

  // Uploaded art is asked for at the size it's shown (the server resizes, see "Thumbnails" in
  // server/images.js) instead of the full original. Widths go up in steps of 480 device pixels, so
  // resizing the window doesn't request a new copy every few pixels.
  const thumbPx = (width) => Math.max(1, Math.ceil(width * (window.devicePixelRatio || 1) / 480)) * 480;
  // Points the card's images at copies big enough for its current width. data-share is how much of
  // that width an image needs: the blur behind the art can be tiny. A bigger copy is never swapped
  // for a smaller one.
  const load = (card) => {
    for (const image of card.querySelectorAll('img[data-src]')) {
      const px = thumbPx(card.clientWidth * image.dataset.share);
      if (image.hasAttribute('src') && px <= image.dataset.px) continue;
      const { src } = image.dataset;
      image.dataset.px = px;
      image.src = src.startsWith('/content/') ? `${src}?w=${px}` : src;
    }
  };
  // Images get their src as the card approaches the screen, and lose it (so the browser can drop the
  // decoded bitmap) a screen away. The card's box is sized up front, so none of this moves the layout.
  // The info bar's progressive blur is 6 backdrop-filter layers, each a GPU texture the browser keeps
  // re-blurring, so they are only there while the card is near the screen too.
  const LAYERS = 6;
  const blurLayers = (card, on) => {
    const strip = card.querySelector('.card-blur-strip');
    if (!on) { strip.replaceChildren(); return; }
    if (strip.firstChild) return;
    for (let i = 1; i <= LAYERS; i++) {
      const layer = el('i');
      layer.style.setProperty('--i', i);
      strip.append(layer);
    }
  };
  const near = new WeakSet();
  const lazy = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      blurLayers(target, isIntersecting);
      if (isIntersecting) { near.add(target); load(target); continue; }
      near.delete(target);
      for (const image of target.querySelectorAll('img[data-src]')) {
        image.removeAttribute('src'); image.classList.remove('loaded');
      }
    }
  }, { rootMargin: '100% 0px' });
  const img = (src, alt, share) => {
    const node = el('img');
    node.dataset.src = src; node.dataset.share = share; node.alt = alt;
    node.decoding = 'async';
    node.addEventListener('load', () => {
      node.decode().catch(() => {}).then(() => requestAnimationFrame(() => {
        if (node.getAttribute('src')) node.classList.add('loaded');
      }));
    });
    return node;
  };

  // Title: the largest whole unit size, 24 at most, that keeps it on one line (1 unit = 1/19.2 rem).
  // Text width is proportional to its size, so one measurement at full size is enough.
  const MAX = 24, MIN = 8;
  const fit = (title) => {
    const info = title.parentElement;
    title.style.fontSize = title.style.maxWidth = '';
    const style = getComputedStyle(info);
    let room = info.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - 2 * parseFloat(style.columnGap);
    for (const node of info.children) if (node !== title && !node.classList.contains('card-blur-strip')) room -= node.getBoundingClientRect().width;
    const { width } = title.getBoundingClientRect();
    if (width <= room) return;
    title.style.fontSize = `${Math.max(MIN, Math.floor(MAX * room / width)) / 19.2}rem`;
    title.style.maxWidth = `${Math.max(0, room)}px`;   // where the ellipsis starts if MIN is still too wide
  };
  // The card's own size doesn't depend on the title or the images, so watching it can't loop. Refit when a font
  // finishes loading too: the text was measured in the fallback until then.
  const resize = new ResizeObserver((entries) => {
    for (const { target } of entries) {
      fit(target.querySelector('.card-title'));
      if (near.has(target)) load(target);   // grown: it may need a bigger copy
    }
  });
  document.fonts?.addEventListener('loadingdone', () => document.querySelectorAll('.card-title').forEach(fit));

  const MAX_DOTS = 6;

  window.createCard = ({ title, date, image, count = 1 }) => {
    const info = el('div', 'card-info');
    const strip = el('span', 'card-blur-strip');   // the info bar's progressive blur (card.css); lazy's observer fills it
    strip.setAttribute('aria-hidden', 'true');
    info.append(strip);
    const heading = el('h3', 'heading card-title');
    setGradientText(heading, title);
    info.append(heading);
    if (count > 1) {
      const dots = el('span', 'card-dots', Array(Math.min(count, MAX_DOTS)).fill('.').join(' '));
      dots.setAttribute('aria-hidden', 'true');
      info.append(dots);
    }
    if (date) {
      const { day, month } = dayMonth(date);
      const time = el('time', 'card-date');
      time.dateTime = date;
      time.append(el('span', 'sub', day), el('span', 'heading card-month', month));
      info.append(time);
    }
    const card = el('article', 'card hover-fx hover-fx-lift');
    // The art's shape (card.css). Set up front, so the card has its final height before the image loads.
    if (image.width && image.height) card.style.setProperty('--ratio', `${image.width} / ${image.height}`);
    const blur = img(image.src, '', 0.25);
    blur.className = 'card-blur';
    const art = img(image.src, title, 1);
    art.addEventListener('load', () => { if (!card.style.getPropertyValue('--tint')) setTint(card, art); });
    card.append(blur, art, info);
    lazy.observe(card);
    resize.observe(card);
    return card;
  };
})();
