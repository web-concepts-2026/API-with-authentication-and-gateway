'use strict';

const crypto = require('node:crypto');

const TOKEN_LIFETIME_SECONDS = 15 * 60;
const HEADER = { alg: 'HS256', typ: 'JWT' };

const toBase64Url = (input) => Buffer.from(input).toString('base64url');

const sign = (data, secret) =>
    crypto.createHmac('sha256', secret).update(data).digest('base64url');

function createPayload(login, nowInSeconds, lifetime = TOKEN_LIFETIME_SECONDS) {
    return { login, iat: nowInSeconds, exp: nowInSeconds + lifetime };
}

function signToken(payload, secret) {
    const header = toBase64Url(JSON.stringify(HEADER));
    const body = toBase64Url(JSON.stringify(payload));
    const signature = sign(`${header}.${body}`, secret);
    return `${header}.${body}.${signature}`;
}

function verifyToken(token, secret, nowInSeconds) {
    if (typeof token !== 'string' || token === '') {
        return { valid: false, reason: 'missing token' };
    }

    const parts = token.split('.');
    if (parts.length !== 3 || parts.some((part) => part === '')) {
        return { valid: false, reason: 'malformed token' };
    }

    const [headerPart, payloadPart, signaturePart] = parts;

    let header;
    let payload;
    try {
        header = JSON.parse(Buffer.from(headerPart, 'base64url').toString('utf8'));
        payload = JSON.parse(Buffer.from(payloadPart, 'base64url').toString('utf8'));
    } catch {
        return { valid: false, reason: 'malformed token' };
    }

    if (!header || header.alg !== 'HS256') {
        return { valid: false, reason: 'unsupported algorithm' };
    }

    const expected = Buffer.from(sign(`${headerPart}.${payloadPart}`, secret));
    const actual = Buffer.from(signaturePart);
    if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
        return { valid: false, reason: 'invalid signature' };
    }

    if (!payload || typeof payload !== 'object' || typeof payload.exp !== 'number') {
        return { valid: false, reason: 'malformed token' };
    }

    if (payload.exp <= nowInSeconds) {
        return { valid: false, reason: 'token expired' };
    }

    return { valid: true, payload };
}

module.exports = { TOKEN_LIFETIME_SECONDS, createPayload, signToken, verifyToken };
