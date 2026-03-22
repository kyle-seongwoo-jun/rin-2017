import exifr from 'exifr';
import type { ExtractedMediaMeta } from './types.js';

function exifDateToUnixSeconds(value: unknown): number | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (value instanceof Date) {
    const t = Math.floor(value.getTime() / 1000);
    return Number.isFinite(t) ? t : null;
  }
  if (typeof value === 'string') {
    const d = new Date(value.replace(/^(\d{4}):(\d{2}):(\d{2})/, '$1-$2-$3'));
    const t = Math.floor(d.getTime() / 1000);
    return Number.isFinite(t) ? t : null;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? Math.floor(value) : null;
  }
  return null;
}

export async function extractImageMeta(imagePath: string): Promise<ExtractedMediaMeta | null> {
  const parsed = await exifr.parse(imagePath, {
    gps: true,
  });
  if (parsed === undefined || parsed === null) {
    return null;
  }

  const lat = typeof parsed.latitude === 'number' ? parsed.latitude : null;
  const lng = typeof parsed.longitude === 'number' ? parsed.longitude : null;
  if (lat === null || lng === null) {
    return null;
  }

  const ts =
    exifDateToUnixSeconds(
      (parsed as { DateTimeOriginal?: unknown; CreateDate?: unknown; ModifyDate?: unknown })
        .DateTimeOriginal
    ) ??
    exifDateToUnixSeconds((parsed as { CreateDate?: unknown }).CreateDate) ??
    exifDateToUnixSeconds((parsed as { ModifyDate?: unknown }).ModifyDate);

  if (ts === null) {
    return null;
  }

  return {
    timestamp: ts,
    lat,
    lng,
    durationSeconds: null,
  };
}
