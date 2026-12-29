// Reads .env once and exposes typed config to the rest of the app.
require('dotenv').config();

const isProd = process.env.NODE_ENV === 'production';

if (isProd && !process.env.JWT_SECRET) {
  throw new Error('JWT_SECRET must be set in production');
}

const clientUrl = process.env.CLIENT_URL || 'http://localhost:5173';
const digits = (text) => String(text || '').replace(/\D/g, '');

const env = {
  isProd,
  port: Number(process.env.PORT) || 5000,
  host: process.env.HOST || undefined, // 127.0.0.1 on a server, so only the web server can reach the API
  clientUrl,

  db: {
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'resqrity_crm',
  },

  jwtSecret: process.env.JWT_SECRET || 'dev-only-secret-do-not-use-in-prod',
  sessionHours: Number(process.env.SESSION_HOURS) || 12,

  smtp: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT) || 587,
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.MAIL_FROM || 'Res-Q-Rity CRM <crm@resqrity.local>',
  },

  // Browser calling. Stays off until all three of ID, token and caller ID are set.
  plivo: {
    authId: process.env.PLIVO_AUTH_ID || '',
    authToken: process.env.PLIVO_AUTH_TOKEN || '',
    callerId: digits(process.env.PLIVO_CALLER_ID), // our Plivo number, e.g. 918012345678
    enabled: Boolean(process.env.PLIVO_AUTH_ID && process.env.PLIVO_AUTH_TOKEN && digits(process.env.PLIVO_CALLER_ID)),
    record: process.env.PLIVO_RECORD !== 'false',
    transcribe: process.env.PLIVO_TRANSCRIBE === 'true', // English only, charged per minute
    clientRegion: process.env.PLIVO_CLIENT_REGION || '', // empty = nearest Plivo location
    webhookUrl: (process.env.PLIVO_WEBHOOK_URL || clientUrl).replace(/\/+$/, ''), // public address Plivo can reach
    apiUrl: process.env.PLIVO_API_URL || 'https://api.plivo.com/v1',
  },
  recordingsDir: process.env.RECORDINGS_DIR || '', // keep our own copy of recordings here (needs a permanent disk)

  renewalReminderDays: (process.env.RENEWAL_REMINDER_DAYS || '60,30,7')
    .split(',')
    .map((d) => Number(d.trim()))
    .filter((d) => d > 0)
    .sort((a, b) => b - a), // largest first, e.g. [60, 30, 7]

  // When the "no updates today" check + admin daily report run (cron, IST). Default 7 PM Mon-Sat.
  dailyReportCron: process.env.DAILY_REPORT_CRON || '0 19 * * 1-6',

  timezone: 'Asia/Kolkata',
};

module.exports = env;
