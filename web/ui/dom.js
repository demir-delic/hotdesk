// Small things shared by everything drawn over the 3D view.

export const $ = (id) => document.getElementById(id);

export const el = (tag, cls, text) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
};

/** A small line drawing in the colour of the text around it: `path` is the `d` of one path on a 24 px grid. */
export function icon(path, size = 15) {
  const SVG = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(SVG, "svg");
  const look = { viewBox: "0 0 24 24", width: size, height: size, fill: "none", stroke: "currentColor", "stroke-width": 1.8, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" };
  for (const [k, v] of Object.entries(look)) svg.setAttribute(k, v);
  svg.append(document.createElementNS(SVG, "path"));
  svg.firstChild.setAttribute("d", path);
  return svg;
}

/** Sets a node's text only when it differs, so a list refreshed every second is not rewritten. */
export function setText(node, text) {
  if (node.textContent !== text) node.textContent = text;
}

export function ago(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`;
}

/** A folder the way a person writes it. */
export const tilde = (path) => (path ?? "").replace(/^\/Users\/[^/]+/, "~");

/** Space and tab of a terminal, the way Herdr names them. */
export const spaceTab = (a) => [a.space, a.tab && a.tab !== "1" ? a.tab : null].filter(Boolean).join(" / ");

/** A helper in a few words: whose it is, by the name of whoever called them in ("for Klaus"); "helper" when nobody knows. */
export const helperOf = (caller) => (caller ? `for ${caller}` : "helper");

// What the browser keeps between visits. A private window may refuse: then nothing is kept.
export function recall(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
export function remember(key, value) {
  try { localStorage.setItem(key, value); } catch { /* private window */ }
}

/**
 * Puts a floating panel where it belongs without leaving the window.
 * @param at   `{ x, y }` (a click) or a DOMRect (the thing it belongs to)
 * @param how  "beside": to the right of it, else to the left, else above or below;
 *             "below": hanging under it like a menu (above, if there is no room);
 *             "over": in its place
 */
export function floatAt(node, at, size, how = "beside") {
  const w = node.offsetWidth, h = node.offsetHeight;
  const rect = at.width !== undefined ? at : { left: at.x, right: at.x, top: at.y + 6, bottom: at.y + 6, width: 0 };
  let left, top;
  if (how === "over") [left, top] = [rect.left, rect.top];
  else if (how === "below") [left, top] = [rect.left, rect.bottom + 10 + h <= size.h - 12 ? rect.bottom + 10 : rect.top - 10 - h];
  else {
    left = rect.right + 14;
    if (left + w > size.w - 12) left = rect.left - 14 - w; // no room on the right: go left of it
    if (left < 12) left = Math.max(12, Math.min(size.w - 12 - w, rect.left)); // nor there: over it
    top = rect.top - 26;
    if (left < rect.right && left + w > rect.left) top = rect.top - h - 10 >= 12 ? rect.top - h - 10 : rect.bottom + 10; // covering it: above or below
  }
  node.style.left = `${Math.round(Math.max(12, Math.min(size.w - 12 - w, left)))}px`;
  node.style.top = `${Math.round(Math.max(12, Math.min(size.h - 12 - h, top)))}px`;
}
