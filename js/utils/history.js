/** Bounded snapshot history used by the deep-fried meme editor. */

function clone(value) {
  if (typeof structuredClone === 'function') {
    try { return structuredClone(value); } catch { /* fall through */ }
  }
  return JSON.parse(JSON.stringify(value));
}

export function createHistory(initial, limit = 30) {
  const max = Math.max(1, Math.floor(Number(limit) || 30));
  let present = clone(initial);
  const past = [];
  let future = [];

  return {
    get current() { return clone(present); },
    get canUndo() { return past.length > 0; },
    get canRedo() { return future.length > 0; },
    get size() { return past.length + future.length + 1; },
    commit(next) {
      const nextCopy = clone(next);
      if (JSON.stringify(nextCopy) === JSON.stringify(present)) return false;
      past.push(present);
      if (past.length > max) past.shift();
      present = nextCopy;
      future = [];
      return true;
    },
    undo() {
      if (past.length === 0) return null;
      future.push(present);
      if (future.length > max) future.shift();
      present = past.pop();
      return clone(present);
    },
    redo() {
      if (future.length === 0) return null;
      past.push(present);
      if (past.length > max) past.shift();
      present = future.pop();
      return clone(present);
    },
    reset(next) {
      const nextCopy = clone(next);
      if (JSON.stringify(nextCopy) === JSON.stringify(present) && past.length === 0 && future.length === 0) return false;
      present = nextCopy;
      past.length = 0;
      future.length = 0;
      return true;
    },
  };
}
