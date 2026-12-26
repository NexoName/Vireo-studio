import { h } from '../ui/dom.js';
import { icon } from '../ui/icons.js';

export function renderNotFound({ outlet }) {
  const page = h('div', { class: 'page', dataset: { view: 'not-found' } },
    h('section', { class: 'empty-state', attrs: { 'aria-labelledby': 'not-found-title' } },
      h('p', { class: 'empty-state__code', text: '404' }),
      h('span', { class: 'privacy-band__icon' }, icon('image', { size: 22 })),
      h('h1', { class: 'empty-state__title', id: 'not-found-title', tabindex: '-1', text: 'This page slipped off the board.' }),
      h('p', {
        class: 'empty-state__text',
        text: 'The address does not match a studio, setting or page in Vireo Studio. Your saved drafts are still on this device.',
      }),
      h('a', { class: 'btn btn--primary', href: '/', dataset: { route: '' } },
        icon('home', { size: 18 }), 'Back to the studio')));
  outlet.replaceChildren(page);
}
