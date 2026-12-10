import { describe, it, expect } from 'vitest';
import { extractPiletMetadata, getPiletDefinition } from './pilet';
import { computeHash, computeIntegrity } from './hash';
import { createPiletPackage, createTarball, toStream } from '../__tests__/fixtures';

const pkg = {
  name: 'test',
  description: 'abc',
  version: '0.1.0',
  author: {
    name: 'User Example',
    email: 'user@example.com',
  },
  main: 'prod.js',
  peerDependencies: {
    external: '0.1.0',
  },
};

describe('Extract Metadata', () => {
  it('returns metadata based on a package.json', () => {
    const metaData = extractPiletMetadata(pkg, '', '', {}, '');
    expect(metaData).toMatchObject({
      name: 'test',
      version: '0.1.0',
      author: {
        name: 'User Example',
        email: 'user@example.com',
      },
    });
  });

  it('returns requireRef if given', () => {
    const metaData = extractPiletMetadata(pkg, '//@pilet v:1(foo)', '', {}, '');
    expect(metaData).toMatchObject({
      name: 'test',
      version: '0.1.0',
      requireRef: 'foo',
      author: {
        name: 'User Example',
        email: 'user@example.com',
      },
    });
  });

  it('skips requireRef for old format', () => {
    const metaData = extractPiletMetadata(pkg, '//@pilet v:0', '', {}, '');
    expect(metaData).toMatchObject({
      name: 'test',
      version: '0.1.0',
      author: {
        name: 'User Example',
        email: 'user@example.com',
      },
    });
  });
});

describe('Format Author', () => {
  it('returns metadata with a formated author', () => {
    const metaData = extractPiletMetadata(
      {
        name: pkg.name,
        description: '',
        author: 'User Example',
        version: '',
      },
      '',
      '',
      {},
      '',
    );
    expect(metaData.author).toMatchObject({
      name: 'User Example',
    });
  });
});

describe('Pilet Spec Detection', () => {
  const rootUrl = 'http://localhost:9000';

  it('detects v0 pilets and computes a hash', () => {
    const meta = extractPiletMetadata(pkg, 'console.log("plain");', 'index.js', {}, rootUrl);
    expect(meta).toMatchObject({
      type: 'v0',
      hash: computeHash('console.log("plain");'),
      link: `${rootUrl}/files/test/0.1.0/index.js`,
    });
  });

  it('detects v1 pilets and computes the integrity', () => {
    const main = '//@pilet v:1(pr_test)';
    const meta = extractPiletMetadata(pkg, main, 'index.js', {}, rootUrl);
    expect(meta).toMatchObject({
      type: 'v1',
      requireRef: 'pr_test',
      integrity: computeIntegrity(main),
      link: `${rootUrl}/files/test/0.1.0/index.js`,
    });
  });

  it('detects v2 pilets and resolves relative dependencies', () => {
    const main =
      '//@pilet v:2(webpackChunktest, {"lib":"lib.js","ext":"http://localhost:9000/files/other/1.0.0/x.js"})';
    const meta = extractPiletMetadata(pkg, main, 'index.js', {}, rootUrl);
    expect(meta).toMatchObject({
      type: 'v2',
      requireRef: 'webpackChunktest',
      integrity: computeIntegrity(main),
      dependencies: {
        lib: `${rootUrl}/files/test/0.1.0/lib.js`,
        ext: 'http://localhost:9000/files/other/1.0.0/x.js',
      },
    });
  });

  it('detects v2 pilets without dependency information', () => {
    const meta = extractPiletMetadata(pkg, '//@pilet v:2', 'index.js', {}, rootUrl);
    expect(meta).toMatchObject({ type: 'v2', dependencies: {} });
  });

  it('falls back to no dependencies for invalid dependency JSON', () => {
    const meta = extractPiletMetadata(pkg, '//@pilet v:2(ref, {invalid)', 'index.js', {}, rootUrl);
    expect(meta).toMatchObject({ type: 'v2', requireRef: 'ref', dependencies: {} });
  });

  it('ignores dependency maps with non-string values', () => {
    const meta = extractPiletMetadata(pkg, '//@pilet v:2(ref, {"a":1})', 'index.js', {}, rootUrl);
    expect(meta).toMatchObject({ type: 'v2', dependencies: {} });
  });

  it('detects v3 pilets', () => {
    const main = '//@pilet v:3(webpackChunktest, {"a":"a.js"})';
    const meta = extractPiletMetadata(pkg, main, 'index.js', {}, rootUrl);
    expect(meta).toMatchObject({
      type: 'v3',
      requireRef: 'webpackChunktest',
      integrity: computeIntegrity(main),
      dependencies: { a: `${rootUrl}/files/test/0.1.0/a.js` },
    });
  });

  it('detects module federation pilets', () => {
    const main =
      'var test_mf;\n(() => { throw new Error("Container initialization failed as it has already been initialized with a different share scope"); })();';
    const meta = extractPiletMetadata(pkg, main, 'remoteEntry.js', {}, rootUrl);
    expect(meta).toMatchObject({
      type: 'mf',
      integrity: computeIntegrity(main),
      link: `${rootUrl}/files/test/0.1.0/remoteEntry.js`,
    });
  });

  it('detects vx pilets with a spec', () => {
    const meta = extractPiletMetadata(pkg, '//@pilet v:x(custom-spec)', 'index.js', {}, rootUrl);
    expect(meta).toMatchObject({ type: 'vx', spec: 'custom-spec' });
  });

  it('detects vx pilets without a spec', () => {
    const meta = extractPiletMetadata(pkg, '//@pilet v:x', 'index.js', {}, rootUrl);
    expect(meta).toMatchObject({ type: 'vx' });
    expect((meta as any).spec).toBeUndefined();
  });
});

describe('Pilet License and Version', () => {
  it('uses ISC with an empty text as default license', () => {
    const meta = extractPiletMetadata(pkg, '', '', {}, '');
    expect(meta.license).toEqual({ type: 'ISC', text: '' });
  });

  it('uses the license type and the LICENSE file', () => {
    const files = { 'package/LICENSE': Buffer.from('MIT License text') };
    const meta = extractPiletMetadata({ ...pkg, license: 'MIT' }, '', '', files, '');
    expect(meta.license).toEqual({ type: 'MIT', text: 'MIT License text' });
  });

  it('transports custom data', () => {
    const meta = extractPiletMetadata({ ...pkg, custom: { foo: 'bar' } }, '', '', {}, '');
    expect(meta.custom).toEqual({ foo: 'bar' });
  });

  it('creates unique preview versions', () => {
    const first = extractPiletMetadata({ ...pkg, preview: true }, '', '', {}, '');
    const second = extractPiletMetadata({ ...pkg, preview: true }, '', '', {}, '');
    expect(first.version).toMatch(/^0\.1\.0-pre\.\d+$/);
    expect(second.version).toMatch(/^0\.1\.0-pre\.\d+$/);
    expect(first.version).not.toBe(second.version);
  });
});

describe('Pilet Definition from Package', () => {
  const rootUrl = 'http://example.com';

  it('reads the metadata and the files relative to the main file', async () => {
    const content = '//@pilet v:2(webpackChunkmy_pilet, {})';
    const tgz = createPiletPackage({
      content,
      licenseText: 'Some license',
      extraFiles: { 'dist/style.css': 'body{}', 'dist/assets/logo.svg': '<svg/>', 'src/index.tsx': 'src' },
    });
    const pilet = await getPiletDefinition(toStream(tgz), rootUrl);

    expect(pilet.meta).toMatchObject({
      name: 'my-pilet',
      version: '1.0.0',
      type: 'v2',
      requireRef: 'webpackChunkmy_pilet',
      link: `${rootUrl}/files/my-pilet/1.0.0/index.js`,
      integrity: computeIntegrity(content),
      author: { name: 'Jane Doe', email: 'jane@example.com' },
      license: { type: 'MIT', text: 'Some license' },
    });
    expect(Object.keys(pilet.files).sort()).toEqual(['assets/logo.svg', 'index.js', 'style.css']);
    expect(pilet.files['style.css'].toString('utf8')).toBe('body{}');
  });

  it('finds the main file in the dist folder', async () => {
    const tgz = createTarball({
      'package.json': JSON.stringify({ name: 'p', version: '1.0.0', main: 'index.js' }),
      'dist/index.js': '//@pilet v:1(ref)',
    });
    const pilet = await getPiletDefinition(toStream(tgz), rootUrl);
    expect(pilet.meta).toMatchObject({ type: 'v1', link: `${rootUrl}/files/p/1.0.0/index.js` });
    expect(Object.keys(pilet.files)).toEqual(['index.js']);
  });

  it('falls back to index.js if no main is specified', async () => {
    const tgz = createTarball({
      'package.json': JSON.stringify({ name: 'p', version: '1.0.0' }),
      'index.js': '//@pilet v:x',
    });
    const pilet = await getPiletDefinition(toStream(tgz), rootUrl);
    expect(pilet.meta).toMatchObject({ type: 'vx', link: `${rootUrl}/files/p/1.0.0/index.js` });
  });

  it('supports scoped package names', async () => {
    const tgz = createPiletPackage({ name: '@org/pilet' });
    const pilet = await getPiletDefinition(toStream(tgz), rootUrl);
    expect(pilet.meta.link).toBe(`${rootUrl}/files/@org/pilet/1.0.0/index.js`);
  });

  it('rejects packages without a package.json', async () => {
    const tgz = createTarball({ 'index.js': 'x' });
    await expect(getPiletDefinition(toStream(tgz), rootUrl)).rejects.toThrow();
  });
});
