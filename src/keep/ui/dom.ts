/*
 * The library's own way of making elements. Only src/keep/ui uses it: a screen calls the parts,
 * never this (docs/keep/ui/rules.md, P-2).
 */

export type Kid = Node | string | number | null | undefined | false;

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls = "",
  kids: readonly Kid[] = [],
  attrs: Record<string, string> = {},
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  for (const k of kids) if (k !== null && k !== undefined && k !== false) e.append(typeof k === "number" ? String(k) : k);
  return e;
}

/** An SVG from the library's own marks (icons.ts), never from a screen's string. */
export function svg(markup: string): SVGElement {
  const t = document.createElement("template");
  t.innerHTML = markup.trim();
  return t.content.firstElementChild as SVGElement;
}

/** A press: a click or Enter on the element, never both at once. */
export function onPress(e: HTMLElement, f: ((ev: MouseEvent) => void) | undefined): void {
  if (f) e.addEventListener("click", (ev) => f(ev));
}

/** A state a part shows (a hit, the core blocked, a soldier gone), as `data-k-<name>` its styles read. */
export type State = "hit" | "kill" | "aim" | "on" | "blocked" | "low" | "busy" | "camp" | "touch";
export function state(e: Element, name: State, on: boolean): void {
  e.toggleAttribute(`data-k-${name}`, on);
}
