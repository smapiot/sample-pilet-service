import { describe, it, expect, vi } from 'vitest';
import { checkAuth, checkAuthRequestId } from './index';
import { appendAuthRequest } from '../db';

function mockRes() {
  const res: any = {};
  res.status = vi.fn(() => res);
  res.json = vi.fn(() => res);
  return res;
}

describe('checkAuth Middleware', () => {
  const keys = ['abc123', 'def456'];
  const authUrl = 'http://localhost/api/v1/auth';

  it('calls next for a valid API key', async () => {
    const next = vi.fn();
    const res = mockRes();
    await checkAuth(keys, authUrl)({ headers: { authorization: 'Basic def456' } } as any, res, next);

    expect(next).toHaveBeenCalled();
    expect(res.status).not.toHaveBeenCalled();
  });

  it('accepts the scheme case-insensitively', async () => {
    const next = vi.fn();
    await checkAuth(keys, authUrl)({ headers: { authorization: 'BASIC abc123' } } as any, mockRes(), next);
    expect(next).toHaveBeenCalled();
  });

  it.each([
    ['missing header', undefined],
    ['unknown key', 'Basic 999999'],
    ['wrong scheme', 'Bearer abc123'],
    ['key without scheme', 'abc123'],
  ])('rejects with 401 for %s', async (_, authorization) => {
    const next = vi.fn();
    const res = mockRes();
    await checkAuth(keys, authUrl)({ headers: { authorization } } as any, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: false, interactiveAuth: authUrl }));
  });
});

describe('checkAuthRequestId Middleware', () => {
  it('rejects with 400 if the id is missing', async () => {
    const next = vi.fn();
    const res = mockRes();
    await checkAuthRequestId()({ query: {} } as any, res, next);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(next).not.toHaveBeenCalled();
  });

  it('rejects with 404 if the request does not exist', async () => {
    const next = vi.fn();
    const res = mockRes();
    await checkAuthRequestId()({ query: { id: 'unknown' } } as any, res, next);

    expect(res.status).toHaveBeenCalledWith(404);
    expect(next).not.toHaveBeenCalled();
  });

  it('calls next if the request exists', async () => {
    const remove = appendAuthRequest({
      id: 'known',
      clientId: '',
      clientName: '',
      description: '',
      status: 'new',
      notifiers: [],
    });
    const next = vi.fn();
    await checkAuthRequestId()({ query: { id: 'known' } } as any, mockRes(), next);

    expect(next).toHaveBeenCalled();
    remove();
  });
});
