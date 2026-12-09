/* -- Gallery ---------------------
  The Sketch "Gallery": a heading over justified rows of Cards. Styles are in gallery.css.

  Usage
    <head>       <link rel="stylesheet" href="/lib/font/font.css">, text.css, glass.css, card.css and gallery.css  (+ cardFx.css for the hover glow)
    <body> end   <script src="/lib/styles/text.js">, card.js, then gallery.js, before the script that makes galleries, then glass.js
    createGallery({ title, items, onOpen })
      title   the heading's text
      items   [{ title, date: 'YYYY-MM-DD' (optional), images: [{ src, width, height }, ...] }, ...]. The first image is the card's cover
      onOpen  called with the item when its card is clicked
      returns the gallery: add it to the page, then call glassRims() for the new cards' rims
    renderGalleries(galleries, { main, nav, emptyTitle, onOpen })
      builds a page's galleries and their sidebar entries from the server's lists (/api/art, /api/photos)
      galleries   [{ name, pieces: [...], galleries: [...] }, ...], as the API returns them
      main        the element the galleries are added to, one <section> each
      nav         the <nav class="sidebar"> the headings are added to (its other children stay)
      emptyTitle  heading of the empty gallery shown when there are no galleries
      onOpen      called with a piece when its card is clicked
      then load sidebar.js, which reads the headings once when it runs
    createHit(content, { label, badge, onOpen })
      the hitbox the gallery wraps each card in, for anything else that opens something: an invisible
      button over content (aria-label label), a pill reading badge (optional), onOpen on click

  Notes
  - With no items it says so instead
  - Justified rows, read left to right then top to bottom: up to three cards share one image height, the
    height that makes them exactly fill the width. Nothing is cropped
  - A row takes a third card only if every image stays at least 200 wide (MIN_IMAGE_W), a second only if
    they stay at least 140 (MIN_PAIR_W), so narrow windows get two, then one
  - An image wider than 2.2:1 (PANORAMA) gets a row to itself
  - Where three fit, a last row of two fills the width by itself. It only stops short if the pair is taller
    than two 2:3 images
  - A single card left over joins the row before it, which can then hold four, narrower than the minimums
    above. Not on one-card-a-row widths, or next to a panorama
  - Any other short row (a gallery's only card, or one beside a panorama) isn't stretched: its empty places
    are sized as 4:3 images. No other row is taller than one of 2:3 images would be
  - The hitbox is a .card-fx-hit, so the card lights up on hover
  - In renderGalleries, a gallery's name is both its heading and its sidebar heading. Its cards are its own
    pieces, then each sub-gallery's; a sub-gallery is a sidebar link to its first card (years, grade levels...)
*/

(() => {
  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  const MAX_PER_ROW = 3;
  const MIN_IMAGE_W = 10.417;   // rem: 200 canvas units, the narrowest an image gets before its row takes fewer
  const MIN_PAIR_W = 7.292;     // rem: 140, the same for a row of two (at 200, most pairs with a portrait broke up)
  const CARD_PAD = 0.833;       // rem: the card's left + right padding (card.css), 16
  const PANORAMA = 2.2;         // width / height from which an image gets its own row
  const EMPTY = 4 / 3;          // the shape an empty place in a short row is sized as
  const TALLEST = 2 / 3;        // a row is never taller than a full row of this shape

  // Splits the images' ratios (width / height) into rows. For each row: the index of its first card,
  // how many it holds, and the image height that fits them to the width. `space(n)` is the width left
  // for the images of n cards, `minImage(n)` the narrowest an image may be among them.
  const justify = (ratios, space, minImage, places) => {
    const sum = (list) => list.reduce((a, b) => a + b, 0);
    const alone = (ratio) => places > 1 && ratio >= PANORAMA;
    const fits = (list) => space(list.length) / sum(list) * Math.min(...list) >= minImage(list.length);
    const rows = [];
    for (let start = 0, end; start < ratios.length; start = end) {
      end = start + 1;
      while (end < ratios.length && end - start < MAX_PER_ROW && !alone(ratios[start]) && !alone(ratios[end])
        && fits(ratios.slice(start, end + 1))) end++;
      const count = end - start;
      // Short because there was nothing left to put in it, not because another image wouldn't fit.
      const ranOut = !alone(ratios[start]) && (end === ratios.length || alone(ratios[end]));
      const empty = ranOut ? Math.max(0, places - count) : 0;
      const list = ratios.slice(start, end);
      const total = Math.max(sum(list) + empty * EMPTY, places * TALLEST);
      // Not shrunk so far that an image gets too narrow, though never past the width of the row.
      const floor = Math.min(minImage(count) / Math.min(...list), space(count) / sum(list));
      rows.push({ start, count, height: Math.max(space(count + empty) / total, floor) });
    }
    // The last row, if short: two cards fill it on their own, one joins the row before (a panorama keeps
    // its own row).
    const last = rows.at(-1), before = rows.at(-2);
    if (last && last.count < places && !alone(ratios[last.start])) {
      if (last.count === 2) {
        last.height = space(2) / Math.max(sum(ratios.slice(last.start)), 2 * TALLEST);
      } else if (before && !alone(ratios[before.start])) {
        const list = ratios.slice(before.start);
        const height = space(list.length) / Math.max(sum(list), places * TALLEST);
        rows.splice(-2, 2, { start: before.start, count: list.length, height });
      }
    }
    return rows;
  };

  const layout = (cards) => {
    const hits = [...cards.querySelectorAll(':scope > .gallery-hit')];
    const width = cards.getBoundingClientRect().width;
    if (!width || !hits.length) return;
    const style = getComputedStyle(cards);
    const columnGap = parseFloat(style.columnGap), rowGap = parseFloat(style.rowGap);
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const pad = CARD_PAD * rem;
    const minImage = (n) => (n === 2 ? MIN_PAIR_W : MIN_IMAGE_W) * rem;
    const space = (n) => width - columnGap * (n - 1) - pad * n;
    // How many of the narrowest cards fit side by side at this width.
    const places = Math.max(1, Math.min(MAX_PER_ROW, Math.floor((width + columnGap) / (minImage(1) + pad + columnGap))));
    const ratios = hits.map((hit) => Number(hit.dataset.ratio));
    const rows = justify(ratios, space, minImage, places);

    // All widths first, then all heights. Heights are known before the images load (card.js).
    for (const { start, count, height } of rows) {
      for (let i = start; i < start + count; i++) hits[i].style.width = `${height * ratios[i] + pad}px`;
    }
    const heights = rows.map(({ start }) => hits[start].getBoundingClientRect().height);
    let top = 0;
    rows.forEach(({ start, count }, row) => {
      let left = 0;
      for (const hit of hits.slice(start, start + count)) {
        hit.style.left = `${left}px`;
        hit.style.top = `${top}px`;
        left += parseFloat(hit.style.width) + columnGap;
      }
      top += heights[row] + rowGap;
    });
    cards.style.height = `${top - rowGap}px`;
  };
  // Watches a zero-height strip as wide as the cards' box rather than the box itself: layout() sets the
  // box's height, which would set the observer off again.
  const resize = new ResizeObserver((entries) => {
    for (const { target } of entries) layout(target.parentElement);
  });

  window.createHit = (content, { label, badge, onOpen }) => {
    if (badge) content.append(el('span', 'gallery-badge', badge));
    const button = el('button', 'gallery-open');
    button.type = 'button';
    button.setAttribute('aria-label', label);
    button.addEventListener('click', onOpen);
    const hit = el('div', 'gallery-hit card-fx-hit');
    hit.append(content, button);
    return hit;
  };

  window.createGallery = ({ title, items, onOpen }) => {
    const gallery = el('div', 'gallery');
    const heading = el('h2', 'heading');
    setGradientText(heading, title);
    gallery.append(heading);
    if (!items.length) {
      gallery.append(el('p', 'gallery-empty', 'Nothing here yet.'));
      return gallery;
    }
    const cards = el('div', 'gallery-cards');
    const measure = el('div', 'gallery-measure');
    cards.append(measure);
    resize.observe(measure);
    for (const item of items) {
      const cover = item.images[0];
      const card = createCard({ title: item.title, date: item.date, image: cover });
      const hit = createHit(card, {
        label: `View ${item.title}`,
        badge: item.images.length > 1 ? `${item.images.length} images` : null,
        onOpen: () => onOpen(item),
      });
      hit.dataset.ratio = cover.width && cover.height ? cover.width / cover.height : 4 / 3;   // as card.css assumes
      cards.append(hit);
    }
    gallery.append(cards);
    return gallery;
  };

  const slug = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'gallery';
  const link = (className, href, text) => {
    const node = el('a', className, text);
    node.href = href;
    return node;
  };
  const flatten = (g) => [...g.pieces, ...g.galleries.flatMap(flatten)];

  window.renderGalleries = (galleries, { main, nav, emptyTitle, onOpen }) => {
    if (!galleries.length) {
      main.append(createGallery({ title: emptyTitle, items: [] }));
      return;
    }
    for (const g of galleries) {
      const id = slug(g.name);
      const gallery = createGallery({ title: g.name, items: flatten(g), onOpen });
      const section = el('section');
      section.id = id;
      main.appendChild(section).append(gallery);

      const navGroup = el('div', 'sidebar-group');
      navGroup.append(link('sidebar-heading', '#' + id, g.name));
      if (g.galleries.length) {
        const cards = gallery.querySelectorAll('.gallery-hit');
        const list = el('ul', 'sidebar-list');
        let first = g.pieces.length;
        for (const sub of g.galleries) {
          cards[first].id = `${id}-${slug(sub.name)}`;
          list.appendChild(el('li')).append(link('', '#' + cards[first].id, sub.name));
          first += flatten(sub).length;
        }
        navGroup.append(list);
      }
      nav.append(navGroup);
    }
  };
})();
