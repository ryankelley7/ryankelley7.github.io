// Small helpers for building the page. Text is always added as text, so HTML in a title or a name
// shows as it was written.

export type Child = Node | string | false | null | undefined;
type Value = string | number | boolean | null | undefined;
type Props = Record<string, Value | ((event: Event) => void)>;

/** Creates an element with attributes, listeners (such as `onclick`) and children. */
export function el<Tag extends keyof HTMLElementTagNameMap>(tag: Tag, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[Tag] {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (typeof value === "function") element.addEventListener(name.slice(2), value);
    else if (value === true) element.setAttribute(name, "");
    else if (value !== false && value !== null && value !== undefined) element.setAttribute(name, String(value));
  }
  put(element, ...children);
  return element;
}

/** The usual button, for what isn't the main thing to do. */
export const plainButton = (words: string, onclick: () => void): HTMLButtonElement => el("button", { type: "button", class: "button", onclick }, words);

/** Replaces everything in an element. */
export function put(element: Element, ...children: Child[]): void {
  element.replaceChildren(...children.filter((child) => typeof child === "string" || child instanceof Node));
}

/** The same for a part that is drawn again. A control that has the focus keeps it when it is there again, or another one with its id. */
export function redraw(element: Element, ...children: Child[]): void {
  const focused = document.activeElement as HTMLElement | null;
  put(element, ...children);
  const now = focused?.isConnected ? focused : focused?.id && document.getElementById(focused.id);
  if (now) now.focus({ preventScroll: true });
}

/** Gives this the focus when whatever had it is gone from the page, so that the keys go on from here. */
export function land(element: HTMLElement): void {
  if (!document.activeElement || document.activeElement === document.body) element.focus({ preventScroll: true });
}

/** Does something that takes a while. Until then the button can't be pressed again, which shows on it. */
export async function busy(button: HTMLButtonElement, work: () => Promise<unknown>): Promise<void> {
  const focused = document.activeElement === button;
  button.disabled = true;
  try {
    await work();
  } finally {
    button.disabled = false;
    // It has lost the focus with that.
    if (focused && document.activeElement === document.body) button.focus({ preventScroll: true });
  }
}

/** Makes an element from markup in this app's own code. Never pass it text from anywhere else. */
export function drawing(markup: string): Element {
  const template = document.createElement("template");
  template.innerHTML = markup;
  return template.content.firstElementChild as Element;
}

let made = 0;
/** An id that nothing else on the page has. */
export const newId = (word: string) => `${word}-${(made += 1)}`;
