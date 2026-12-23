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

/** Replaces everything in an element. */
export function put(element: Element, ...children: Child[]): void {
  element.replaceChildren(...children.filter((child) => typeof child === "string" || child instanceof Node));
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
