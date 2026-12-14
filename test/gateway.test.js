'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildApp } = require('../src/app');
const { createPayload, signToken } = require('../src/jwt');

const NOW = 1_700_000_000;
const config = {
    login: 'student',
    password: 'secret-pass',
    jwtSecret: 'test-secret',
    externalApiBaseUrl: 'https://external.test',
    externalApiKey: '',
    now: () => NOW,
};

const validToken = () => signToken(createPayload('student', NOW), config.jwtSecret);
const bearer = (token) => ({ authorization: `Bearer ${token}` });

const productsBody = {
    data: [{ id: 1, name: 'Laptop' }],
    pagination: { page: 2, totalPages: 6 },
};

const stubFetch = (t, impl) => t.mock.method(globalThis, 'fetch', impl);
const jsonResponse = (body, status = 200) =>
    new Response(JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json' },
    });

test('POST /auth returns a token for correct credentials', async () => {
    const app = buildApp(config);
    const res = await app.inject({
        method: 'POST',
        url: '/auth',
        payload: { login: 'student', password: 'secret-pass' },
    });
    assert.equal(res.statusCode, 200);
    assert.equal(typeof res.json().token, 'string');
});

test('POST /auth returns 401 for a wrong password or empty body', async () => {
    const app = buildApp(config);
    const wrong = await app.inject({
        method: 'POST',
        url: '/auth',
        payload: { login: 'student', password: 'nope' },
    });
    assert.equal(wrong.statusCode, 401);

    const empty = await app.inject({ method: 'POST', url: '/auth', payload: {} });
    assert.equal(empty.statusCode, 401);
});

test('GET / serves the page without a token', async () => {
    const app = buildApp(config);
    const res = await app.inject({ method: 'GET', url: '/' });
    assert.equal(res.statusCode, 200);
    assert.match(res.headers['content-type'], /text\/html/);
});

test('/api/* returns 401 and never calls the external API without a valid token', async (t) => {
    const fetchMock = stubFetch(t, async () => jsonResponse(productsBody));
    const app = buildApp(config);

    const expired = signToken(createPayload('student', NOW - 1000), config.jwtSecret);
    const cases = [
        { name: 'no header', headers: {} },
        { name: 'wrong scheme', headers: { authorization: `Basic ${validToken()}` } },
        { name: 'garbage token', headers: bearer('garbage') },
        { name: 'bad signature', headers: bearer(`${validToken()}x`) },
        { name: 'expired token', headers: bearer(expired) },
    ];

    for (const { name, headers } of cases) {
        const res = await app.inject({ method: 'GET', url: '/api/products', headers });
        assert.equal(res.statusCode, 401, name);
        assert.equal(typeof res.json().error, 'string', name);
    }

    const unknown = await app.inject({ method: 'GET', url: '/api/unknown' });
    assert.equal(unknown.statusCode, 401);
    assert.equal(fetchMock.mock.callCount(), 0);
});

test('GET /api/products proxies to the external API and forwards query params', async (t) => {
    const fetchMock = stubFetch(t, async () => jsonResponse(productsBody));
    const app = buildApp(config);

    const res = await app.inject({
        method: 'GET',
        url: '/api/products?page=2&limit=10&evil=1',
        headers: bearer(validToken()),
    });

    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.json(), productsBody);
    assert.equal(fetchMock.mock.callCount(), 1);

    const [calledUrl] = fetchMock.mock.calls[0].arguments;
    const url = new URL(calledUrl);
    assert.equal(url.origin, 'https://external.test');
    assert.equal(url.pathname, '/api/products');
    assert.equal(url.searchParams.get('page'), '2');
    assert.equal(url.searchParams.get('limit'), '10');
    assert.equal(url.searchParams.has('evil'), false);
});

test('gateway answers 502 with JSON when the external API returns an error', async (t) => {
    stubFetch(t, async () => jsonResponse({ message: 'boom' }, 500));
    const app = buildApp(config);

    const res = await app.inject({
        method: 'GET',
        url: '/api/products',
        headers: bearer(validToken()),
    });
    assert.equal(res.statusCode, 502);
    assert.equal(typeof res.json().error, 'string');
});

test('gateway answers 502 and does not crash when fetch fails', async (t) => {
    stubFetch(t, async () => {
        throw new TypeError('fetch failed');
    });
    const app = buildApp(config);

    const res = await app.inject({
        method: 'GET',
        url: '/api/products',
        headers: bearer(validToken()),
    });
    assert.equal(res.statusCode, 502);
    assert.equal(typeof res.json().error, 'string');
});
