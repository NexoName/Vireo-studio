export const DRAFT_VERSION = 1;

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Each function upgrades a draft payload from the previous schema version.
 * Version 1 moves the early `values` shape to `state` and drops transient fields,
 * including any object URL that must never be persisted.
 */
const draftMigrations = {
  1(payload) {
    const source = isRecord(payload) ? payload : {};
    const state = isRecord(source.state)
      ? source.state
      : isRecord(source.values)
        ? source.values
        : {};
    return { state };
  },
};

/**
 * Upgrade a stored draft record to the current version.
 * Returns null for records from a newer, unsupported schema.
 */
export function migrateDraftRecord(record) {
  if (!isRecord(record) || typeof record.toolId !== 'string' || record.toolId.length === 0) {
    return null;
  }

  let version = Number.isInteger(record.version) ? record.version : 0;
  if (version < 0) version = 0;
  if (version > DRAFT_VERSION) return null;

  let payload = record.payload;
  while (version < DRAFT_VERSION) {
    version += 1;
    const migrate = draftMigrations[version];
    if (migrate) payload = migrate(payload);
  }

  return {
    toolId: record.toolId,
    payload,
    updatedAt: Number.isFinite(record.updatedAt) ? record.updatedAt : 0,
    version: DRAFT_VERSION,
  };
}
