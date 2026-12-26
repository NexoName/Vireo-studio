import { h } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { describeCapabilities } from '../utils/capabilities.js';

function infoCard(iconName, title, text) {
  return h('article', { class: 'info-card' },
    h('span', { class: 'info-card__icon' }, icon(iconName, { size: 19 })),
    h('h2', { class: 'info-card__title', text: title }),
    h('p', { class: 'info-card__text', text }));
}

function proseList(items) {
  return h('ul', { class: 'prose-list' },
    items.map((item) => h('li', null, icon('check', { size: 17 }), h('span', { text: item }))));
}

/**
 * Privacy and about page. It describes the real behaviour of this build: local
 * processing, local storage, optional ads that are off by default and no network calls.
 */
export function createPrivacyView({ capabilities }) {
  return function renderPrivacy({ outlet }) {
    const capabilityItems = describeCapabilities(capabilities).map((item) => h('span', {
      class: 'capability',
      dataset: { capability: item.key, available: String(item.available) },
    },
    h('span', { class: 'capability__dot', attrs: { 'aria-hidden': 'true' } }),
    `${item.label}: ${item.available ? 'available' : 'not available'}`));

    const page = h('div', { class: 'page reading-page', dataset: { view: 'privacy' } });

    page.append(h('header', { class: 'privacy-intro' },
      h('p', { class: 'eyebrow' }, icon('shield', { size: 15 }), 'Privacy & about'),
      h('h1', { class: 'page-title', id: 'privacy-title', tabindex: '-1', text: 'Your work stays yours.' }),
      h('p', {
        class: 'page-lead',
        text: 'Vireo Studio is a local-first creative studio. There is no account and no backend. Photos, text and colors are processed in this browser, and drafts are saved on this device.',
      }),
      h('div', { class: 'home-hero__actions' },
        h('a', { class: 'btn btn--primary', href: '/settings', dataset: { route: '' } }, icon('settings', { size: 18 }), 'Review privacy settings'),
        h('a', { class: 'btn btn--ghost', href: '/', dataset: { route: '' } }, 'Back to the studio'))));

    page.append(h('div', { class: 'privacy-grid' },
      infoCard('lock', 'No account needed', 'Open the studio and start. There is no sign-up, cloud sync or profile to maintain.'),
      infoCard('image', 'Photos are not uploaded', 'Images are read inside your browser for previews and exports. They are never sent to a server or uploaded to storage.'),
      infoCard('share', 'You choose what leaves', 'Only a file you download or share leaves the app. Nothing is sent in the background.'),
      infoCard('info', 'Mock content is labelled', 'Social posts and chat memes are design mock-ups, not real platform posts. They are marked as mock in the studio, in share text and on exported posts. Do not use them to impersonate real people or brands.')));

    page.append(h('section', { class: 'prose-panel' },
      h('h2', { text: 'What this browser stores' }),
      proseList([
        'Settings in localStorage: theme, low-performance mode, credit-tag default and ad switches.',
        'Drafts and media in IndexedDB: your text, style choices, photos, wallpapers, clips and GIFs you add to the studios.',
        'An offline app-shell cache: the HTML, CSS, JavaScript and icons needed to open the app without a network. It is not personal data.',
      ]),
      h('p', { class: 'callout' }, h('strong', { text: 'No analytics, no trackers, no third-party fonts.' }),
        ' The app loads no runtime scripts from other domains. There is no server that receives your drafts, photos or usage history.')));

    page.append(h('section', { class: 'prose-panel' },
      h('h2', { text: 'Optional third-party ads' }),
      h('p', {
        text: 'Ads are off by default. The app reserves three containers for a future ad provider: ',
      }),
      h('p', null,
        h('code', { class: 'inline-code', text: 'ad-slot-top' }), ', ',
        h('code', { class: 'inline-code', text: 'ad-slot-inline' }), ' and ',
        h('code', { class: 'inline-code', text: 'ad-slot-footer' }),
        '. When ads are disabled, these containers stay hidden and take no space.'),
      h('p', {
        text: 'In this build, turning slots on in Settings only reveals empty, labelled containers. No ad network is connected, no ad script is loaded and no data is shared with a third party. If a later deployment connects an ad provider, that provider may receive standard technical data such as IP address, browser details and approximate location under its own policy. Check that policy before enabling ads.',
      }),
      h('p', {
        text: 'The app’s content security policy only allows scripts from this site, so a third-party ad script cannot run in this build even if one is requested.',
      })));

    page.append(h('section', { class: 'prose-panel' },
      h('h2', { text: 'Your controls' }),
      proseList([
        'Delete all local data from Settings. This removes drafts, stored photos, clips and settings from this browser.',
        'Switch the theme, low-performance mode, credit-tag default and reserved ad slots at any time in Settings.',
        'Uninstall the app from your device or clear this site’s data in your browser to remove the offline cache as well.',
        'Downloaded images are ordinary files on your device. Vireo Studio cannot delete them for you.',
      ])));

    page.append(h('section', { class: 'prose-panel' },
      h('h2', { text: 'Browser support and graceful fallbacks' }),
      h('p', {
        text: 'Vireo Studio targets current Chrome, Edge, Firefox and Safari on phones and computers. Features are detected at runtime, so a missing API never stops the studio from opening.',
      }),
      h('ul', { class: 'prose-list prose-list--plain' },
        h('li', null, icon('info', { size: 17 }), h('span', {
          text: 'File sharing is used only when the browser supports Web Share with files. Otherwise, Share saves the file for you to share manually. If a share sheet is blocked, the file is downloaded instead.',
        })),
        h('li', null, icon('info', { size: 17 }), h('span', {
          text: 'Clipboard writes are never assumed to succeed. If copying is blocked, a dialog shows the text selected so you can copy it yourself.',
        })),
        h('li', null, icon('info', { size: 17 }), h('span', {
          text: 'Drafts need IndexedDB. Without it, studios still open, but changes cannot be restored after a reload. Offline launch needs service workers.',
        }))),
      h('div', { class: 'capability-list', attrs: { 'aria-label': 'Capabilities on this device' } }, capabilityItems)));

    page.append(h('section', { class: 'prose-panel' },
      h('h2', { text: 'About Vireo Studio' }),
      h('p', {
        text: 'Vireo Studio is a local-first social media and meme studio, built with plain HTML, CSS and JavaScript modules. It has seven creative studios, local persistence, offline support and PNG and video export tools. Video recording is silent, and animated GIF export is not supported.',
      }),
      h('p', {
        text: 'The design uses original graphics and system fonts, so there are no licensed assets or third-party design dependencies.',
      }),
      h('div', { class: 'faq-list' },
        h('details', { class: 'faq-item' },
          h('summary', { text: 'Do I need an internet connection?' }),
          h('p', { text: 'No, after the first successful load. The service worker stores the app shell so the studio can open offline. Sharing to another app may still need the receiving app and network.' })),
        h('details', { class: 'faq-item' },
          h('summary', { text: 'Where are my drafts?' }),
          h('p', { text: 'In this browser’s IndexedDB on this device. They are not copied to other browsers, devices or profiles. Use Download PNG to move a finished image.' })),
        h('details', { class: 'faq-item' },
          h('summary', { text: 'Why does an update ask before restarting?' }),
          h('p', { text: 'A new version waits until you choose Update now. The app saves your latest changes first. If a draft cannot be saved, the update pauses so your edits are not interrupted.' })))));

    outlet.replaceChildren(page);
  };
}
