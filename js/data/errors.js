export class StorageError extends Error {
  constructor(message, { code = 'unavailable', cause } = {}) {
    super(message, cause ? { cause } : undefined);
    this.name = 'StorageError';
    this.code = code;
  }
}

export function isQuotaError(error) {
  if (!error) return false;
  const names = new Set(['QuotaExceededError', 'NS_ERROR_DOM_QUOTA_REACHED']);
  if (names.has(error.name)) return true;
  if (error.code === 22 || error.code === 1014) return true;
  if (error.cause && error.cause !== error) return isQuotaError(error.cause);
  return false;
}

export function toStorageError(error, fallbackMessage = 'Local storage is not available.') {
  if (error instanceof StorageError) return error;
  if (isQuotaError(error)) {
    return new StorageError(
      'This device is out of local storage space.',
      { code: 'quota', cause: error instanceof Error ? error : undefined },
    );
  }
  return new StorageError(fallbackMessage, {
    code: 'unavailable',
    cause: error instanceof Error ? error : undefined,
  });
}
