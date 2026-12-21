import { createHash } from 'node:crypto';

export const maxBytes = 1024 * 1024;
export const checksum = bytes => createHash('sha256').update(bytes).digest('hex');

// Only canonical little-endian PCM16. Reject extra chunks and partial frames.
export function inspectWave(bytes) {
  if (bytes.length > maxBytes) throw new Error('Maximum file size is 1 MiB');
  if (bytes.length < 44 || bytes.toString('latin1', 0, 4) !== 'RIFF' ||
      bytes.toString('latin1', 8, 16) !== 'WAVEfmt ' ||
      bytes.toString('latin1', 36, 40) !== 'data' ||
      bytes.readUInt32LE(16) !== 16 || bytes.readUInt16LE(20) !== 1 ||
      bytes.readUInt16LE(34) !== 16) throw new Error('Expected canonical PCM16 WAV');

  const channels = bytes.readUInt16LE(22);
  const sampleRate = bytes.readUInt32LE(24);
  const length = bytes.length - 44;
  const alignment = channels * 2;
  if (![1, 2].includes(channels) || sampleRate < 8000 || sampleRate > 48000 ||
      bytes.readUInt32LE(4) !== bytes.length - 8 || bytes.readUInt32LE(40) !== length ||
      bytes.readUInt16LE(32) !== alignment || bytes.readUInt32LE(28) !== sampleRate * alignment ||
      !length || length % alignment) throw new Error('Invalid or incomplete PCM frames');
  const durationMs = length * 1000 / (sampleRate * alignment);
  if (durationMs > 30000) throw new Error('Maximum duration is 30 seconds');

  let peak = 0;
  for (let offset = 44; offset < bytes.length; offset += 2) {
    peak = Math.max(peak, Math.abs(bytes.readInt16LE(offset)));
  }
  return { format: 'WAV', codec: 'pcm_s16le', channels, sampleRate, durationMs, peak };
}

// Attenuate loud samples uniformly to half scale. Never amplify quiet input.
export function renderPreview(original, peak) {
  const output = Buffer.from(original);
  if (peak > 16384) {
    for (let i = 44; i < output.length; i += 2) {
      output.writeInt16LE(Math.round(original.readInt16LE(i) * 16384 / peak), i);
    }
  }
  return output;
}
