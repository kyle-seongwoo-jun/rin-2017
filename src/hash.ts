import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';

/** Content-addressed id: SHA-256 hex of file bytes (streaming). */
export async function hashFileSha256Hex(filePath: string): Promise<string> {
  const hash = createHash('sha256');
  await new Promise<void>((resolve, reject) => {
    const rs = createReadStream(filePath);
    rs.on('data', (chunk: Buffer | string) => {
      hash.update(chunk);
    });
    rs.on('end', () => resolve());
    rs.on('error', (err) => reject(err));
  });
  return hash.digest('hex');
}
