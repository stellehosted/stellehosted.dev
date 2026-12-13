/* -- Tint ------------------------
  The average color of an image, for the glow around art (cards: card.css, the dialog: dialog.css).

  Usage
    <body> end   <script src="/lib/styles/tint.js"></script> before the components that use it
    setTint(node, image)
      node   the element that gets --tint / --tint-dark
      image  a loaded <img>
      sets --tint (the average color) and --tint-dark (a quarter as bright) on node, as "r g b" triples that CSS adds an alpha to: rgb(var(--tint) / 0.5)
      returns true if it did, false if the image couldn't be read (the CSS fallbacks stay)

  Notes
  - The image is drawn onto a 16x16 canvas and averaged; transparent pixels don't count
  - A cross-origin image taints the canvas and can't be read
*/

(() => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 16;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });

  window.setTint = (node, image) => {
    try {
      ctx.clearRect(0, 0, 16, 16);
      ctx.drawImage(image, 0, 0, 16, 16);
      const px = ctx.getImageData(0, 0, 16, 16).data;
      const sum = [0, 0, 0];
      let n = 0;
      for (let i = 0; i < px.length; i += 4) {
        if (px[i + 3] < 128) continue;
        sum[0] += px[i]; sum[1] += px[i + 1]; sum[2] += px[i + 2]; n++;
      }
      if (!n) return false;
      const [r, g, b] = sum.map((v) => Math.round(v / n));
      node.style.setProperty('--tint', `${r} ${g} ${b}`);
      node.style.setProperty('--tint-dark', `${r >> 2} ${g >> 2} ${b >> 2}`);
      return true;
    } catch {
      return false;
    }
  };
})();
