/**
 * Shared tool lifecycle contract.
 *
 * A lazy tool module default-exports:
 *   { id: string, mount(context): Promise<CleanupFunction | { destroy(): void }> }
 *
 * context provides: root, tool, signal, services, autosave, settings, drafts,
 * navigate, notify, openDialog, copyFallback.
 *
 * The router keeps one tool mounted at a time. Before leaving, it flushes every
 * autosave channel, calls destroy(), and then aborts context.signal. Tools must
 * release DOM listeners, timers, observers, bitmaps and autosave sessions in destroy().
 */
export class ToolContractError extends Error {
  constructor(message, toolId = '') {
    super(message);
    this.name = 'ToolContractError';
    this.code = 'tool-contract';
    this.toolId = toolId;
  }
}

export function assertToolModule(module, entry) {
  const tool = module?.default ?? module?.tool ?? null;
  if (!tool || typeof tool.mount !== 'function') {
    throw new ToolContractError('The tool module must default-export an object with a mount() method.', entry?.id);
  }
  if (typeof tool.id !== 'string' || tool.id !== entry.id) {
    throw new ToolContractError(`The tool id "${String(tool.id)}" does not match registry id "${entry?.id}".`, entry?.id);
  }
  return tool;
}

export async function mountTool(entry, context) {
  let module;
  try {
    module = await entry.load();
  } catch (error) {
    throw new ToolContractError(`The ${entry.name ?? entry.id} module could not be loaded.`, entry.id);
  }
  const tool = assertToolModule(module, entry);
  // context.tool is always the registry entry (id, name, category, accent, icon).
  // The module definition is available as context.definition for advanced use.
  const mounted = await tool.mount({ ...context, tool: entry, definition: tool });
  if (typeof mounted === 'function') {
    return { destroy: mounted };
  }
  if (mounted && typeof mounted.destroy === 'function') {
    return mounted;
  }
  throw new ToolContractError('A tool mount() call must return a cleanup function or { destroy() }.', entry.id);
}
