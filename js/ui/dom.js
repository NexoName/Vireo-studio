/**
 * Safe DOM builder. Strings always become text nodes; this codebase never assigns
 * user-controlled markup to innerHTML.
 */
export function h(tag, props = {}, ...children) {
  const safeProps = props ?? {};
  const doc = safeProps.ownerDocument ?? globalThis.document;
  if (!doc || typeof doc.createElement !== 'function') {
    throw new Error('A document is required to build DOM nodes.');
  }
  const element = doc.createElement(tag);
  const { ownerDocument: _owner, class: className, text, dataset, attrs, style, on, ...rest } = safeProps;

  if (className) element.className = className;
  if (text !== undefined && text !== null) element.textContent = String(text);

  if (dataset) {
    for (const [key, value] of Object.entries(dataset)) {
      if (value !== undefined && value !== null) element.dataset[key] = String(value);
    }
  }
  if (attrs) {
    for (const [key, value] of Object.entries(attrs)) {
      if (value === false || value === undefined || value === null) continue;
      element.setAttribute(key, value === true ? '' : String(value));
    }
  }
  if (style) {
    for (const [key, value] of Object.entries(style)) {
      if (value === undefined || value === null) continue;
      if (key.includes('-')) element.style.setProperty(key, String(value));
      else element.style[key] = String(value);
    }
  }
  if (on) {
    for (const [eventName, handler] of Object.entries(on)) {
      if (typeof handler === 'function') element.addEventListener(eventName, handler);
    }
  }
  for (const [key, value] of Object.entries(rest)) {
    if (value === undefined) continue;
    if (key in element) {
      try { element[key] = value; } catch { element.setAttribute(key, String(value)); }
    } else if (value === true) {
      element.setAttribute(key, '');
    } else if (value !== false && value !== null) {
      element.setAttribute(key, String(value));
    }
  }

  appendChildren(element, children);
  return element;
}

export function appendChildren(parent, children) {
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false || child === true) continue;
    if (typeof child === 'string' || typeof child === 'number') {
      parent.append(parent.ownerDocument.createTextNode(String(child)));
    } else {
      parent.append(child);
    }
  }
  return parent;
}

export function clearElement(element) {
  while (element.firstChild) element.removeChild(element.firstChild);
  return element;
}

export function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function setText(element, value) {
  if (element) element.textContent = value === undefined || value === null ? '' : String(value);
}

export function on(target, type, handler, options = {}) {
  target.addEventListener(type, handler, options);
  return () => target.removeEventListener(type, handler, options);
}
