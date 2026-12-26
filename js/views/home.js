import { h, isPlainObject } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { getTool, listTools, toolCount } from '../core/tool-registry.js';
import { toolPath } from '../core/routes.js';
import { formatRelativeTime } from '../utils/format.js';

function draftSummary(draft, entry) {
  const state = isPlainObject(draft?.payload?.state) ? draft.payload.state : {};
  let candidate = '';
  switch (entry.id) {
    case 'fontlab': candidate = state.text; break;
    case 'symbols': candidate = state.bioText; break;
    case 'aura': candidate = state.subject; break;
    case 'post': candidate = state.text || state.name; break;
    case 'chat':
      candidate = state.contactName || (Array.isArray(state.messages) ? state.messages.find((message) => message?.text)?.text : '');
      break;
    case 'fried':
      candidate = (Array.isArray(state.layers) ? state.layers.find((layer) => layer?.text)?.text : '') || state.imageName;
      break;
    case 'motion': candidate = state.caption || state.sourceName; break;
    default: candidate = '';
  }
  return typeof candidate === 'string' && candidate.trim() ? candidate.trim() : 'Saved draft';
}

const FEATURED_TOOL_ID = 'fontlab';

function makeToolCard(entry, index) {
  const card = h('li', null,
    h('a', {
      class: 'tool-card',
      href: toolPath(entry.id),
      dataset: { route: '', tool: entry.id },
    },
    h('div', { class: 'tool-card__top' },
      h('span', { class: 'tool-card__icon' }, icon(entry.icon, { size: 22 })),
      h('span', { class: 'tool-card__index', text: String(index + 1).padStart(2, '0') })),
    h('h3', { class: 'tool-card__title', text: entry.name }),
    h('p', { class: 'tool-card__tagline', text: entry.tagline }),
    h('span', { class: 'tool-card__foot' },
      h('span', { text: entry.workflow }),
      h('span', { class: 'tool-card__arrow' }, icon('arrow-right', { size: 16 })))));
  card.querySelector('.tool-card').style.setProperty('--tool-accent', entry.accent);
  return card;
}

function makeRecentItem(draft, entry) {
  const timestamp = Number(draft.updatedAt) || 0;
  let dateTime = '';
  try { dateTime = new Date(timestamp).toISOString(); } catch { dateTime = ''; }
  const link = h('a', {
    class: 'recent-item',
    href: toolPath(entry.id),
    dataset: { route: '', tool: entry.id },
  },
  h('span', { class: 'recent-item__icon' }, icon(entry.icon, { size: 19 })),
  h('span', { class: 'recent-item__body' },
    h('span', { class: 'recent-item__title', text: draftSummary(draft, entry) }),
    h('span', { class: 'recent-item__meta', text: entry.name })),
  h('time', {
    class: 'recent-item__time',
    text: formatRelativeTime(timestamp),
    ...(dateTime ? { dateTime } : {}),
  }));
  link.style.setProperty('--tool-accent', entry.accent);
  return link;
}

/**
 * Home overview. It never renders user content as HTML: draft summaries become
 * text nodes through h().
 */
export function createHomeView({ drafts }) {
  return async function renderHome({ outlet, signal }) {
    const tools = listTools();
    const page = h('div', { class: 'page home-page', dataset: { view: 'home' } });

    // ---------- Hero ----------
    const hero = h('section', { class: 'home-hero', attrs: { 'aria-labelledby': 'home-title' } },
      h('div', { class: 'home-hero__content' },
        h('p', { class: 'eyebrow' }, icon('sparkles', { size: 15 }), 'Local-first creative studio'),
        h('h1', { class: 'home-hero__title', id: 'home-title', tabindex: '-1' },
          'Make the internet ',
          h('em', { text: 'say it better.' })),
        h('p', {
          class: 'home-hero__lead',
          text: 'Vireo Studio turns quick ideas into cursed fonts, fake posts, chat memes, aura cards, deep-fried memes and captioned clips. Everything runs in your browser, so your photos and drafts stay on your device.',
        }),
        h('div', { class: 'home-hero__actions' },
          h('a', {
            class: 'btn btn--primary',
            href: toolPath(getTool(FEATURED_TOOL_ID)?.id ?? listTools()[0].id),
            dataset: { route: '' },
          }, icon(FEATURED_TOOL_ID, { size: 18 }), 'Open Font Lab'),
          h('a', {
            class: 'btn btn--ghost',
            href: '/privacy',
            dataset: { route: '' },
          }, icon('shield', { size: 18 }), 'How your data stays yours')),
        h('dl', { class: 'home-hero__stats' },
          h('div', { class: 'stat' },
            h('dt', { class: 'stat__label', text: 'Creative studios' }),
            h('dd', { class: 'stat__value', text: String(toolCount()) })),
          h('div', { class: 'stat' },
            h('dt', { class: 'stat__label', text: 'Uploads to a server' }),
            h('dd', { class: 'stat__value', text: '0' })),
          h('div', { class: 'stat' },
            h('dt', { class: 'stat__label', text: 'Drafts on this device' }),
            h('dd', { class: 'stat__value', text: '100%' })))));

    // ---------- Tool grid ----------
    const grid = h('ul', { class: 'tool-grid' }, tools.map((entry, index) => makeToolCard(entry, index)));
    const toolsSection = h('section', { class: 'home-section', attrs: { 'aria-labelledby': 'tools-title' } },
      h('div', { class: 'section-head' },
        h('div', null,
          h('p', { class: 'eyebrow', text: 'The studio floor' }),
          h('h2', { class: 'section-title', id: 'tools-title', text: 'Seven small studios. No sign-up.' }),
          h('p', { class: 'section-sub', text: 'Each one handles a useful job today. Open a studio and your work saves as you go.' }))),
      grid);

    // ---------- Recent drafts ----------
    let recentDrafts = [];
    let draftsAvailable = true;
    try {
      recentDrafts = await drafts.listDrafts();
    } catch {
      draftsAvailable = false;
    }
    if (signal?.aborted) return;

    const recentBody = h('div', { class: 'recent-list', id: 'recent-drafts-body' });
    if (!draftsAvailable) {
      recentBody.replaceChildren(h('p', { class: 'recent-empty' },
        icon('alert', { size: 18 }),
        'Drafts cannot be read in this browser right now. You can still use the studios, but new work may not be saved after you close the tab.'));
    } else {
      const known = recentDrafts
        .map((draft) => ({ draft, entry: getTool(draft.toolId) }))
        .filter(({ entry }) => Boolean(entry))
        .slice(0, 3);
      if (known.length === 0) {
        recentBody.replaceChildren(h('p', { class: 'recent-empty' },
          icon('sparkles', { size: 18 }),
          'Nothing saved yet. Open a studio and your first draft will appear here after you make a change.'));
      } else {
        recentBody.replaceChildren(...known.map(({ draft, entry }) => makeRecentItem(draft, entry)));
      }
    }
    const recentSection = h('section', { class: 'home-section', attrs: { 'aria-labelledby': 'recent-title' } },
      h('div', { class: 'section-head' },
        h('div', null,
          h('p', { class: 'eyebrow', text: 'Your device' }),
          h('h2', { class: 'section-title', id: 'recent-title', text: 'Pick up where you left off.' }),
          h('p', { class: 'section-sub', text: 'Recent drafts stored in this browser.' }))),
      recentBody);

    // ---------- Privacy band ----------
    const privacySection = h('section', { class: 'home-section', attrs: { 'aria-label': 'Privacy summary' } },
      h('div', { class: 'privacy-band' },
        h('span', { class: 'privacy-band__icon' }, icon('shield', { size: 22 })),
        h('div', { class: 'privacy-band__body' },
          h('h2', { class: 'privacy-band__title', text: 'Your camera roll stays yours.' }),
          h('p', {
            class: 'privacy-band__text',
            text: 'Photos are read in this browser and saved only to this device. There is no account, no analytics and no background upload. Ads are off by default.',
          })),
        h('a', { class: 'btn btn--ghost btn--small', href: '/privacy', dataset: { route: '' } }, 'Read the privacy note')));

    page.append(hero, toolsSection, recentSection, privacySection);
    outlet.replaceChildren(page);
  };
}
