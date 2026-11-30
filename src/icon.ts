/**
 * Turns a bundled SVG file into an element. Parsing it as SVG rather than setting innerHTML
 * keeps markup out of the page's HTML parser, which addons.mozilla.org's linter flags.
 */
export function svgIcon(markup: string): Element {
  return new DOMParser().parseFromString(markup, "image/svg+xml").documentElement;
}
