/* Small DOM helpers shared by every page (replaces the 11 copies of esc()). */
const MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Escape any value for safe use inside HTML text or attribute values. */
export function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => MAP[c]);
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

/** Expose functions used by inline on* handlers in the page markup. */
export function expose(fns) { Object.assign(window, fns); }
