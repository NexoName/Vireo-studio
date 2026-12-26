export function formatBytes(bytes) {
  const value = Number(bytes);
  if (!Number.isFinite(value) || value <= 0) return '0 KB';
  if (value < 1024 * 1024) return `${Math.max(1, Math.round(value / 1024))} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatRelativeTime(timestamp, now = Date.now()) {
  const value = Number(timestamp);
  if (!Number.isFinite(value) || value <= 0) return 'No saved changes yet';
  const elapsed = Math.max(0, now - value);
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;
  if (elapsed < 45_000) return 'Just now';
  if (elapsed < hour) return `${Math.round(elapsed / minute)} min ago`;
  if (elapsed < day) return `${Math.round(elapsed / hour)} hr ago`;
  if (elapsed < 2 * day) return 'Yesterday';
  try {
    return new Date(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  } catch {
    return new Date(value).toISOString().slice(0, 10);
  }
}

export function clampText(value, maxLength) {
  const string = String(value ?? '');
  return string.length > maxLength ? string.slice(0, maxLength) : string;
}
