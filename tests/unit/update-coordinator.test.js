import test from 'node:test';
import assert from 'node:assert/strict';
import { createUpdateCoordinator } from '../../js/pwa/updates.js';

class FakeWorker extends EventTarget {
  constructor() {
    super();
    this.messages = [];
    this.state = 'installing';
    this.onPostMessage = null;
  }

  postMessage(message) {
    this.messages.push(message);
    this.onPostMessage?.(message);
  }

  setState(state) {
    this.state = state;
    this.dispatchEvent(new Event('statechange'));
  }
}

class FakeRegistration extends EventTarget {
  constructor() {
    super();
    this.installing = null;
    this.waiting = null;
  }
}

class FakeServiceWorker extends EventTarget {
  constructor() {
    super();
    this.controller = null;
  }
}

function makeTimers() {
  let sequence = 0;
  const pending = new Map();
  return {
    setTimeout(fn, ms) {
      sequence += 1;
      pending.set(sequence, { fn, ms });
      return sequence;
    },
    clearTimeout(id) { pending.delete(id); },
    runAll() {
      for (const [id, timer] of [...pending.entries()]) {
        pending.delete(id);
        timer.fn();
      }
    },
    get size() { return pending.size; },
  };
}

function setup({ flushResult = { ok: true, failures: [] }, flushThrows = false, timer = makeTimers() } = {}) {
  const serviceWorker = new FakeServiceWorker();
  const registration = new FakeRegistration();
  const notes = [];
  let reloads = 0;
  let flushes = 0;
  const autosave = {
    async flushAll() {
      flushes += 1;
      if (flushThrows) throw new Error('flush crashed');
      return flushResult;
    },
  };
  const coordinator = createUpdateCoordinator({
    serviceWorker,
    autosave,
    notify: (note) => notes.push(note),
    reload: () => { reloads += 1; },
    setTimeout: timer.setTimeout,
    clearTimeout: timer.clearTimeout,
    timeoutMs: 3000,
  });
  return {
    coordinator,
    serviceWorker,
    registration,
    notes,
    timer,
    reloadCount: () => reloads,
    flushCount: () => flushes,
    setFlushResult(next) { flushResult = next; },
  };
}

test('no update is announced before a controller exists, then it is announced once', () => {
  const { coordinator, registration, serviceWorker, notes } = setup();
  const worker = new FakeWorker();
  registration.waiting = worker;
  coordinator.attach(registration);
  assert.equal(notes.length, 0);
  assert.equal(coordinator.hasWaitingUpdate, false);

  coordinator.handleControllerChange();
  assert.equal(notes.length, 0, 'first-install activation must not reload');

  serviceWorker.controller = {};
  coordinator.attach(registration);
  assert.equal(notes.length, 1);
  assert.equal(notes[0].type, 'update');
  assert.equal(notes[0].actionLabel, 'Update now');
  assert.equal(typeof notes[0].onAction, 'function');
  assert.equal(coordinator.hasWaitingUpdate, true);

  coordinator.attach(registration);
  assert.equal(notes.length, 1, 'the same waiting worker is not announced twice');
});

test('updatefound -> installed announces an update only when the page is controlled', () => {
  const { coordinator, registration, serviceWorker, notes } = setup();
  serviceWorker.controller = {};
  const worker = new FakeWorker();
  registration.installing = worker;
  coordinator.attach(registration);
  registration.dispatchEvent(new Event('updatefound'));
  worker.setState('installed');
  assert.equal(notes.length, 1);
  worker.setState('installed');
  assert.equal(notes.length, 1);
  assert.equal(notes[0].title, 'A new version is ready');
});

test('update now flushes saved work first and then asks the worker to activate', async () => {
  const { coordinator, registration, serviceWorker, notes, timer, reloadCount, flushCount } = setup();
  serviceWorker.controller = {};
  const worker = new FakeWorker();
  registration.waiting = worker;
  coordinator.attach(registration);
  assert.equal(notes.length, 1);

  const applied = await coordinator.applyUpdate();
  assert.equal(applied, true);
  assert.equal(flushCount(), 1);
  assert.deepEqual(worker.messages, [{ type: 'SKIP_WAITING' }]);
  assert.equal(reloadCount(), 0, 'reload waits for controllerchange');
  assert.equal(timer.size, 1, 'a fallback reload timer is armed');

  serviceWorker.dispatchEvent(new Event('controllerchange'));
  assert.equal(reloadCount(), 1);
  assert.equal(timer.size, 0);
  serviceWorker.dispatchEvent(new Event('controllerchange'));
  assert.equal(reloadCount(), 1, 'controllerchange reloads only once');
});

test('the update pauses when autosave cannot flush unsaved edits', async () => {
  const setupState = setup({ flushResult: { ok: false, failures: ['meme'] } });
  const { coordinator, registration, serviceWorker, notes, timer, reloadCount, flushCount } = setupState;
  serviceWorker.controller = {};
  const worker = new FakeWorker();
  registration.waiting = worker;
  coordinator.attach(registration);
  setupState.setFlushResult({ ok: false, failures: ['meme'] });

  const applied = await coordinator.applyUpdate();
  assert.equal(applied, false);
  assert.equal(flushCount(), 1);
  assert.deepEqual(worker.messages, [], 'the waiting worker must not receive SKIP_WAITING');
  assert.equal(reloadCount(), 0);
  assert.equal(timer.size, 0);
  assert.equal(coordinator.hasWaitingUpdate, true);
  assert.equal(notes.at(-1).type, 'error');
  assert.equal(notes.at(-1).title, 'Update paused');
  assert.match(notes.at(-1).message, /latest edits could not be saved/i);

  // Retrying after storage recovers is allowed and applies the same worker.
  setupState.setFlushResult({ ok: true, failures: [] });
  const retry = await coordinator.applyUpdate();
  assert.equal(retry, true);
  assert.deepEqual(worker.messages, [{ type: 'SKIP_WAITING' }]);
});

test('a flushAll exception is treated as unsaved work and never becomes an unhandled rejection', async () => {
  const { coordinator, registration, serviceWorker, notes, timer } = setup({ flushThrows: true });
  serviceWorker.controller = {};
  const worker = new FakeWorker();
  registration.waiting = worker;
  coordinator.attach(registration);

  assert.equal(await coordinator.applyUpdate(), false);
  assert.deepEqual(worker.messages, []);
  assert.equal(timer.size, 0);
  assert.equal(notes.at(-1).type, 'error');
});

test('the fallback timer reloads if controllerchange never arrives', async () => {
  const { coordinator, registration, serviceWorker, timer, reloadCount } = setup();
  serviceWorker.controller = {};
  const worker = new FakeWorker();
  registration.waiting = worker;
  coordinator.attach(registration);

  assert.equal(await coordinator.applyUpdate(), true);
  assert.equal(timer.size, 1);
  timer.runAll();
  assert.equal(reloadCount(), 1);
  serviceWorker.dispatchEvent(new Event('controllerchange'));
  assert.equal(reloadCount(), 1);
});

test('a synchronous controllerchange during postMessage reloads once and does not arm the timer', async () => {
  const { coordinator, registration, serviceWorker, timer, reloadCount } = setup();
  serviceWorker.controller = {};
  const worker = new FakeWorker();
  worker.onPostMessage = () => serviceWorker.dispatchEvent(new Event('controllerchange'));
  registration.waiting = worker;
  coordinator.attach(registration);

  assert.equal(await coordinator.applyUpdate(), true);
  assert.equal(reloadCount(), 1);
  assert.equal(timer.size, 0);
});

test('applyUpdate without a waiting worker does nothing, and destroy removes listeners and timers', async () => {
  const { coordinator, registration, serviceWorker, notes, timer, reloadCount } = setup();
  serviceWorker.controller = {};
  coordinator.attach(registration);
  assert.equal(await coordinator.applyUpdate(), false);
  assert.equal(reloadCount(), 0);

  const worker = new FakeWorker();
  registration.waiting = worker;
  coordinator.attach(registration);
  assert.equal(notes.filter((note) => note.type === 'update').length, 1);
  assert.equal(await coordinator.applyUpdate(), true);
  assert.equal(timer.size, 1);
  coordinator.destroy();
  assert.equal(timer.size, 0);
  serviceWorker.dispatchEvent(new Event('controllerchange'));
  assert.equal(reloadCount(), 0, 'destroyed coordinator ignores later controller changes');
  assert.equal(await coordinator.applyUpdate(), false);
});
