import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { readFile } from 'node:fs/promises';
import type { R2EnvConfig } from './types.js';

export function createR2Client(config: R2EnvConfig): S3Client {
  return new S3Client({
    region: config.region,
    endpoint: config.endpoint,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
    forcePathStyle: true,
  });
}

export async function uploadToR2(
  client: S3Client,
  bucket: string,
  key: string,
  bodyPath: string,
  contentType: string
): Promise<void> {
  const body = await readFile(bodyPath);
  await client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: body,
      ContentType: contentType,
    })
  );
}
