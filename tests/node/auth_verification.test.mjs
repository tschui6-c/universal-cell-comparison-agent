import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyFirebaseIdToken } from '../../src_server/auth/middleware.js';

const DECODED = { uid: 'u1', email: 'researcher@lab.example.org' };

function mockClient({ signatureError = null, revocationError = null } = {}) {
  return {
    async verifyIdToken(_token, checkRevoked) {
      if (!checkRevoked) {
        if (signatureError) throw signatureError;
        return DECODED;
      }
      if (revocationError) throw revocationError;
      return DECODED;
    },
  };
}

function authErr(code) {
  const e = new Error(code);
  e.code = code;
  return e;
}

test('Auth: valid token accepted when revocation check succeeds', async () => {
  assert.deepEqual(await verifyFirebaseIdToken(mockClient(), 't'), DECODED);
});

test('Auth: valid token accepted when revocation lookup lacks IAM permission (Cloud Run regression)', async () => {
  const client = mockClient({ revocationError: authErr('auth/insufficient-permission') });
  assert.deepEqual(await verifyFirebaseIdToken(client, 't'), DECODED);
});

test('Auth: bad signature / expired token is still rejected', async () => {
  const client = mockClient({ signatureError: authErr('auth/id-token-expired') });
  await assert.rejects(() => verifyFirebaseIdToken(client, 't'), /auth\/id-token-expired/);
});

test('Auth: revoked token and disabled user are still rejected', async () => {
  for (const code of ['auth/id-token-revoked', 'auth/user-disabled']) {
    const client = mockClient({ revocationError: authErr(code) });
    await assert.rejects(() => verifyFirebaseIdToken(client, 't'), new RegExp(code));
  }
});
