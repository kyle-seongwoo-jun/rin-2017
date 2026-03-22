/** Row stored in SQLite `media` table (HTTP VFS–friendly layout). */
export interface MediaRow {
  id: string;
  type: MediaType;
  /** Unix timestamp in seconds */
  timestamp: number;
  lat: number;
  lng: number;
  /** R2 object key */
  file_path: string;
  /** Seconds; null for images */
  duration: number | null;
}

export type MediaType = 'image' | 'video';

/** Normalized metadata required before optimization/upload. */
export interface ExtractedMediaMeta {
  timestamp: number;
  lat: number;
  lng: number;
  durationSeconds: number | null;
}

export interface PipelineConfig {
  inputDir: string;
  dbPath: string;
  concurrency: number;
  keyPrefix: string;
}

export interface R2EnvConfig {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}
