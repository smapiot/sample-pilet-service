import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { Readable } from 'stream';
import { createSync } from 'tar';

export function makeTempDir(prefix = 'pilet-service-test-') {
  return mkdtempSync(join(tmpdir(), prefix));
}

export function removeDir(dir: string) {
  rmSync(dir, { recursive: true, force: true });
}

/**
 * Creates a gzipped tarball (like `npm pack` would) where all given files
 * are placed below the `package/` root folder.
 */
export function createTarball(files: Record<string, string | Buffer>): Buffer {
  const dir = makeTempDir('pilet-tgz-');

  try {
    for (const [name, content] of Object.entries(files)) {
      const path = join(dir, 'package', name);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, content);
    }

    return Buffer.concat([...createSync({ cwd: dir, gzip: true, portable: true }, ['package'])]);
  } finally {
    removeDir(dir);
  }
}

export interface PiletPackageOptions {
  name?: string;
  version?: string;
  main?: string;
  content?: string;
  description?: string;
  author?: any;
  license?: string;
  licenseText?: string;
  preview?: boolean;
  custom?: any;
  extraFiles?: Record<string, string | Buffer>;
}

export function createPiletPackage({
  name = 'my-pilet',
  version = '1.0.0',
  main = 'dist/index.js',
  content = '//@pilet v:2(webpackChunkmy_pilet, {})\nconsole.log("hello");',
  description = 'A sample pilet',
  author = 'Jane Doe <jane@example.com>',
  license = 'MIT',
  licenseText,
  preview,
  custom,
  extraFiles = {},
}: PiletPackageOptions = {}) {
  const pkg: Record<string, any> = { name, version, main, description, author, license };

  if (preview !== undefined) {
    pkg.preview = preview;
  }

  if (custom !== undefined) {
    pkg.custom = custom;
  }

  const files: Record<string, string | Buffer> = {
    'package.json': JSON.stringify(pkg, undefined, 2),
    [main]: content,
    ...extraFiles,
  };

  if (licenseText !== undefined) {
    files.LICENSE = licenseText;
  }

  return createTarball(files);
}

export function toStream(buffer: Buffer): NodeJS.ReadableStream {
  return Readable.from([buffer]);
}
