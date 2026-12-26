import { h } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { confirmDialog } from '../ui/dialog.js';
import { AD_SLOTS } from '../ui/ads.js';
import { switchControl } from '../tools/shared/controls.js';

function makePanel(title, hint, ...children) {
  return h('section', { class: 'panel settings-section' },
    h('div', { class: 'panel__head' },
      h('div', null,
        h('h2', { class: 'panel__title', text: title }),
        hint ? h('p', { class: 'panel__hint', text: hint }) : null)),
    ...children);
}

/**
 * Settings view. Every control writes through SettingsStore, which validates,
 * persists and emits a change event that theme and ad slots listen to.
 */
export function createSettingsView({ settings, drafts, notify, onCleared }) {
  return async function renderSettings({ outlet, signal }) {
    let draftCount = '…';
    try {
      const list = await drafts.listDrafts();
      draftCount = String(list.length);
    } catch {
      draftCount = 'Unavailable';
    }
    if (signal?.aborted) return;

    const persist = (result) => {
      if (!result.persisted) {
        notify({
          type: 'error',
          title: 'Setting not saved',
          message: 'This browser blocked local storage. The change works in this tab only.',
        });
      }
      return result;
    };

    const current = settings.get();
    const page = h('div', { class: 'page settings-page', dataset: { view: 'settings' } });
    page.append(h('header', { class: 'page-head' },
      h('div', { class: 'page-head__meta' },
        h('span', { class: 'eyebrow', text: 'Preferences' })),
      h('h1', { class: 'page-title', id: 'settings-title', tabindex: '-1', text: 'Settings' }),
      h('p', {
        class: 'page-lead',
        text: 'Tune how Vireo Studio looks, exports and stores your work. Changes take effect at once and stay in this browser.',
      })));

    const layout = h('div', { class: 'settings-layout' });

    // ---------- Appearance ----------
    const themeOptions = [
      { id: 'system', label: 'System', desc: 'Follow this device', icon: 'monitor' },
      { id: 'dark', label: 'Dark', desc: 'True-black AMOLED', icon: 'moon' },
      { id: 'light', label: 'Light', desc: 'Warm paper', icon: 'sun' },
    ];
    const themeChoices = themeOptions.map((option) => {
      const inputId = `theme-${option.id}`;
      const input = h('input', {
        id: inputId,
        type: 'radio',
        name: 'theme',
        class: 'choice__input',
        value: option.id,
        checked: current.theme === option.id,
      });
      input.addEventListener('change', () => {
        if (!input.checked) return;
        persist(settings.update({ theme: option.id }));
      }, { signal });
      return h('label', { class: 'choice', htmlFor: inputId },
        input,
        h('span', { class: 'choice__icon' }, icon(option.icon, { size: 16 })),
        h('span', { class: 'choice__body' },
          h('span', { class: 'choice__label', text: option.label }),
          h('span', { class: 'choice__desc', text: option.desc })));
    });

    const themeFieldset = h('fieldset', { class: 'fieldset' },
      h('legend', { class: 'field__label', text: 'Theme' }),
      h('div', { class: 'choice-grid choice-grid--theme' }, themeChoices));

    const lowPerf = switchControl({
      id: 'setting-low-performance',
      label: 'Low-performance mode',
      description: 'Turns off motion, blur and high-resolution canvas previews. Use it on older phones to save memory and battery.',
      checked: current.lowPerformance,
      signal,
      onChange: (checked) => persist(settings.update({ lowPerformance: checked })),
    });

    layout.append(makePanel(
      'Appearance',
      'Dark mode uses pure black for AMOLED screens. System follows your device setting. The light theme is optional.',
      themeFieldset,
      h('div', { class: 'settings-divider' }),
      lowPerf.element,
    ));

    // ---------- Exports ----------
    const creditSwitch = switchControl({
      id: 'setting-credit',
      label: 'Credit tag on new drafts',
      description: 'New drafts start with the optional “Made with Vireo Studio” tag switched on only when this setting is on. It is off by default. Existing drafts keep their own choice, and you can switch the tag inside any studio.',
      checked: current.creditTag,
      signal,
      onChange: (checked) => persist(settings.update({ creditTag: checked })),
    });

    layout.append(makePanel(
      'Exports',
      'Defaults for new work only. Nothing changes in drafts you already started.',
      creditSwitch.element,
    ));

    // ---------- Ads ----------
    const adsNow = current.ads;
    const adSlotsWrap = h('div', {
      class: `ad-subslots${adsNow.enabled ? '' : ' ad-subslots--disabled'}`,
      attrs: { role: 'group', 'aria-label': 'Ad placements', 'aria-disabled': String(!adsNow.enabled) },
    });
    const adDescriptions = {
      top: 'Reserved space above the main content.',
      inline: 'Reserved space below the main content and above the footer.',
      footer: 'Reserved space below the footer.',
    };
    const subslotSwitches = AD_SLOTS.map((slot) => {
      const control = switchControl({
        id: `setting-ads-${slot.key}`,
        label: slot.label,
        description: adDescriptions[slot.key],
        checked: adsNow.slots[slot.key],
        disabled: !adsNow.enabled,
        signal,
        onChange: (checked) => {
          persist(settings.update({ ads: { slots: { [slot.key]: checked } } }));
        },
      });
      adSlotsWrap.append(control.element);
      return control;
    });

    const adsSwitch = switchControl({
      id: 'setting-ads-enabled',
      label: 'Reserved ad slots',
      description: 'Off by default. This build makes no third-party ad requests. Turn this on only to show the reserved containers. No ad network is connected.',
      checked: adsNow.enabled,
      signal,
      onChange: (checked) => {
        const result = persist(settings.update({ ads: { enabled: checked } }));
        const enabled = result.settings.ads.enabled;
        for (const control of subslotSwitches) control.setDisabled(!enabled);
        adSlotsWrap.classList.toggle('ad-subslots--disabled', !enabled);
        adSlotsWrap.setAttribute('aria-disabled', String(!enabled));
      },
    });

    const adLegend = h('p', { class: 'ad-slot-legend' },
      'Container IDs: ',
      AD_SLOTS.map((slot, index) => [
        index > 0 ? ' · ' : '',
        h('code', { text: slot.id }),
      ]));

    layout.append(makePanel(
      'Ads',
      'Ads are optional and disabled by default. When enabled, only labelled reserved containers appear.',
      adsSwitch.element,
      adSlotsWrap,
      adLegend,
    ));

    // ---------- Local data ----------
    const clearButton = h('button', {
      id: 'clear-data-button',
      class: 'btn btn--danger',
      type: 'button',
    }, icon('trash', { size: 18 }), 'Delete all local data');

    const storageNote = h('p', { class: 'studio-footnote' });

    clearButton.addEventListener('click', async () => {
      const confirmed = await confirmDialog({
        title: 'Delete all local data?',
        description: 'This removes every draft, stored photo, clip and setting from this browser. It cannot be undone. Files you already downloaded are not affected.',
        confirmLabel: 'Delete everything',
        cancelLabel: 'Keep my data',
        danger: true,
      });
      if (!confirmed) return;

      clearButton.disabled = true;
      try {
        await drafts.clearAll();
        settings.reset();
        settings.clearPersisted();
        storageNote.textContent = 'Local data deleted.';
        notify({
          type: 'success',
          title: 'Local data deleted',
          message: 'Your drafts, photos and settings were removed from this browser.',
        });
        try { onCleared?.(); } catch { /* navigation is best effort */ }
      } catch (error) {
        clearButton.disabled = false;
        notify({
          type: 'error',
          title: 'Data not deleted',
          message: error?.code === 'quota'
            ? 'The browser refused to clear local storage. Close other Vireo Studio tabs and try again.'
            : 'Local data could not be cleared. Close other Vireo Studio tabs and try again.',
        });
      }
    }, { signal });

    const dataPanel = makePanel(
      'Local data',
      'Drafts, photos and settings live only in this browser. The offline app shell is stored separately and is not personal data.',
      h('div', { class: 'data-stats' },
        h('div', { class: 'data-stat' },
          h('span', { class: 'data-stat__value', id: 'settings-draft-count', text: draftCount }),
          h('span', { class: 'data-stat__label', text: 'Saved drafts' })),
        h('div', { class: 'data-stat' },
          h('span', { class: 'data-stat__value', text: 'None' }),
          h('span', { class: 'data-stat__label', text: 'Data sent to servers' }))),
      h('div', { class: 'home-hero__actions' }, clearButton),
      storageNote,
    );
    dataPanel.classList.add('panel--danger');
    layout.append(dataPanel);

    layout.append(h('p', { class: 'settings-footnote' },
      icon('lock', { size: 15 }),
      'Settings are saved in this browser only. They are never sent to a server.'));

    page.append(layout);
    outlet.replaceChildren(page);
  };
}
