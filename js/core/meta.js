import { SITE_URL, resolveSiteOrigin } from '../config/site.js';
import { getTool } from './tool-registry.js';

export const HOME_TITLE = 'Vireo Studio · Local-first social media and meme studio';
export const HOME_DESCRIPTION = 'Vireo Studio is a premium, local-first social media and meme studio. Make posts, stories, thumbnails, carousels and captions. Your drafts and photos stay on your device.';
export const OG_IMAGE_PATH = '/assets/icons/icon-512.png';
export const ROBOTS_INDEX = 'index,follow';
export const ROBOTS_NOINDEX = 'noindex,nofollow';

const ROUTE_META = Object.freeze({
  home: {
    title: HOME_TITLE,
    description: HOME_DESCRIPTION,
    robots: ROBOTS_INDEX,
  },
  settings: {
    title: 'Settings · Vireo Studio',
    description: 'Manage appearance, low-performance mode, credit-tag defaults, ad placeholders and local data in Vireo Studio.',
    robots: ROBOTS_NOINDEX,
  },
  privacy: {
    title: 'Privacy and about · Vireo Studio',
    description: 'How Vireo Studio handles your photos, drafts and local data. No account, no uploads, no analytics and no backend.',
    robots: ROBOTS_INDEX,
  },
  'not-found': {
    title: 'Page not found · Vireo Studio',
    description: 'This page does not exist in Vireo Studio.',
    robots: ROBOTS_NOINDEX,
  },
});

/**
 * Pure metadata for a route. Unknown tool ids fall back to the not-found entry
 * so an unfinished studio is never indexed.
 */
export function buildRouteMeta(route, { siteUrl = SITE_URL, location } = {}) {
  const name = route?.name ?? 'not-found';
  const path = typeof route?.path === 'string' && route.path.startsWith('/') ? route.path : '/';
  let entry;
  if (name === 'tool') {
    const tool = getTool(route?.toolId);
    if (!tool) {
      entry = ROUTE_META['not-found'];
    } else {
      entry = {
        title: `${tool.name} · Vireo Studio`,
        description: tool.description,
        robots: ROBOTS_INDEX,
      };
    }
  } else {
    entry = ROUTE_META[name] ?? ROUTE_META['not-found'];
  }
  const origin = resolveSiteOrigin({ configured: siteUrl, location });
  const image = origin ? `${origin}${OG_IMAGE_PATH}` : OG_IMAGE_PATH;
  return {
    title: entry.title,
    description: entry.description,
    robots: entry.robots,
    path,
    canonical: origin ? `${origin}${path}` : path,
    url: origin ? `${origin}${path}` : path,
    image,
    siteName: 'Vireo Studio',
    type: 'website',
  };
}

function setMetaContent(doc, kind, key, value) {
  const selector = kind === 'name' ? `meta[name="${key}"]` : `meta[property="${key}"]`;
  let element = null;
  try {
    element = typeof doc.querySelector === 'function' ? doc.querySelector(selector) : null;
  } catch {
    element = null;
  }
  if (!element) {
    if (!doc.head || typeof doc.createElement !== 'function') return;
    element = doc.createElement('meta');
    element.setAttribute(kind, key);
    doc.head.append(element);
  }
  element.setAttribute('content', value);
}

function setCanonical(doc, href) {
  let link = null;
  try {
    link = typeof doc.querySelector === 'function' ? doc.querySelector('link[rel="canonical"]') : null;
  } catch {
    link = null;
  }
  if (!link) {
    if (!doc.head || typeof doc.createElement !== 'function') return;
    link = doc.createElement('link');
    link.setAttribute('rel', 'canonical');
    doc.head.append(link);
  }
  link.setAttribute('href', href);
}

/**
 * Apply route metadata to the document head. Only fixed keys are updated and
 * all values are set as attributes, so user text never enters markup.
 */
export function applyDocumentMeta(doc, route, { siteUrl = SITE_URL, location } = {}) {
  if (!doc) return null;
  const meta = buildRouteMeta(route, { siteUrl, location });
  try { doc.title = meta.title; } catch { /* title is best effort */ }
  setMetaContent(doc, 'name', 'description', meta.description);
  setMetaContent(doc, 'name', 'robots', meta.robots);
  setMetaContent(doc, 'property', 'og:title', meta.title);
  setMetaContent(doc, 'property', 'og:description', meta.description);
  setMetaContent(doc, 'property', 'og:url', meta.url);
  setMetaContent(doc, 'property', 'og:image', meta.image);
  setMetaContent(doc, 'property', 'og:type', meta.type);
  setMetaContent(doc, 'property', 'og:site_name', meta.siteName);
  setMetaContent(doc, 'name', 'twitter:card', 'summary');
  setMetaContent(doc, 'name', 'twitter:title', meta.title);
  setMetaContent(doc, 'name', 'twitter:description', meta.description);
  setMetaContent(doc, 'name', 'twitter:image', meta.image);
  setCanonical(doc, meta.canonical);
  return meta;
}
