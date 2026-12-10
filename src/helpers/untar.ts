import { entries } from 'tar';
import { PackageFiles } from '../types';

const fileTypes = ['File', 'OldFile', 'ContiguousFile'];

export async function untar(stream: NodeJS.ReadableStream): Promise<PackageFiles> {
  const files: PackageFiles = {};
  // tar 8 detects and decompresses gzip itself and accepts any async iterable of bytes,
  // so the raw .tgz stream is passed straight through (no createGunzip, no buffering).
  for await (const entry of entries(stream as AsyncIterable<Uint8Array>)) {
    // The body must be read before advancing to the next entry.
    const bytes = await entry.bytes();

    // Only keep regular files; directory (and other) entries carry no content.
    if (fileTypes.includes(entry.type)) {
      files[entry.path] = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    }
  }
  return files;
}
