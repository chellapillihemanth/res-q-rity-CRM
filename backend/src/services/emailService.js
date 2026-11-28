// Sends emails through SMTP. With no SMTP_HOST set (dev), emails are printed to the console.
const nodemailer = require('nodemailer');
const env = require('../config/env');

let transporter = null;
if (env.smtp.host) {
  transporter = nodemailer.createTransport({
    host: env.smtp.host,
    port: env.smtp.port,
    secure: env.smtp.secure,
    auth: env.smtp.user ? { user: env.smtp.user, pass: env.smtp.pass } : undefined,
  });
}

/**
 * @param {{ to: string|string[], subject: string, text: string, html?: string }} mail
 */
async function sendEmail({ to, subject, text, html }) {
  const recipients = (Array.isArray(to) ? to : [to]).filter(Boolean);
  if (recipients.length === 0) return;

  if (!transporter) {
    console.log(`\n[email:dev] To: ${recipients.join(', ')}\nSubject: ${subject}\n${text}\n`);
    return;
  }

  await transporter.sendMail({ from: env.smtp.from, to: recipients.join(', '), subject, text, html });
}

module.exports = { sendEmail };
