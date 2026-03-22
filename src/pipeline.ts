import { execFileSync } from 'node:child_process';
import { readdir } from 'node:fs/promises';
import { mkdtemp, rm, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type Database from 'better-sqlite3';
import pLimit from 'p-limit';
import { applyInsertPragmas, getMediaById, insertMedia } from './db.js';
import { extractImageMeta } from './extract-image.js';
import { extractVideoMeta } from './extract-video.js';
import { hashFileSha256Hex } from './hash.js';
import { logError, logInfo, logWarn } from './logger.js';
import { optimizeImageToWebp } from './optimize-image.js';
import { optimizeVideoForWeb } from './optimize-video.js';
import type { MediaRow, PipelineConfig, R2EnvConfig } from './types.js';
import { createR2Client, uploadToR2 } from './upload-r2.js';

const IMAGE_EXT = new Set(['.jpg', '.jpeg', '.png']);
const VIDEO_EXT = new Set(['.mp4', '.mov']);

function hasBinary(name: string): boolean {
  try {
    execFileSync('which', [name], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

export function assertSystemBinaries(): void {
  const missing: string[] = [];
  if (!hasBinary('ffmpeg')) {
    missing.push('ffmpeg');
  }
  if (!hasBinary('ffprobe')) {
    missing.push('ffprobe');
  }
  if (!hasBinary('exiftool')) {
    missing.push('exiftool');
  }
  if (missing.length > 0) {
    throw new Error(
      `Missing required binaries on PATH: ${missing.join(', ')}. Install them before running the pipeline.`
    );
  }
}

async function walkFiles(dir: string): Promise<string[]> {
  const out: string[] = [];
  const entries = await readdir(dir, { withFileTypes: true });
  for (const ent of entries) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      out.push(...(await walkFiles(full)));
    } else if (ent.isFile()) {
      out.push(full);
    }
  }
  return out;
}

function classifyMedia(filePath: string): 'image' | 'video' | null {
  const ext = path.extname(filePath).toLowerCase();
  if (IMAGE_EXT.has(ext)) {
    return 'image';
  }
  if (VIDEO_EXT.has(ext)) {
    return 'video';
  }
  return null;
}

function normalizeKeyPrefix(prefix: string): string {
  const t = prefix.trim();
  if (t === '') {
    return '';
  }
  return t.replace(/\/+$/, '');
}

function buildObjectKey(prefix: string, id: string, ext: 'webp' | 'mp4'): string {
  const base = `${id}.${ext}`;
  if (prefix === '') {
    return base;
  }
  return `${prefix}/${base}`;
}

export interface PipelineResult {
  processed: number;
  skippedExisting: number;
  skippedMissingMeta: number;
  failed: number;
}

export async function runPipeline(
  db: Database.Database,
  config: PipelineConfig,
  r2: R2EnvConfig
): Promise<PipelineResult> {
  assertSystemBinaries();

  const allFiles = await walkFiles(config.inputDir);
  const mediaFiles = allFiles.filter((f) => classifyMedia(f) !== null);

  applyInsertPragmas(db);

  const tmpRoot = await mkdtemp(path.join(tmpdir(), 'media-pipeline-'));
  const keyPrefix = normalizeKeyPrefix(config.keyPrefix);
  const s3 = createR2Client(r2);
  const limit = pLimit(config.concurrency);

  let processed = 0;
  let skippedExisting = 0;
  let skippedMissingMeta = 0;
  let failed = 0;

  const tasks = mediaFiles.map((filePath) =>
    limit(async () => {
      const kind = classifyMedia(filePath);
      if (kind === null) {
        return;
      }
      const started = Date.now();
      let tempPath: string | null = null;
      try {
        const id = await hashFileSha256Hex(filePath);
        if (getMediaById(db, id) !== undefined) {
          skippedExisting += 1;
          logInfo('Skip (already in DB)', { filePath, id });
          return;
        }

        if (kind === 'image') {
          const meta = await extractImageMeta(filePath);
          if (meta === null) {
            skippedMissingMeta += 1;
            logWarn('Skip image: missing GPS or timestamp', { filePath });
            return;
          }
          tempPath = path.join(tmpRoot, `${id}.webp`);
          await optimizeImageToWebp(filePath, tempPath);
          const objectKey = buildObjectKey(keyPrefix, id, 'webp');
          await uploadToR2(s3, r2.bucket, objectKey, tempPath, 'image/webp');
          const row: MediaRow = {
            id,
            type: 'image',
            timestamp: meta.timestamp,
            lat: meta.lat,
            lng: meta.lng,
            file_path: objectKey,
            duration: null,
          };
          insertMedia(db, row);
          processed += 1;
          logInfo('Processed image', { filePath, id, ms: Date.now() - started, key: objectKey });
        } else {
          const meta = await extractVideoMeta(filePath);
          if (meta === null) {
            skippedMissingMeta += 1;
            logWarn('Skip video: missing GPS or timestamp', { filePath });
            return;
          }
          tempPath = path.join(tmpRoot, `${id}.mp4`);
          await optimizeVideoForWeb(filePath, tempPath);
          const objectKey = buildObjectKey(keyPrefix, id, 'mp4');
          await uploadToR2(s3, r2.bucket, objectKey, tempPath, 'video/mp4');
          const row: MediaRow = {
            id,
            type: 'video',
            timestamp: meta.timestamp,
            lat: meta.lat,
            lng: meta.lng,
            file_path: objectKey,
            duration: meta.durationSeconds,
          };
          insertMedia(db, row);
          processed += 1;
          logInfo('Processed video', { filePath, id, ms: Date.now() - started, key: objectKey });
        }
      } catch (err) {
        failed += 1;
        logError('File pipeline failed', {
          filePath,
          error: err instanceof Error ? err.message : String(err),
        });
      } finally {
        if (tempPath !== null) {
          try {
            await unlink(tempPath);
          } catch {
            /* ignore */
          }
        }
      }
    })
  );

  await Promise.all(tasks);

  await rm(tmpRoot, { recursive: true, force: true });

  return { processed, skippedExisting, skippedMissingMeta, failed };
}
