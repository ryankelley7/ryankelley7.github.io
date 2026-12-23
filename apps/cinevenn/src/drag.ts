import type { Mark } from "./api";

/** The part of the card's width that it has to move before letting go marks it. */
export const FAR_ENOUGH = 0.25;
/** A finger never keeps perfectly still, so a move of fewer pixels than this is still a tap. */
const STILL = 8;
/** An iPhone goes back a page when a finger comes in from this close to the edge of the screen. */
const EDGE = 30;

export interface Drag {
  /** Where the card is, compared with where it lies. */
  x: number;
  y: number;
  /** The mark it is about to get, by its direction. */
  mark: Mark | null;
  /** From 0 to 1, where 1 means that letting go marks it. */
  progress: number;
}

/** Says which mark a card gets when it has been moved this far. Down is no mark. */
export function dragTo(x: number, y: number, width: number): Drag {
  const sideways = Math.abs(x) >= Math.abs(y);
  const mark = sideways ? (x > 0 ? "want" : x < 0 ? "no" : null) : y < 0 ? "seen" : null;
  const progress = mark ? Math.min(1, Math.max(Math.abs(x), Math.abs(y)) / (width * FAR_ENOUGH)) : 0;
  return { x, y, mark, progress };
}

/**
 * Lets a finger or the mouse move the card. `moved` is called along the way, and `released` at the end,
 * with null when the browser took the finger over or the card has to go back.
 */
export function draggable(card: HTMLElement, moved: (drag: Drag) => void, released: (drag: Drag | null) => void): void {
  let start: { finger: number; x: number; y: number } | null = null;
  let drag: Drag | null = null;

  card.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    start = { finger: event.pointerId, x: event.clientX, y: event.clientY };
    drag = null;
  });
  card.addEventListener("pointermove", (event) => {
    if (event.pointerId !== start?.finger) return;
    const [x, y] = [event.clientX - start.x, event.clientY - start.y];
    if (!drag) {
      if (Math.hypot(x, y) < STILL) return;
      // Only now, because a captured finger's tap never reaches a button on the card.
      card.setPointerCapture(event.pointerId);
    }
    drag = dragTo(x, y, card.offsetWidth);
    moved(drag);
  });
  // The stylesheet keeps the page from scrolling under the finger. This keeps the browser from going back.
  card.addEventListener(
    "touchstart",
    (event) => {
      const x = event.touches[0]?.clientX ?? EDGE;
      if (x < EDGE || x > innerWidth - EDGE) event.preventDefault();
    },
    { passive: false },
  );
  const end = (event: PointerEvent, done: boolean) => {
    if (event.pointerId !== start?.finger) return;
    start = null;
    if (drag) released(done && drag.progress === 1 ? drag : null);
  };
  card.addEventListener("pointerup", (event) => end(event, true));
  card.addEventListener("pointercancel", (event) => end(event, false));
  // The click that ends a drag isn't one on the button where it began.
  card.addEventListener(
    "click",
    (event) => {
      if (drag) event.stopPropagation();
      drag = null;
    },
    { capture: true },
  );
}
