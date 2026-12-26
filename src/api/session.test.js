import { describe, it, expect, beforeEach, vi } from 'vitest';
import axios, { AxiosError } from 'axios';
import api from './axios';
import agentApi from './agent';

const tokenFor = (id, label) => `x.${btoa(JSON.stringify({ id, label }))}.x`;
const signIn = (id, n = '') => {
  localStorage.setItem('token', tokenFor(id, `access${n}`));
  localStorage.setItem('refreshToken', tokenFor(id, `refresh${n}`));
};
const signOut = () => {
  localStorage.removeItem('token');
  localStorage.removeItem('refreshToken');
};
const refreshed = (id) => ({ data: { data: { token: tokenFor(id, 'access2'), refreshToken: tokenFor(id, 'refresh2') } } });

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
}

const refusal = (config, code) => new AxiosError(
  'Unauthorized', 'ERR_BAD_REQUEST', config, null,
  { status: 401, data: { code }, config, headers: {} },
);

// The first try is refused as expired; a retry succeeds.
const expiresOnce = (config) => (config._retry
  ? Promise.resolve({ status: 200, data: 'ok', config, headers: {} })
  : Promise.reject(refusal(config, 'TOKEN_EXPIRED')));

describe.each([['axios', api], ['agent', agentApi]])('%s token refresh', (_name, client) => {
  let refresh;

  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    signIn('first');
    refresh = deferred();
    vi.spyOn(axios, 'post').mockReturnValue(refresh.promise);
    client.defaults.adapter = expiresOnce;
  });

  // Wrapped in an object so that awaiting `begin` does not wait for the request.
  const begin = async () => {
    const request = client.get('/thing').then((r) => r.data, () => 'rejected');
    await vi.waitFor(() => expect(axios.post).toHaveBeenCalled());
    return { request };
  };

  it('retries with the new token', async () => {
    const { request } = await begin();
    refresh.resolve(refreshed('first'));

    await expect(request).resolves.toBe('ok');
    expect(localStorage.getItem('token')).toBe(tokenFor('first', 'access2'));
  });

  it('does not sign back in after a sign-out', async () => {
    const { request } = await begin();
    signOut();
    refresh.resolve(refreshed('first'));

    await expect(request).resolves.toBe('rejected');
    expect(localStorage.getItem('token')).toBeNull();
    expect(localStorage.getItem('refreshToken')).toBeNull();
  });

  it.each([
    ['succeeds', () => refresh.resolve(refreshed('first'))],
    ['fails', () => refresh.reject(new Error('refused'))],
  ])('leaves the next person signed in when the old refresh %s', async (_outcome, finish) => {
    const { request } = await begin();
    signIn('second');
    finish();

    await expect(request).resolves.toBe('rejected');
    expect(localStorage.getItem('token')).toBe(tokenFor('second', 'access'));
    expect(localStorage.getItem('refreshToken')).toBe(tokenFor('second', 'refresh'));
  });
});
