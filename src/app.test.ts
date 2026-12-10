import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import type { Server } from 'http';
import type { AddressInfo } from 'net';
import { existsSync } from 'fs';
import { join } from 'path';
import { runApp } from './app';
import { piletData } from './db';
import { createPiletPackage, makeTempDir, removeDir } from './__tests__/fixtures';

const apiKey = 'abcdef0123456789';
const rootUrl = 'http://pilets.example.com';

async function startServer(snapshotDir: string) {
  const server = await runApp({ port: 0, rootUrl, apiKeys: [apiKey], snapshotDir });

  if (!server.listening) {
    await new Promise((resolve) => server.once('listening', resolve));
  }

  const { port } = server.address() as AddressInfo;
  return { server, baseUrl: `http://127.0.0.1:${port}` };
}

function stopServer(server: Server) {
  return new Promise<void>((resolve) => server.close(() => resolve()));
}

function publish(baseUrl: string, tgz: Buffer, key = apiKey) {
  const body = new FormData();
  body.append('file', new Blob([new Uint8Array(tgz)], { type: 'application/gzip' }), 'pilet.tgz');
  return fetch(`${baseUrl}/api/v1/pilet`, {
    method: 'POST',
    headers: { authorization: `Basic ${key}` },
    body,
  });
}

function graphql(baseUrl: string, query: string, variables?: Record<string, any>) {
  return fetch(`${baseUrl}/`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  }).then((res) => res.json());
}

describe('Pilet Feed Service', () => {
  let snapshotDir: string;
  let server: Server;
  let baseUrl: string;

  beforeAll(async () => {
    vi.spyOn(console, 'info').mockImplementation(() => {});
    snapshotDir = makeTempDir();
    ({ server, baseUrl } = await startServer(snapshotDir));
  });

  afterAll(async () => {
    await stopServer(server);
    removeDir(snapshotDir);
    vi.restoreAllMocks();
  });

  describe('publishing', () => {
    it('starts with an empty feed', async () => {
      const res = await fetch(`${baseUrl}/api/v1/pilet`);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ items: [] });
    });

    it('rejects publishing without an API key', async () => {
      const res = await publish(baseUrl, createPiletPackage(), 'deadbeef');
      expect(res.status).toBe(401);
      expect(await res.json()).toMatchObject({ success: false, interactiveAuth: `${rootUrl}/api/v1/auth` });
    });

    it('rejects publishing without a file upload', async () => {
      const res = await fetch(`${baseUrl}/api/v1/pilet`, {
        method: 'POST',
        headers: { authorization: `Basic ${apiKey}`, 'content-type': 'application/json' },
        body: '{}',
      });
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ success: false, message: 'Missing file upload.' });
    });

    it('rejects an upload that is not a valid pilet', async () => {
      const res = await publish(baseUrl, Buffer.from('garbage'));
      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({ success: false });
    });

    it('publishes a pilet', async () => {
      const tgz = createPiletPackage({
        name: 'my-pilet',
        version: '1.0.0',
        licenseText: 'License text',
        extraFiles: { 'dist/style.css': 'body { color: red; }', 'dist/assets/data.json': '{"a":1}' },
      });
      const res = await publish(baseUrl, tgz);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ success: true });
    });

    it('rejects publishing the same version twice with 409', async () => {
      const res = await publish(baseUrl, createPiletPackage({ name: 'my-pilet', version: '1.0.0' }));
      expect(res.status).toBe(409);
      expect(await res.json()).toMatchObject({ success: false, message: expect.stringContaining('already exists') });
    });

    it('publishes a scoped pilet', async () => {
      const res = await publish(baseUrl, createPiletPackage({ name: '@scope/other', version: '0.1.0' }));
      expect(res.status).toBe(200);
    });

    it('lists the published pilets in the feed without author, license, and description', async () => {
      const res = await fetch(`${baseUrl}/api/v1/pilet`);
      const { items } = await res.json();
      const sorted = [...items].sort((a: any, b: any) => a.name.localeCompare(b.name));

      expect(sorted).toHaveLength(2);
      expect(sorted[0]).toMatchObject({
        name: '@scope/other',
        version: '0.1.0',
        spec: 'v2',
        link: `${rootUrl}/files/@scope/other/0.1.0/index.js`,
      });
      expect(sorted[1]).toMatchObject({
        name: 'my-pilet',
        version: '1.0.0',
        spec: 'v2',
        requireRef: 'webpackChunkmy_pilet',
        link: `${rootUrl}/files/my-pilet/1.0.0/index.js`,
        integrity: expect.stringMatching(/^sha256-/),
      });

      for (const item of items) {
        expect(item).not.toHaveProperty('author');
        expect(item).not.toHaveProperty('license');
        expect(item).not.toHaveProperty('description');
      }
    });

    it('writes the published pilets to the snapshot directory', () => {
      expect(existsSync(join(snapshotDir, 'db.json'))).toBe(true);
      expect(existsSync(join(snapshotDir, 'my-pilet', '1.0.0', 'index.js'))).toBe(true);
      expect(existsSync(join(snapshotDir, 'my-pilet', '1.0.0', 'assets', 'data.json'))).toBe(true);
      expect(existsSync(join(snapshotDir, '@scope', 'other', '0.1.0', 'index.js'))).toBe(true);
    });
  });

  describe('files', () => {
    it('serves the main file with a long-term cache header', async () => {
      const res = await fetch(`${baseUrl}/files/my-pilet/1.0.0/index.js`);
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toContain('javascript');
      expect(res.headers.get('cache-control')).toBe('public, max-age=315360000');
      expect(await res.text()).toContain('//@pilet v:2');
    });

    it('serves files from sub-directories', async () => {
      const res = await fetch(`${baseUrl}/files/my-pilet/1.0.0/assets/data.json`);
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toContain('application/json');
      expect(await res.json()).toEqual({ a: 1 });
    });

    it('serves files of scoped pilets', async () => {
      const res = await fetch(`${baseUrl}/files/@scope/other/0.1.0/index.js`);
      expect(res.status).toBe(200);
    });

    it('lists the files of a pilet', async () => {
      const res = await fetch(`${baseUrl}/files/my-pilet/1.0.0`);
      expect(res.status).toBe(200);
      const { items } = await res.json();
      expect([...items].sort()).toEqual(['assets/data.json', 'index.js', 'style.css']);
    });

    it('returns 404 for an unknown pilet', async () => {
      const res = await fetch(`${baseUrl}/files/unknown/1.0.0/index.js`);
      expect(res.status).toBe(404);
    });

    it('returns 404 for an unknown version', async () => {
      const res = await fetch(`${baseUrl}/files/my-pilet/9.9.9/index.js`);
      expect(res.status).toBe(404);
    });

    it('returns 404 for an unknown file', async () => {
      const res = await fetch(`${baseUrl}/files/my-pilet/1.0.0/missing.js`);
      expect(res.status).toBe(404);
      expect(await res.text()).toBe('File not found!');
    });
  });

  describe('graphql', () => {
    it('lists the pilets', async () => {
      const { data, errors } = await graphql(baseUrl, '{ pilets { name version link requireRef integrity } }');
      expect(errors).toBeUndefined();
      expect(data.pilets.map((p: any) => p.name).sort()).toEqual(['@scope/other', 'my-pilet']);
    });

    it('returns the license of a pilet', async () => {
      const { data } = await graphql(
        baseUrl,
        'query ($id: ID!) { piletLicense(pilet: $id) { pilet type text author { name email } } }',
        { id: 'my-pilet' },
      );
      expect(data.piletLicense).toEqual({
        pilet: 'my-pilet',
        type: 'MIT',
        text: 'License text',
        author: { name: 'Jane Doe', email: 'jane@example.com' },
      });
    });

    it('returns null for the license of an unknown pilet', async () => {
      const { data } = await graphql(baseUrl, '{ piletLicense(pilet: "nope") { type } }');
      expect(data.piletLicense).toBeNull();
    });
  });

  describe('interactive auth', () => {
    it('rejects the login page without an id', async () => {
      const res = await fetch(`${baseUrl}/login`);
      expect(res.status).toBe(400);
    });

    it('rejects the login page with an unknown id', async () => {
      const res = await fetch(`${baseUrl}/login?id=unknown`);
      expect(res.status).toBe(404);
    });

    it('hands out an API key after the login was authorized', async () => {
      const created = await fetch(`${baseUrl}/api/v1/auth`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ clientId: 'cli', clientName: 'Piral CLI', description: 'test' }),
      });
      expect(created.status).toBe(200);
      const { loginUrl, callbackUrl, expires } = await created.json();
      const id = new URL(loginUrl).searchParams.get('id');

      expect(loginUrl).toBe(`${rootUrl}/login?id=${id}`);
      expect(callbackUrl).toBe(`${rootUrl}/api/v1/auth?id=${id}`);
      expect(new Date(expires).getTime()).toBeGreaterThan(Date.now());

      const page = await fetch(`${baseUrl}/login?id=${id}`);
      expect(page.status).toBe(200);
      expect(await page.text()).toContain('Authorize');

      // the status request is pending until the login is authorized
      const status = fetch(`${baseUrl}/api/v1/auth?id=${id}`).then((res) => res.json());
      await new Promise((resolve) => setTimeout(resolve, 50));

      const finished = await fetch(`${baseUrl}/login?id=${id}`, { method: 'POST' });
      expect(finished.status).toBe(200);
      expect(await finished.text()).toContain('Authorized');

      expect(await status).toEqual({ token: apiKey, mode: 'basic' });

      // once authorized, further status requests resolve immediately
      const again = await fetch(`${baseUrl}/api/v1/auth?id=${id}`);
      expect(await again.json()).toEqual({ token: apiKey, mode: 'basic' });
    });
  });

  describe('restart', () => {
    it('restores the published pilets from the snapshot', async () => {
      await stopServer(server);
      Object.keys(piletData).forEach((key) => delete piletData[key]);

      ({ server, baseUrl } = await startServer(snapshotDir));

      const { items } = await fetch(`${baseUrl}/api/v1/pilet`).then((res) => res.json());
      expect(items.map((p: any) => p.name).sort()).toEqual(['@scope/other', 'my-pilet']);

      const file = await fetch(`${baseUrl}/files/my-pilet/1.0.0/style.css`);
      expect(await file.text()).toBe('body { color: red; }');
    });
  });
});
