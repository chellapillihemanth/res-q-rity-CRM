// Builds the Express app: global middlewares -> routes -> error handling.
const fs = require('fs');
const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const env = require('./config/env');
const routes = require('./routes');
const { notFound, errorHandler } = require('./middlewares/errorHandler');

const app = express();

app.set('trust proxy', 1); // correct client IPs behind nginx / a load balancer
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        // Browser calling: the Plivo phone line and its ring tones.
        'connect-src': ["'self'", 'https://*.plivo.com', 'wss://*.plivo.com'],
        'media-src': ["'self'", 'blob:', 'https://*.plivo.com'],
      },
    },
  })
);
app.use(cors({ origin: env.clientUrl, credentials: true }));
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

app.get('/api/health', (req, res) => res.json({ ok: true, time: new Date().toISOString() }));
app.use('/api', routes);

// In production the backend also serves the built screens (in dev, Vite does that on port 5173).
const DIST = path.join(__dirname, '../../frontend/dist');
if (env.isProd && fs.existsSync(path.join(DIST, 'index.html'))) {
  // File names in /assets change with every build, so browsers can keep them for a year.
  app.use('/assets', express.static(path.join(DIST, 'assets'), { maxAge: '1y', immutable: true }), notFound);
  app.use(express.static(DIST, { index: false }));
  // Any other page address (/calls, /accounts/5) opens the app; React Router picks the page.
  app.get(/^\/(?!api(\/|$))/, (req, res) => {
    res.set('Cache-Control', 'no-cache');
    res.sendFile(path.join(DIST, 'index.html'));
  });
}

app.use(notFound);
app.use(errorHandler);

module.exports = app;
