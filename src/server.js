'use strict';

const { buildApp } = require('./app');

const config = {
    port: Number(process.env.PORT) || 3000,
    login: process.env.AUTH_LOGIN,
    password: process.env.AUTH_PASSWORD,
    jwtSecret: process.env.JWT_SECRET,
    externalApiBaseUrl: process.env.API_BASE_URL,
    externalApiKey: process.env.API_KEY,
    logger: true,
};

const app = buildApp(config);

app.listen({ port: config.port, host: '0.0.0.0' }, (err) => {
    if (err) {
        app.log.error(err);
        process.exit(1);
    }
});