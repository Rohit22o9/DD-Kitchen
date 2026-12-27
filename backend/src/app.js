const crypto = require('crypto');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const morgan = require('morgan');
const env = require('./config/env');
const routes = require('./routes');
const { globalLimiter } = require('./middlewares/rateLimiters');
const { errorHandler, notFoundHandler } = require('./middlewares/errorHandler');

const createApp = () => {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', env.trustProxy);

  app.use((req, res, next) => {
    req.id = crypto.randomUUID();
    res.setHeader('X-Request-Id', req.id);
    next();
  });

  app.use(helmet());
  app.use(
    cors({
      origin(origin, cb) {
        // Non-browser clients send no Origin header.
        if (!origin || env.corsOrigins.includes(origin)) return cb(null, true);
        return cb(null, false);
      },
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
      allowedHeaders: ['Content-Type', 'Authorization'],
      maxAge: 600,
    })
  );
  // Count requests before reading their bodies. Responses can hold personal data, so nothing is cached.
  app.use('/api', globalLimiter, (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  // Bank statement uploads are bigger; that route has its own parser, behind its super admin check.
  const json = express.json({ limit: '100kb' });
  app.use((req, res, next) => (req.path === '/api/invoices/reconcile' ? next() : json(req, res, next)));

  if (!env.isTest) {
    morgan.token('id', (req) => req.id);
    // Path only: search terms in the query string can contain names and emails.
    morgan.token('path', (req) => req.originalUrl.split('?')[0]);
    app.use(morgan(env.isProd ? '{"level":"http","request_id":":id","method":":method","path":":path","status"::status,"ms"::response-time}' : 'dev'));
  }

  app.use('/api', routes);
  app.get('/', (req, res) => res.json({ service: 'Daily Drop Kitchen API', health: '/api/health' }));
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
};

module.exports = { createApp };
