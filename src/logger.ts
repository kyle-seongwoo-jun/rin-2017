export function logInfo(message: string, meta?: Record<string, unknown>): void {
  console.log(`[INFO] ${message}`, meta !== undefined ? meta : '');
}

export function logWarn(message: string, meta?: Record<string, unknown>): void {
  console.warn(`[WARN] ${message}`, meta !== undefined ? meta : '');
}

export function logError(message: string, meta?: Record<string, unknown>): void {
  console.error(`[ERROR] ${message}`, meta !== undefined ? meta : '');
}
