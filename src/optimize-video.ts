import ffmpeg from 'fluent-ffmpeg';

export async function optimizeVideoForWeb(inputPath: string, outputPath: string): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    ffmpeg(inputPath)
      .videoCodec('h264_videotoolbox')
      .videoBitrate('4000k')
      .audioCodec('aac')
      .audioBitrate('128k')
      .outputOptions(['-pix_fmt', 'yuv420p', '-movflags', '+faststart'])
      .output(outputPath)
      .on('end', () => resolve())
      .on('error', (err) => reject(err))
      .run();
  });
}
