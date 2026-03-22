import { exec } from 'node:child_process';
import { promisify } from 'node:util';
import type { ExtractedMediaMeta } from './types.js';

const execAsync = promisify(exec);

/** POSIX-safe single-quote wrapping for shell arguments. */
function shellQuoteSingle(arg: string): string {
  return `'${arg.replace(/'/g, `'\\''`)}'`;
}

interface ExiftoolRow {
  GPSPosition?: string;
  GPSLatitude?: string | number;
  GPSLongitude?: string | number;
  CreationDate?: string;
  CreateDate?: string;
  MediaCreateDate?: string;
  Duration?: string | number;
  /** e.g. "100 s" */
  TrackDuration?: string;
}

function parseExifToolDate(s: string | undefined): number | null {
  if (s === undefined || s === '') {
    return null;
  }
  const normalized = s.replace(/^(\d{4}):(\d{2}):(\d{2})/, '$1-$2-$3');
  const d = new Date(normalized);
  const t = Math.floor(d.getTime() / 1000);
  return Number.isFinite(t) ? t : null;
}

/** Parse "37 deg 30' 0\" N" style or decimal from exiftool string tags. */
function parseAnglePart(part: string): number {
  const trimmed = part.trim();
  const num = parseFloat(trimmed.replace(/[^\d.-]/g, ''));
  return Number.isFinite(num) ? num : NaN;
}

function parseGpsPositionString(pos: string): { lat: number; lng: number } | null {
  const m = pos.match(
    /(-?\d+(?:\.\d+)?)\s*deg\s*(\d+(?:\.\d+)?)'\s*([\d.]+)"?\s*([NS])\s*,?\s*(-?\d+(?:\.\d+)?)\s*deg\s*(\d+(?:\.\d+)?)'\s*([\d.]+)"?\s*([EW])/i
  );
  if (m !== null && m.length >= 9) {
    const latDeg = parseFloat(m[1]!);
    const latMin = parseFloat(m[2]!);
    const latSec = parseFloat(m[3]!);
    const latHem = m[4]!.toUpperCase();
    const lngDeg = parseFloat(m[5]!);
    const lngMin = parseFloat(m[6]!);
    const lngSec = parseFloat(m[7]!);
    const lngHem = m[8]!.toUpperCase();
    let lat = Math.abs(latDeg) + latMin / 60 + latSec / 3600;
    if (latHem === 'S') {
      lat = -lat;
    }
    let lng = Math.abs(lngDeg) + lngMin / 60 + lngSec / 3600;
    if (lngHem === 'W') {
      lng = -lng;
    }
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      return { lat, lng };
    }
  }

  const parts = pos.split(/[,;]+/).map((p) => p.trim()).filter(Boolean);
  if (parts.length >= 2) {
    const lat = parseAnglePart(parts[0] ?? '');
    const lng = parseAnglePart(parts[1] ?? '');
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      return { lat, lng };
    }
  }
  return null;
}

function parseLatLng(row: ExiftoolRow): { lat: number; lng: number } | null {
  if (typeof row.GPSLatitude === 'number' && typeof row.GPSLongitude === 'number') {
    return { lat: row.GPSLatitude, lng: row.GPSLongitude };
  }
  if (row.GPSPosition !== undefined && row.GPSPosition !== '') {
    return parseGpsPositionString(row.GPSPosition);
  }
  return null;
}

function parseDurationSeconds(row: ExiftoolRow): number | null {
  const d = row.Duration ?? row.TrackDuration;
  if (d === undefined) {
    return null;
  }
  if (typeof d === 'number' && Number.isFinite(d)) {
    return Math.max(0, Math.round(d));
  }
  if (typeof d === 'string') {
    const num = parseFloat(d.replace(/[^\d.-]/g, ''));
    if (Number.isFinite(num)) {
      return Math.max(0, Math.round(num));
    }
  }
  return null;
}

export async function extractVideoMeta(videoPath: string): Promise<ExtractedMediaMeta | null> {
  const cmd = [
    'exiftool',
    '-json',
    '-GPSPosition',
    '-GPSLatitude',
    '-GPSLongitude',
    '-CreationDate',
    '-CreateDate',
    '-MediaCreateDate',
    '-Duration',
    '-TrackDuration',
    shellQuoteSingle(videoPath),
  ].join(' ');
  const { stdout } = await execAsync(cmd, { maxBuffer: 10 * 1024 * 1024 });

  const parsed = JSON.parse(stdout) as ExiftoolRow[];
  const row = parsed[0];
  if (row === undefined) {
    return null;
  }

  const ll = parseLatLng(row);
  if (ll === null) {
    return null;
  }

  const ts =
    parseExifToolDate(row.CreationDate) ??
    parseExifToolDate(row.CreateDate) ??
    parseExifToolDate(row.MediaCreateDate);

  if (ts === null) {
    return null;
  }

  const durationSeconds = parseDurationSeconds(row);

  return {
    timestamp: ts,
    lat: ll.lat,
    lng: ll.lng,
    durationSeconds,
  };
}
