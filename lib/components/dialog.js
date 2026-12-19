/* -- Dialog ----------------------
  The Sketch "Dialog": a modal with a carousel on the left and the title, date and markdown description on the right, or on mobile, all of it in one full-screen column. Styles are in dialog.css.

  Usage
    <head>       /lib/styles/scale.js (the mobile class)
    <head>       <link rel="stylesheet" href="/lib/font/font.css">, text.css, glass.css and dialog.css
    <body> end   <script src="/lib/vendor/marked.umd.js"> (optional, for markdown), /lib/styles/text.js, then dialog.js
    openDialog({ title, date: 'YYYY-MM-DD' (optional), description: markdown (optional), images: [{ src, width, height, description: markdown (optional, shown with that image if the entry has none) }, ...], mobile: true to use the mobile layout on any screen (optional) })

  Notes
  - The markup is built the first time it is opened. Everything is built with DOM nodes / textContent, never innerHTML, except the description, which comes out of marked (see markdown())
  - Without marked, descriptions are plain text
  - The mobile layout starts below 4:3, as on the pages and the dock
  - The page behind it can't scroll while it's open (dialog.css)
*/

(() => {
  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const svg = (viewBox, path) => {
    const root = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    root.setAttribute('viewBox', viewBox);
    const d = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    d.setAttribute('d', path);
    root.append(d);
    return root;
  };
  const button = (className, label, icon) => {
    const node = el('button', className);
    node.type = 'button';
    node.setAttribute('aria-label', label);
    if (icon) node.append(icon);
    return node;
  };

  // "2026-05-07" -> "May 7, 2026"
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const longDate = (iso) => {
    const [y, m, d] = iso.split('-');
    return `${MONTHS[m - 1]} ${+d}, ${y}`;
  };

  // Descriptions are markdown (lib/marked.umd.js). Raw HTML in them is dropped and only http(s) or
  // site-relative links / images survive, so a description can't inject script.
  if (window.marked) {
    marked.use({
      breaks: true,   // single line breaks are kept
      renderer: { html: () => '' },
      walkTokens(token) {
        if ((token.type === 'link' || token.type === 'image') && !/^(https?:\/\/|\/|#)/i.test(token.href)) token.href = '';
      },
    });
  }
  function markdown(text) {
    if (!window.marked) return text.split(/\n{2,}/).filter(Boolean).map((p) => el('p', '', p));
    const t = document.createElement('template');
    t.innerHTML = marked.parse(text);
    for (const a of t.content.querySelectorAll('a[href]')) { a.target = '_blank'; a.rel = 'noopener'; }
    return [...t.content.childNodes];
  }

  let frame, dialog, sheet, stage, image, glow, dots, title, date, desc;
  let shown = null;   // the entry being shown
  let slide = 0;

  function build() {
    dialog = el('dialog', 'dialog');
    dialog.setAttribute('aria-labelledby', 'dialog-title');
    sheet = el('div', 'dialog-sheet glass-secondary');
    sheet.tabIndex = -1;   // focus lands on the sheet when it opens, not on a button
    sheet.autofocus = true;

    stage = el('div', 'dialog-stage');
    image = el('img');
    image.alt = '';
    glow = el('img', 'dialog-glow');   // the blurred copy behind the photo (Sketch "Blur")
    glow.alt = '';
    glow.setAttribute('aria-hidden', 'true');
    dots = el('div', 'dialog-dots');
    const prev = button('dialog-nav dialog-prev', 'Previous image', svg('-2 -2 12 28', 'M8 0L0 12l8 12'));
    const next = button('dialog-nav dialog-next', 'Next image', svg('-2 -2 12 28', 'M0 0l8 12-8 12'));
    stage.append(glow, image, dots);

    const info = el('div', 'dialog-info');
    const head = el('div', 'dialog-head');
    title = el('h2', 'heading dialog-title');
    title.id = 'dialog-title';
    date = el('time', 'sub dialog-date');
    desc = el('div', 'body-text dialog-desc');
    head.append(title, date);
    info.append(head, desc);

    const close = button('dialog-close', 'Close', svg('-2 -2 20 20', 'M0 0l16 16M16 0L0 16'));
    sheet.append(stage, prev, next, info, close);
    dialog.append(sheet);
    frame = el('div');   // takes the mobile class for an entry that forces that layout (dialog.css looks for it on an ancestor)
    frame.append(dialog);
    document.body.append(frame);

    image.addEventListener('load', () => { image.classList.add('ready'); glow.classList.add('ready'); fitArt(); });
    new ResizeObserver(fitArt).observe(sheet);
    prev.addEventListener('click', () => show(slide - 1));
    next.addEventListener('click', () => show(slide + 1));
    close.addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });   // the dim area around the sheet
    dialog.addEventListener('close', () => {
      if (dialog.open) return;   // already reopened: the event comes a moment after close()
      image.removeAttribute('src');
      glow.removeAttribute('src');
    });
    dialog.addEventListener('keydown', (e) => {
      if (shown.images.length < 2) return;
      if (e.key === 'ArrowLeft') show(slide - 1);
      if (e.key === 'ArrowRight') show(slide + 1);
    });
    // Swipe left / right on touch screens.
    let swipeX = null;
    stage.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') swipeX = e.clientX; });
    stage.addEventListener('pointerup', (e) => {
      if (swipeX === null || shown.images.length < 2) return;
      const dx = e.clientX - swipeX;
      swipeX = null;
      if (Math.abs(dx) > 50) show(slide + (dx < 0 ? 1 : -1));
    });
  }

  function show(i) {
    const images = shown.images;
    slide = (i + images.length) % images.length;
    image.classList.remove('ready');
    glow.classList.remove('ready');
    image.src = images[slide].src;
    glow.src = images[slide].src;
    image.alt = images.length > 1 ? `${shown.title}, image ${slide + 1} of ${images.length}` : shown.title;
    desc.replaceChildren(...markdown(shown.description || images[slide].description || ''));
    desc.scrollTop = 0;
    [...dots.children].forEach((dot, n) => dot.setAttribute('aria-current', n === slide));
  }

  // As large as the photo can be in the stage, centred.
  // Desktop: the stage is the art column, the sheet's full content height. With several images the arrows
  // take 50 units on each side of it (8 for the chevron, 42 to the photo) and sit just outside the
  // widest photo that could ever fit (--art-w), so they are in the same place for every entry and slide.
  // Mobile: the stage is as wide as the content and as tall as the entry's tallest photo at that width, up
  // to 60% of the content box's height less half the gap, the desktop column's share of the width (--stage-h), so the description doesn't move between slides. Without a description
  // it's all the height that's left instead (dialog.css).
  function fitArt() {
    if (!shown || !sheet.clientWidth) return;
    const cs = getComputedStyle(sheet);
    const unit = parseFloat(cs.fontSize) / 19.2;
    const inset = shown.images.length > 1 && !dialog.closest('.mobile') ? 50 * unit : 0;
    const maxW = stage.clientWidth - 2 * inset;
    dialog.style.setProperty('--art-w', `${maxW}px`);   // places the arrows
    const tallest = Math.max(...shown.images.map(({ width, height }) => (width && height ? maxW * height / width : Infinity)));
    const contentH = sheet.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    dialog.style.setProperty('--stage-h', `${Math.min(tallest, contentH * 0.6 - parseFloat(cs.rowGap) / 2)}px`);
    const { naturalWidth: nw, naturalHeight: nh } = image;
    if (!nw || !nh) return;
    const scale = Math.min(maxW / nw, stage.clientHeight / nh);
    image.style.width = `${nw * scale}px`;
    image.style.height = `${nh * scale}px`;
    glow.style.width = image.style.width;
    glow.style.height = image.style.height;
  }

  window.openDialog = (entry) => {
    if (!dialog) build();
    shown = entry;
    frame.className = entry.mobile ? 'mobile' : '';
    dialog.classList.toggle('single', entry.images.length === 1);
    dots.replaceChildren(...entry.images.map((_, n) => {
      const dot = el('button');
      dot.type = 'button';
      dot.setAttribute('aria-label', `Image ${n + 1}`);
      dot.addEventListener('click', () => show(n));
      return dot;
    }));
    setGradientText(title, entry.title);
    date.textContent = entry.date ? longDate(entry.date) : '';
    date.hidden = !entry.date;
    if (entry.date) date.dateTime = entry.date;
    // Decided for the whole entry, not per image, so the layout stays put between slides.
    const hasDesc = !!(entry.description || entry.images.some((i) => i.description));
    desc.hidden = !hasDesc;
    dialog.classList.toggle('no-desc', !hasDesc);
    show(0);
    dialog.showModal();
    desc.scrollTop = 0;   // it keeps the last entry's position otherwise (show() ran while it was closed)
    fitArt();
  };
})();
