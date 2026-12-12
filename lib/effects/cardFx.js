/* -- Card FX (pointer) -----------
  Tells cardFx.css where the pointer is, so its rim light can point at it. Usage and notes are in cardFx.css.

  Sets --rim-x / --rim-y on the .card-fx under the pointer. They stay put when the pointer leaves, so the rim fades out where it was instead of jumping.
*/

(() => {
  let frame = 0, event = null;
  const update = () => {
    frame = 0;
    const hit = event.target.closest?.('.card-fx-hit');
    if (!hit) return;
    const fx = hit.matches('.card-fx') ? hit : hit.querySelector('.card-fx');
    if (!fx) return;
    const box = fx.getBoundingClientRect();
    fx.style.setProperty('--rim-x', `${event.clientX - box.left}px`);
    fx.style.setProperty('--rim-y', `${event.clientY - box.top}px`);
  };
  // One update a frame, whatever the pointer's rate.
  document.addEventListener('pointermove', (e) => {
    event = e;
    frame ||= requestAnimationFrame(update);
  }, { passive: true });
})();
