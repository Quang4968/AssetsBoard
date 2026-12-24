/** A line of controls that is longer than its room. It scrolls to the side, and fades out where more of it lies beyond an edge, see edit.css. */
export function sideways(line: HTMLElement): void {
  const fade = () => {
    const { scrollLeft, clientWidth, scrollWidth } = line;
    line.classList.toggle('before', scrollLeft > 1);
    line.classList.toggle('after', scrollLeft + clientWidth < scrollWidth - 1);
  };
  line.addEventListener('scroll', fade, { passive: true });
  line.addEventListener('wheel', (event) => {
    const { deltaX, deltaY, ctrlKey, metaKey } = event;
    if (ctrlKey || metaKey || line.scrollWidth <= line.clientWidth) return;
    // The picture under it stays where it is. A wheel that only knows up and down moves the line as well.
    event.stopPropagation();
    if (!deltaX) line.scrollLeft += deltaY;
  }, { passive: true });
  // Whoever comes with the Tab key sees the words beside a box as well. Under a mouse nothing moves away.
  line.addEventListener('focusin', ({ target }) => {
    const one = target as Element;
    if (one.matches(':focus-visible')) (one.closest('label') ?? one).scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });
  const watch = new ResizeObserver(fade);
  for (const one of [line, ...line.children]) watch.observe(one);
}
