import sharp from 'sharp';

export async function optimizeImageToWebp(inputPath: string, outputPath: string): Promise<void> {
  await sharp(inputPath)
    .rotate()
    .resize({
      width: 1920,
      withoutEnlargement: true,
    })
    .webp({ quality: 80 })
    .toFile(outputPath);
}
