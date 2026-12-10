import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { useSnapshot } from './snapshot';
import { makeTempDir, removeDir } from '../__tests__/fixtures';
import type { PiletDb } from '../types';

function makeDb(): PiletDb {
  return {
    '@org/foo': {
      current: '1.2.3',
      versions: {
        '1.2.3': {
          meta: {
            name: '@org/foo',
            version: '1.2.3',
            type: 'v2',
            requireRef: 'webpackChunk',
            link: 'http://localhost/files/@org/foo/1.2.3/index.js',
            description: 'desc',
            author: { name: 'A', email: 'a@b.c' },
            license: { type: 'MIT', text: '' },
            dependencies: {},
          },
          files: {
            'index.js': Buffer.from('main'),
            'assets/logo.png': Buffer.from([0, 1, 2, 255]),
          },
        },
      },
    },
  };
}

describe('Snapshot', () => {
  let dir: string;

  beforeEach(() => {
    dir = makeTempDir();
  });

  afterEach(() => {
    removeDir(dir);
  });

  it('writes the db and all pilet files', async () => {
    const snapshot = useSnapshot(dir);
    await snapshot.update(makeDb());

    expect(JSON.parse(readFileSync(join(dir, 'db.json'), 'utf8'))).toEqual({ '@org/foo': '1.2.3' });
    expect(JSON.parse(readFileSync(join(dir, '@org/foo/1.2.3.json'), 'utf8'))).toMatchObject({
      name: '@org/foo',
      version: '1.2.3',
    });
    expect(readFileSync(join(dir, '@org/foo/1.2.3/index.js'), 'utf8')).toBe('main');
    expect(existsSync(join(dir, '@org/foo/1.2.3/assets/logo.png'))).toBe(true);
  });

  it('restores the same data that was written', async () => {
    const original = makeDb();
    await useSnapshot(dir).update(original);

    const restored: PiletDb = {};
    await useSnapshot(dir).read(restored);

    expect(restored['@org/foo'].current).toBe('1.2.3');
    const pilet = restored['@org/foo'].versions['1.2.3'];
    expect(pilet.meta).toEqual(original['@org/foo'].versions['1.2.3'].meta);
    expect(Object.keys(pilet.files).sort()).toEqual(['assets/logo.png', 'index.js']);
    expect(Buffer.compare(pilet.files['assets/logo.png'], Buffer.from([0, 1, 2, 255]))).toBe(0);
  });

  it('reads nothing if no snapshot exists', async () => {
    const db: PiletDb = {};
    await useSnapshot(join(dir, 'missing')).read(db);
    expect(db).toEqual({});
  });

  it('does nothing without a snapshot directory', async () => {
    const snapshot = useSnapshot('');
    const db = makeDb();

    await snapshot.update(db);
    await snapshot.read(db);

    expect(existsSync(join(dir, 'db.json'))).toBe(false);
  });
});
