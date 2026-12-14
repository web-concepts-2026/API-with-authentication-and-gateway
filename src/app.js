'use strict';

const path = require('node:path');
const crypto = require('node:crypto');
const Fastify = require('fastify');
const fastifyStatic = require('@fastify/static');
const { createPayload, signToken, verifyToken } = require('./jwt.js');

const ALLOWED_QUERY_PARAMS = ['page', 'limit', 'search'];
const EXTERNAL_TIMEOUT_MS = 5000;

const nowInSeconds = () => Math.floor(Date.now() / 1000);

const safeEqual = (a, b) => {
    const hashA = crypto.createHash('sha256').update(String(a)).digest();
    const hashB = crypto.createHash('sha256').update(String(b)).digest();
    return crypto.timingSafeEqual(hashA, hashB);
};

const isApiPath = (url) => {
    const pathname = url.split('?')[0];
    return pathname === '/api' || pathname.startsWith('/api/');
};

function createAuthHook(config) {
    const now = config.now || nowInSeconds;

    return async function authHook(request, reply) {
        if (!isApiPath(request.url)) return;

        const header = request.headers.authorization;
        if (typeof header !== 'string') {
            return reply.code(401).send({ error: 'Authorization header is missing' });
        }

        const [scheme, token, ...rest] = header.split(' ');
        if (scheme !== 'Bearer' || !token || rest.length > 0) {
            return reply.code(401).send({ error: 'Authorization scheme must be Bearer' });
        }

        const result = verifyToken(token, config.jwtSecret, now());
        if (!result.valid) {
            return reply.code(401).send({ error: result.reason });
        }

        request.user = result.payload;
    };
}

function buildApp(config) {
    const app = Fastify({ logger: config.logger ?? false });
    const now = config.now || nowInSeconds;

    app.addHook('onRequest', createAuthHook(config));

    app.register(fastifyStatic, {
        root: path.join(__dirname, '..', 'public'),
    });

    app.post('/auth', async (request, reply) => {
        const { login, password } = request.body || {};

        const ok =
            typeof login === 'string' &&
            typeof password === 'string' &&
            safeEqual(login, config.login) &&
            safeEqual(password, config.password);

        if (!ok) {
            return reply.code(401).send({ error: 'Invalid login or password' });
        }

        const token = signToken(createPayload(login, now()), config.jwtSecret);
        return { token };
    });

    app.get('/api/products', async (request, reply) => {
        const params = new URLSearchParams();
        for (const key of ALLOWED_QUERY_PARAMS) {
            const value = request.query[key];
            if (typeof value === 'string' && value !== '') params.set(key, value);
        }

        const base = config.externalApiBaseUrl.replace(/\/+$/, '');
        const url = `${base}/api/products?${params}`;
        const headers = { Accept: 'application/json' };
        if (config.externalApiKey) headers['X-API-Key'] = config.externalApiKey;

        try {
            const response = await fetch(url, {
                headers,
                signal: AbortSignal.timeout(EXTERNAL_TIMEOUT_MS),
            });
            if (!response.ok) {
                return reply
                    .code(502)
                    .send({ error: `External API responded with ${response.status}` });
            }
            return await response.json();
        } catch (error) {
            request.log.error(error);
            return reply.code(502).send({ error: 'External API is unavailable' });
        }
    });

    return app;
}

module.exports = { buildApp, createAuthHook };
