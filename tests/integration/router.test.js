import test from 'node:test';
import assert from 'node:assert/strict';
import { Router } from '../../js/core/router.js';
import { mountTool } from '../../js/core/tool-lifecycle.js';

class FakeHistory {
  constructor(win) {
    this.win = win;
    this.entries = [win.location.pathname];
    this.index = 0;
  }

  pushState(_state, _title, url) {
    this.entries.splice(this.index + 1);
    this.entries.push(url);
    this.index = this.entries.length - 1;
    this.win.setPath(url);
  }

  replaceState(_state, _title, url) {
    this.entries[this.index] = url;
    this.win.setPath(url);
  }

  back() {
    if (this.index <= 0) return;
    this.index -= 1;
    this.win.setPath(this.entries[this.index]);
    this.win.dispatchEvent(new Event('popstate'));
  }

  forward() {
    if (this.index >= this.entries.length - 1) return;
    this.index += 1;
    this.win.setPath(this.entries[this.index]);
    this.win.dispatchEvent(new Event('popstate'));
  }
}

class FakeWindow extends EventTarget {
  constructor(pathname = '/') {
    super();
    this.location = { origin: 'http://localhost', pathname, href: `http://localhost${pathname}` };
    this.history = new FakeHistory(this);
    this.document = new EventTarget();
    this.scrollCalls = [];
  }

  setPath(url) {
    const parsed = new URL(url, 'http://localhost');
    this.location.pathname = parsed.pathname;
    this.location.href = parsed.href;
  }

  scrollTo(options) {
    this.scrollCalls.push(options);
  }
}

class FakeOutlet {
  constructor() {
    this.children = [];
  }

  replaceChildren(...nodes) {
    this.children = nodes;
  }
}

function makeEntry(id, calls, state = {}) {
  const entry = {
    id,
    name: id.charAt(0).toUpperCase() + id.slice(1),
    category: 'Test studio',
    accent: '#ff7a59',
    icon: 'meme',
    accentSet: state,
    async load() {
      calls.push(`load:${id}`);
      if (state.failLoad) throw new Error('load failed');
      return {
        default: {
          id,
          async mount(context) {
            calls.push(`mount:${id}`);
            state.lastSignal = context.signal;
            state.lastTool = context.tool;
            state.lastDefinition = context.definition;
            context.root.replaceChildren({ kind: 'tool', id });
            return {
              async destroy() {
                calls.push(`destroy:${id}`);
                if (state.failDestroy) throw new Error('destroy failed');
              },
            };
          },
        },
      };
    },
  };
  return entry;
}

function makeHarness({ pathname = '/' } = {}) {
  const calls = [];
  const errors = [];
  const routeEvents = [];
  const states = {
    meme: {},
    post: {},
    broken: { failLoad: true },
  };
  const entries = {
    meme: makeEntry('meme', calls, states.meme),
    post: makeEntry('post', calls, states.post),
    broken: makeEntry('broken', calls, states.broken),
  };
  const window = new FakeWindow(pathname);
  const outlet = new FakeOutlet();
  const views = {
    home: async ({ outlet: target }) => { calls.push('view:home'); target.replaceChildren({ kind: 'view', name: 'home' }); },
    settings: async ({ outlet: target }) => { calls.push('view:settings'); target.replaceChildren({ kind: 'view', name: 'settings' }); },
    privacy: async ({ outlet: target }) => { calls.push('view:privacy'); target.replaceChildren({ kind: 'view', name: 'privacy' }); },
    'not-found': async ({ outlet: target }) => { calls.push('view:not-found'); target.replaceChildren({ kind: 'view', name: 'not-found' }); },
  };
  let flushResult = { ok: true, failures: [] };
  const autosave = {
    async flushAll() {
      calls.push('flushAll');
      return flushResult;
    },
  };
  const router = new Router({
    window,
    outlet,
    registry: { get: (id) => entries[id] ?? null, list: () => Object.values(entries) },
    autosave,
    views,
    mountTool,
    createToolContext: ({ entry, signal, navigate }) => ({
      root: outlet,
      tool: entry,
      signal,
      navigate,
    }),
    onLoading: (route) => calls.push(`loading:${route.toolId}`),
    onRouteChange: (route, options) => routeEvents.push({ route, options }),
    onError: (error, info) => errors.push({ error, info }),
    onFlushError: (result) => calls.push(`flushError:${result.failures.join(',')}`),
    renderError: async (_error, route) => ({ kind: 'error', path: route.path }),
    linkHandling: false,
  });
  return {
    router, window, outlet, calls, errors, routeEvents, entries, states, views,
    setFlushResult(next) { flushResult = next; },
  };
}

test('router starts at home and lazy-loads a tool only when its route is visited', async () => {
  const h = makeHarness();
  await h.router.start();

  assert.deepEqual(h.outlet.children, [{ kind: 'view', name: 'home' }]);
  assert.equal(h.router.currentRoute.name, 'home');
  assert.equal(h.routeEvents[0].options.initial, true);
  assert.equal(h.routeEvents[0].options.focus, false);
  assert.equal(h.calls.some((entry) => entry.startsWith('load:')), false, 'no tool module loads at startup');
  assert.equal(h.window.location.pathname, '/');

  const changed = await h.router.navigate('/studio/meme');
  assert.equal(changed, true);
  assert.deepEqual(h.outlet.children, [{ kind: 'tool', id: 'meme' }]);
  assert.equal(h.router.currentRoute.toolId, 'meme');
  assert.equal(h.window.location.pathname, '/studio/meme');
  assert.deepEqual(h.window.history.entries, ['/', '/studio/meme']);
  assert.deepEqual(
    h.calls.filter((entry) => entry.includes('meme')),
    ['loading:meme', 'load:meme', 'mount:meme'],
    'expect one lazy load and one mount, in order',
  );
  assert.equal(h.states.meme.lastTool.id, 'meme');
  assert.equal(h.states.meme.lastTool.name, 'Meme');
  assert.equal(h.states.meme.lastDefinition.id, 'meme');
  assert.equal(h.states.meme.lastSignal.aborted, false);
  const lastEvent = h.routeEvents.at(-1);
  assert.equal(lastEvent.options.focus, true);
  assert.equal(lastEvent.options.source, 'navigate');
});

test('router cleans up the old tool before mounting the next one', async () => {
  const h = makeHarness();
  await h.router.start();
  await h.router.navigate('/studio/meme');
  h.calls.length = 0;

  await h.router.navigate('/studio/post');
  const order = ['flushAll', 'destroy:meme', 'loading:post', 'load:post', 'mount:post'];
  const positions = order.map((entry) => h.calls.indexOf(entry));
  assert.ok(positions.every((position) => position >= 0), `expected ${order.join(' -> ')} in ${h.calls.join(', ')}`);
  assert.deepEqual([...positions].sort((a, b) => a - b), positions, `out-of-order calls: ${h.calls.join(', ')}`);
  assert.equal(h.states.meme.lastSignal.aborted, true, 'tool AbortSignal fires when leaving');
  assert.deepEqual(h.window.history.entries, ['/', '/studio/meme', '/studio/post']);
});

test('browser back and forward re-render views and remount tools', async () => {
  const h = makeHarness();
  await h.router.start();
  await h.router.navigate('/studio/meme');
  await h.router.navigate('/studio/post');

  h.window.history.back();
  await h.router.whenIdle();
  assert.deepEqual(h.outlet.children, [{ kind: 'tool', id: 'meme' }]);
  assert.equal(h.window.location.pathname, '/studio/meme');
  assert.equal(h.routeEvents.at(-1).options.source, 'pop');
  assert.equal(h.routeEvents.at(-1).options.focus, true);
  assert.equal(h.calls.filter((entry) => entry === 'mount:meme').length, 2);

  h.window.history.back();
  await h.router.whenIdle();
  assert.deepEqual(h.outlet.children, [{ kind: 'view', name: 'home' }]);
  assert.equal(h.calls.at(-1), 'view:home');

  h.window.history.forward();
  await h.router.whenIdle();
  assert.deepEqual(h.outlet.children, [{ kind: 'tool', id: 'meme' }]);
  assert.equal(h.window.location.pathname, '/studio/meme');
  assert.equal(h.calls.filter((entry) => entry === 'mount:meme').length, 3);
});

test('navigating to the current path does not re-render', async () => {
  const h = makeHarness();
  await h.router.start();
  const before = h.routeEvents.length;
  assert.equal(await h.router.navigate('/'), true);
  assert.equal(h.routeEvents.length, before);
  assert.equal(h.calls.filter((entry) => entry === 'view:home').length, 1);
});

test('unknown tool ids resolve to the not-found view without loading a tool', async () => {
  const h = makeHarness();
  await h.router.start();
  const result = await h.router.navigate('/studio/does-not-exist');
  assert.equal(result, true);
  assert.deepEqual(h.outlet.children, [{ kind: 'view', name: 'not-found' }]);
  assert.equal(h.router.currentRoute.name, 'not-found');
  assert.equal(h.calls.some((entry) => entry.includes('does-not-exist')), false);
});

test('a failed autosave flush before leaving is reported and navigation still completes', async () => {
  const h = makeHarness();
  await h.router.start();
  await h.router.navigate('/studio/meme');
  h.calls.length = 0;
  h.setFlushResult({ ok: false, failures: ['meme'] });

  await h.router.navigate('/studio/post');
  assert.equal(h.calls.includes('flushError:meme'), true);
  const flushIndex = h.calls.indexOf('flushAll');
  const destroyIndex = h.calls.indexOf('destroy:meme');
  assert.ok(flushIndex >= 0 && destroyIndex > flushIndex);
  assert.deepEqual(h.outlet.children, [{ kind: 'tool', id: 'post' }]);
  assert.deepEqual(h.errors, [], 'the failing flush is reported through onFlushError, not the destroy error path');
});

test('a load failure renders the error boundary and reload can retry successfully', async () => {
  const h = makeHarness();
  await h.router.start();
  const failed = await h.router.navigate('/studio/broken');
  assert.equal(failed, false);
  assert.deepEqual(h.outlet.children, [{ kind: 'error', path: '/studio/broken' }]);
  assert.equal(h.errors.length, 1);
  assert.equal(h.errors[0].info.phase, 'render');
  assert.equal(h.routeEvents.at(-1).options.error, true);
  assert.equal(h.routeEvents.at(-1).route.toolId, 'broken');

  h.states.broken.failLoad = false;
  const retried = await h.router.reload();
  assert.equal(retried, true);
  assert.deepEqual(h.outlet.children, [{ kind: 'tool', id: 'broken' }]);
  assert.equal(h.errors.length, 1);
});

test('a view failure renders the error boundary instead of rejecting', async () => {
  const h = makeHarness();
  await h.router.start();
  h.views.settings = async () => { throw new Error('view exploded'); };
  const result = await h.router.navigate('/settings');
  assert.equal(result, false);
  assert.deepEqual(h.outlet.children, [{ kind: 'error', path: '/settings' }]);
  assert.equal(h.errors.length, 1);
  assert.equal(h.errors[0].info.phase, 'render');
});

test('a throwing destroy is contained and does not stop the next route', async () => {
  const h = makeHarness();
  await h.router.start();
  await h.router.navigate('/studio/meme');
  h.states.meme.failDestroy = true;
  const result = await h.router.navigate('/settings');
  assert.equal(result, true);
  assert.deepEqual(h.outlet.children, [{ kind: 'view', name: 'settings' }]);
  assert.equal(h.errors.length, 1);
  assert.equal(h.errors[0].info.phase, 'destroy');
});
