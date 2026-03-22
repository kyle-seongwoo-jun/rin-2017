#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { config } from 'dotenv';
import { Command } from 'commander';
import { finalizeDatabase, openDatabase } from './db.js';
import { logError, logInfo } from './logger.js';
import { runPipeline } from './pipeline.js';
import type { PipelineConfig } from './types.js';

config();

const pkg = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8')
) as { version: string };

function readR2Env() {
  const endpoint = process.env.R2_ENDPOINT;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  const bucket = process.env.R2_BUCKET;
  const region = process.env.R2_REGION ?? 'auto';
  if (
    endpoint === undefined ||
    accessKeyId === undefined ||
    secretAccessKey === undefined ||
    bucket === undefined
  ) {
    throw new Error(
      'Missing R2 env: R2_ENDPOINT, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET (optional: R2_REGION, default auto). Use a .env file or export variables.'
    );
  }
  return { endpoint, region, bucket, accessKeyId, secretAccessKey };
}

async function main(): Promise<void> {
  const program = new Command();

  program
    .name('rin-media-pipeline')
    .description(
      'Scan local photos/videos, optimize for web (Mac HW), upload to Cloudflare R2, store metadata in SQLite.'
    )
    .version(pkg.version, '-V, --version', 'print version')
    .helpOption('-h, --help', 'show help')
    .requiredOption('-i, --input <dir>', 'directory to scan (recursive): .jpg, .png, .mp4, .mov')
    .requiredOption('-d, --db <path>', 'SQLite database file path')
    .option('-c, --concurrency <n>', 'parallel file jobs (clamped to 3–5)', '4')
    .option('-k, --key-prefix <prefix>', 'R2 object key prefix (no leading slash)', '')
    .action(async (opts: {
      input: string;
      db: string;
      concurrency: string;
      keyPrefix: string;
    }) => {
      const n = Number.parseInt(opts.concurrency, 10);
      if (!Number.isFinite(n)) {
        throw new Error('--concurrency must be a number');
      }
      const concurrency = Math.min(5, Math.max(3, n));

      const pipelineConfig: PipelineConfig = {
        inputDir: opts.input,
        dbPath: opts.db,
        concurrency,
        keyPrefix: opts.keyPrefix,
      };

      const r2 = readR2Env();
      logInfo('Starting media pipeline', {
        inputDir: pipelineConfig.inputDir,
        dbPath: pipelineConfig.dbPath,
        concurrency,
        keyPrefix: pipelineConfig.keyPrefix,
      });

      const db = openDatabase(pipelineConfig.dbPath);
      try {
        const result = await runPipeline(db, pipelineConfig, r2);
        logInfo('Pipeline finished', result as unknown as Record<string, unknown>);
      } finally {
        finalizeDatabase(db);
        db.close();
      }
    });

  await program.parseAsync(process.argv);
}

main().catch((err) => {
  logError(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
