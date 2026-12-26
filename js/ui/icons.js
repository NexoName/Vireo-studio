const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * Build an icon that references a symbol in the inline sprite in index.html.
 * Icons are decorative unless a label is provided.
 */
export function icon(name, { size = 20, className = '', label = '' } = {}) {
  const doc = globalThis.document;
  const svg = doc.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', `icon${className ? ` ${className}` : ''}`);
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('focusable', 'false');
  if (label) {
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', label);
  } else {
    svg.setAttribute('aria-hidden', 'true');
  }
  const use = doc.createElementNS(SVG_NS, 'use');
  use.setAttribute('href', `#i-${name}`);
  svg.append(use);
  return svg;
}

export const NAV_ICONS = Object.freeze([
  'fontlab', 'symbols', 'aura', 'post', 'chat', 'fried', 'motion',
]);
