import { normalizePath, resolveRoute } from './routes.js';

const DEFAULT_VIEWS = Object.freeze({});

/**
 * History-API router with one lazy tool mounted at a time.
 * Navigation work is queued so rapid back/forward presses cannot interleave mounts.
 */
export class Router {
  constructor({
    window: windowLike = globalThis.window,
    outlet,
    registry,
    autosave = null,
    views = DEFAULT_VIEWS,
    createToolContext = () => ({}),
    mountTool,
    onRouteChange = () => {},
    onLoading = () => {},
    renderError = null,
    onError = null,
    onFlushError = null,
    linkHandling = true,
  } = {}) {
    this.win = windowLike;
    this.outlet = outlet;
    this.registry = registry;
    this.autosave = autosave;
    this.views = views;
    this.createToolContext = createToolContext;
    this.mountTool = mountTool;
    this.onRouteChange = onRouteChange;
    this.onLoading = onLoading;
    this.renderError = renderError;
    this.onError = onError;
    this.onFlushError = onFlushError;
    this.linkHandling = linkHandling;

    this._queue = Promise.resolve();
    this._handle = null;
    this._controller = null;
    this._current = null;
    this._started = false;
    this._listeners = null;

    this._onPopState = () => {
      this._enqueue(this._path(), { focus: true, source: 'pop' });
    };
    this._onClick = (event) => this._handleClick(event);
  }

  get currentRoute() {
    return this._current;
  }

  _path() {
    return normalizePath(this.win?.location?.pathname ?? '/');
  }

  _enqueue(path, options = {}) {
    const run = async () => {
      try {
        return await this._render(path, options);
      } catch (error) {
        return this._showError(error, resolveRoute(path), options);
      }
    };
    const result = this._queue.then(run, run);
    this._queue = result.then(() => undefined, () => undefined);
    return result;
  }

  whenIdle() {
    return this._queue;
  }

  reload() {
    return this._enqueue(this._path(), { focus: true, source: 'reload' });
  }

  start() {
    if (this._started) return this._enqueue(this._path(), { initial: true, focus: false, source: 'start' });
    this._started = true;
    this._listeners = new AbortController();
    const { signal } = this._listeners;
    this.win.addEventListener('popstate', this._onPopState, { signal });
    if (this.linkHandling && this.win.document?.addEventListener) {
      this.win.document.addEventListener('click', this._onClick, { signal });
    }
    return this._enqueue(this._path(), { initial: true, focus: false, source: 'start' });
  }

  stop() {
    if (!this._started) return;
    this._started = false;
    this._listeners?.abort();
    this._listeners = null;
    this._teardown();
  }

  navigate(path, { replace = false } = {}) {
    if (!this.win) return Promise.resolve(false);
    const target = normalizePath(path);
    const current = this._path();
    if (target === current) {
      try { this.win.scrollTo?.({ top: 0, behavior: 'auto' }); } catch { /* scrolling is optional */ }
      return Promise.resolve(true);
    }
    try {
      if (replace) this.win.history.replaceState({ vireo: true }, '', target);
      else this.win.history.pushState({ vireo: true }, '', target);
    } catch {
      return Promise.resolve(false);
    }
    return this._enqueue(target, { focus: true, source: 'navigate' });
  }

  _handleClick(event) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    const target = event.target;
    const anchor = target && typeof target.closest === 'function' ? target.closest('a[data-route][href]') : null;
    if (!anchor) return;
    if (anchor.target && anchor.target !== '_self') return;
    if (anchor.hasAttribute('download')) return;
    let url;
    try {
      url = new URL(anchor.href, this.win.location.href);
    } catch {
      return;
    }
    if (url.origin !== this.win.location.origin) return;
    event.preventDefault();
    if (url.pathname === this.win.location.pathname && !url.search) return;
    this.navigate(`${url.pathname}${url.search}`);
  }

  async _leaveCurrent() {
    if (this._controller) {
      this._controller.abort();
      this._controller = null;
    }
    if (this._current?.name === 'tool' && this.autosave) {
      let result = { ok: true, failures: [] };
      try {
        result = await this.autosave.flushAll();
      } catch {
        result = { ok: false, failures: ['unknown'] };
      }
      if (!result.ok) {
        try { this.onFlushError?.(result); } catch { /* notifications must not block navigation */ }
      }
    }
    const handle = this._handle;
    this._handle = null;
    if (handle && typeof handle.destroy === 'function') {
      try {
        await handle.destroy();
      } catch (error) {
        try { this.onError?.(error, { route: this._current, phase: 'destroy' }); } catch { /* ignore */ }
      }
    }
  }

  _teardown() {
    this._leaveCurrent().catch(() => {});
  }

  _routeFor(path) {
    let route = resolveRoute(path);
    if (route.name === 'tool') {
      const entry = typeof this.registry?.get === 'function' ? this.registry.get(route.toolId) : null;
      if (!entry) route = { name: 'not-found', path: route.path };
    }
    return route;
  }

  async _render(path, options = {}) {
    await this._leaveCurrent();
    const route = this._routeFor(path);
    const controller = new AbortController();
    this._controller = controller;

    if (route.name === 'tool') {
      try { this.onLoading(route); } catch { /* loading UI is optional */ }
      let entry = null;
      try {
        entry = this.registry.get(route.toolId);
        const context = this.createToolContext({
          route,
          entry,
          signal: controller.signal,
          navigate: (nextPath, navigateOptions) => this.navigate(nextPath, navigateOptions),
        });
        const handle = await this.mountTool(entry, context);
        if (controller.signal.aborted) {
          try { await handle?.destroy?.(); } catch { /* already leaving */ }
          return false;
        }
        this._handle = handle;
      } catch (error) {
        return this._showError(error, route, options);
      }
    } else {
      const view = this.views[route.name];
      try {
        if (typeof view !== 'function') throw new Error(`No view is registered for "${route.name}".`);
        await view({
          outlet: this.outlet,
          route,
          signal: controller.signal,
          navigate: (nextPath, navigateOptions) => this.navigate(nextPath, navigateOptions),
        });
      } catch (error) {
        return this._showError(error, route, options);
      }
    }

    this._current = route;
    try {
      await this.onRouteChange(route, {
        focus: options.focus === true,
        initial: options.initial === true,
        source: options.source ?? 'navigate',
      });
    } catch (error) {
      try { this.onError?.(error, { route, phase: 'route-change' }); } catch { /* ignore */ }
    }
    return true;
  }

  async _showError(error, route, options = {}) {
    try { this.onError?.(error, { route, phase: 'render' }); } catch { /* ignore */ }
    this._controller = null;
    try {
      if (typeof this.renderError === 'function') {
        const node = await this.renderError(error, route);
        if (node) this.outlet.replaceChildren(node);
        else this.outlet.replaceChildren();
      } else {
        this.outlet?.replaceChildren?.();
      }
    } catch {
      // The fallback itself failed; leave the outlet empty instead of throwing again.
    }
    this._current = route;
    try {
      await this.onRouteChange(route, {
        focus: options.focus === true,
        initial: options.initial === true,
        source: options.source ?? 'navigate',
        error: true,
      });
    } catch { /* ignore */ }
    return false;
  }
}
