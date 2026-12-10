import { describe, it, expect, beforeEach, vi } from 'vitest';
import { piletData, getPilets, getPilet, setPilet, getActiveAuthRequest, appendAuthRequest } from './index';
import type { Pilet } from '../types';

function makePilet(name: string, version: string): Pilet {
  return {
    meta: {
      name,
      version,
      type: 'v1',
      link: '',
      requireRef: 'ref',
      description: '',
      author: {} as any,
      license: {} as any,
    },
    files: { 'index.js': Buffer.from(`${name}@${version}`) },
  };
}

describe('Pilet Database', () => {
  beforeEach(() => {
    Object.keys(piletData).forEach((key) => delete piletData[key]);
  });

  it('starts empty', async () => {
    expect(await getPilets()).toEqual([]);
  });

  it('stores and retrieves a pilet', async () => {
    const pilet = makePilet('foo', '1.0.0');
    await setPilet(pilet);

    expect(await getPilet('foo', '1.0.0')).toBe(pilet);
    expect(await getPilets()).toEqual([pilet]);
  });

  it('returns undefined for unknown pilets or versions', async () => {
    await setPilet(makePilet('foo', '1.0.0'));

    expect(await getPilet('bar', '1.0.0')).toBeUndefined();
    expect(await getPilet('foo', '2.0.0')).toBeUndefined();
  });

  it('keeps old versions but only lists the most recently published one', async () => {
    const v1 = makePilet('foo', '1.0.0');
    const v2 = makePilet('foo', '2.0.0');
    await setPilet(v1);
    await setPilet(v2);

    expect(await getPilets()).toEqual([v2]);
    expect(await getPilet('foo', '1.0.0')).toBe(v1);
    expect(piletData.foo.current).toBe('2.0.0');
  });

  it('lists the current version of every pilet', async () => {
    await setPilet(makePilet('foo', '1.0.0'));
    await setPilet(makePilet('bar', '3.0.0'));

    const names = (await getPilets()).map((p) => `${p.meta.name}@${p.meta.version}`).sort();
    expect(names).toEqual(['bar@3.0.0', 'foo@1.0.0']);
  });
});

describe('Auth Request Database', () => {
  it('finds an appended auth request by id', () => {
    const request = {
      id: 'abc',
      clientId: 'c',
      clientName: 'n',
      description: 'd',
      status: 'new',
      notifiers: [] as any[],
    };
    const remove = appendAuthRequest(request);

    expect(getActiveAuthRequest('abc')).toBe(request);
    remove();
  });

  it('returns undefined for unknown auth requests', () => {
    expect(getActiveAuthRequest('does-not-exist')).toBeUndefined();
  });

  it('notifies pending listeners with failure when removed', () => {
    const notifier = vi.fn();
    const request = {
      id: 'xyz',
      clientId: 'c',
      clientName: 'n',
      description: 'd',
      status: 'new',
      notifiers: [notifier],
    };
    const remove = appendAuthRequest(request);

    remove();

    expect(getActiveAuthRequest('xyz')).toBeUndefined();
    expect(notifier).toHaveBeenCalledWith(false);
  });
});
