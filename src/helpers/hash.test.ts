import { describe, it, expect } from 'vitest';
import { createHash } from 'crypto';
import { computeHash, computeIntegrity } from './hash';

describe('Hash Helpers', () => {
  it('computes the sha1 hex digest of the content', () => {
    const expected = createHash('sha1').update('hello').digest('hex');
    expect(computeHash('hello')).toBe(expected);
  });

  it('treats missing content like empty content for the hash', () => {
    expect(computeHash(undefined)).toBe(computeHash(''));
  });

  it('computes a sha256 subresource integrity value', () => {
    const expected = `sha256-${createHash('sha256').update('hello').digest('base64')}`;
    expect(computeIntegrity('hello')).toBe(expected);
  });

  it('treats missing content like empty content for the integrity', () => {
    expect(computeIntegrity(undefined)).toBe(computeIntegrity(''));
  });

  it('produces different values for different content', () => {
    expect(computeHash('a')).not.toBe(computeHash('b'));
    expect(computeIntegrity('a')).not.toBe(computeIntegrity('b'));
  });
});
