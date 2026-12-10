import { describe, it, expect } from 'vitest';
import { Readable } from 'stream';
import { gunzipSync } from 'zlib';
import { untar } from './untar';
import { createTarball, toStream } from '../__tests__/fixtures';

describe('Untar', () => {
  it('extracts all files of a gzipped tarball', async () => {
    const tgz = createTarball({
      'package.json': '{"name":"foo"}',
      'dist/index.js': 'console.log(1);',
      'dist/nested/deep/file.txt': 'deep',
    });
    const files = await untar(toStream(tgz));

    expect(Object.keys(files).sort()).toEqual([
      'package/dist/index.js',
      'package/dist/nested/deep/file.txt',
      'package/package.json',
    ]);
    expect(files['package/package.json'].toString('utf8')).toBe('{"name":"foo"}');
    expect(files['package/dist/nested/deep/file.txt'].toString('utf8')).toBe('deep');
  });

  it('ignores directory entries', async () => {
    const tgz = createTarball({ 'dist/index.js': 'x' });
    const files = await untar(toStream(tgz));

    expect(Object.keys(files).some((name) => name.endsWith('/'))).toBe(false);
  });

  it('extracts an uncompressed tarball, too', async () => {
    const tar = gunzipSync(createTarball({ 'a.txt': 'A' }));
    const files = await untar(toStream(tar));

    expect(files['package/a.txt'].toString('utf8')).toBe('A');
  });

  it('keeps binary content intact', async () => {
    const binary = Buffer.from(Array.from({ length: 2048 }, (_, i) => i % 256));
    const tgz = createTarball({ 'image.bin': binary });
    const files = await untar(toStream(tgz));

    expect(Buffer.compare(files['package/image.bin'], binary)).toBe(0);
  });

  it('works with a stream delivered in many small chunks', async () => {
    const tgz = createTarball({ 'a.txt': 'A'.repeat(10000), 'b.txt': 'B' });
    const chunks: Array<Buffer> = [];

    for (let i = 0; i < tgz.length; i += 7) {
      chunks.push(tgz.subarray(i, i + 7));
    }

    const files = await untar(Readable.from(chunks));

    expect(files['package/a.txt'].toString('utf8')).toBe('A'.repeat(10000));
    expect(files['package/b.txt'].toString('utf8')).toBe('B');
  });

  it('yields no files for input that is not a tarball', async () => {
    const files = await untar(toStream(Buffer.from('this is not a tarball at all')));
    expect(files).toEqual({});
  });
});
