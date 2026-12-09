/* -- Card ------------------------
  The Sketch "Card": a Glass card with the art on top and its title + date under it. Styles are in card.css.

  Usage
    <head>       <link rel="stylesheet" href="/lib/font/font.css">, text.css, glass.css and card.css  (+ cardFx.css for the hover glow)
    <body> end   <script src="/lib/styles/text.js">, then card.js, before the script that makes cards, then glass.js
    createCard({ title, date: 'YYYY-MM-DD' (optional), image: { src, width, height } })
      returns the card's .card-box: add it to the page, then call glassRims() for its rim

  Notes
  - 412 wide on its own (narrower if its container is). A gallery sets its own width; padding and text stay put
  - The height follows the art's aspect ratio, so nothing is cropped (4:3 if the size is unknown)
  - The title is 20 at most and shrinks a unit at a time until it fits on one line
  - Uploaded images are requested resized to the card's width (and again if it grows), not at full size
  - Images load as they near the screen and unload once they're a screen away. The blur behind the image stays off until the image has loaded
  - The card is a .card-fx, so a .card-fx-hit around it lights it up on hover
*/

(() => {
  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  // "2026-05-07" -> "5/7/26"
  const shortDate = (iso) => {
    const [y, m, d] = iso.split('-');
    return `${+m}/${+d}/${y.slice(2)}`;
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
  const near = new WeakSet();
  const lazy = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      if (isIntersecting) { near.add(target); load(target); continue; }
      near.delete(target);
      for (const image of target.querySelectorAll('img[data-src]')) {
        image.removeAttribute('src'); image.classList.remove('loaded');
      }
    }
  }, { rootMargin: '100% 0px' });
  // .loaded (which turns the blur on, see .card-blur) waits for the decode and one more frame.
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

  // Title: the largest whole unit size, 20 at most, that keeps it on one line (1 unit = 1/19.2 rem).
  const MAX = 20, MIN = 8;
  const fit = (title) => {
    let size = MAX;
    title.style.fontSize = '';
    while (size > MIN && title.scrollWidth > title.clientWidth) title.style.fontSize = `${--size / 19.2}rem`;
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

  window.createCard = ({ title, date, image }) => {
    const blur = img(image.src, '', 0.25);
    blur.className = 'card-blur';
    const photo = el('div', 'card-image');
    photo.append(img(image.src, title, 1));
    const info = el('div', 'card-info');
    const heading = el('h3', 'decorative card-title');
    setGradientText(heading, title);
    info.append(heading);
    if (date) {
      const time = el('time', 'subtitle card-date', shortDate(date));
      time.dateTime = date;
      info.append(time);
    }
    const card = el('article', 'card glass card-fx');
    // The art's shape, for the image and the blur behind it (card.css). Set up front, so the card has
    // its final height before the image loads.
    if (image.width && image.height) card.style.setProperty('--ratio', `${image.width} / ${image.height}`);
    card.append(blur, photo, info);
    const box = el('div', 'card-box');
    box.append(card);
    lazy.observe(card);
    resize.observe(card);
    return box;
  };
})();
