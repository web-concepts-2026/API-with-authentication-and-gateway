'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { TOKEN_LIFETIME_SECONDS, createPayload, signToken, verifyToken } = require('../src/jwt');

describe('JWT utilities', () => {
    const secret = 'test-secret-key';
    const now = 1000;

    it('creates payload with correct iat and exp', () => {
        const payload = createPayload('admin', now);
        assert.deepEqual(payload, {
            login: 'admin',
            iat: now,
            exp: now + TOKEN_LIFETIME_SECONDS,
        });
    });

    it('signs and verifies a valid token', () => {
        const payload = createPayload('admin', now);
        const token = signToken(payload, secret);
        const result = verifyToken(token, secret, now + 100);

        assert.equal(result.valid, true);
        assert.deepEqual(result.payload, payload);
    });

    it('rejects a token signed with a wrong secret', () => {
        const token = signToken(createPayload('admin', now), secret);
        const result = verifyToken(token, 'wrong-secret', now + 100);

        assert.equal(result.valid, false);
        assert.equal(result.reason, 'invalid signature');
    });

    it('rejects a token with tampered payload', () => {
        const token = signToken(createPayload('admin', now), secret);
        const [header, , signature] = token.split('.');
        const tamperedPayload = Buffer.from(
            JSON.stringify({ login: 'hacker', iat: now, exp: now + 900 })
        ).toString('base64url');

        const result = verifyToken(`${header}.${tamperedPayload}.${signature}`, secret, now + 100);
        assert.equal(result.valid, false);
        assert.equal(result.reason, 'invalid signature');
    });

    it('rejects an expired token', () => {
        const token = signToken(createPayload('admin', now), secret);
        const result = verifyToken(token, secret, now + TOKEN_LIFETIME_SECONDS);

        assert.equal(result.valid, false);
        assert.equal(result.reason, 'token expired');
    });

    it('rejects malformed or missing tokens', () => {
        assert.deepEqual(verifyToken('', secret, now), { valid: false, reason: 'missing token' });
        assert.deepEqual(verifyToken('only.two', secret, now), { valid: false, reason: 'malformed token' });
        assert.deepEqual(verifyToken('bad.json.here', secret, now), { valid: false, reason: 'malformed token' });
    });
});