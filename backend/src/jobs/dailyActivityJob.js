// Daily accountability job (default 7 PM IST, Mon-Sat):
//  1. Every active salesperson who logged ZERO activities today gets a reminder email (admins in copy).
//  2. Admins get one daily report with each person's numbers.
// Each email is sent at most once per person per day (notification_log), so re-runs are safe.
const userModel = require('../models/userModel');
const reportModel = require('../models/reportModel');
const notificationModel = require('../models/notificationModel');
const { sendEmail } = require('../services/emailService');
const env = require('../config/env');
const { todayIST } = require('../utils/helpers');

const hours = (min) => {
  if (!min) return '0m';
  const h = Math.floor(min / 60);
  return h ? `${h}h ${min % 60}m` : `${min}m`;
};

async function sendOnce({ key, type, to, subject, text }) {
  const recipients = [...new Set(to.filter(Boolean))];
  if (recipients.length === 0) return false;
  if (!(await notificationModel.claim({ key, type, sentTo: recipients.join(',') }))) return false;
  try {
    await sendEmail({ to: recipients, subject, text });
    return true;
  } catch (err) {
    await notificationModel.release(key);
    console.error(`[daily] email "${key}" failed:`, err.message);
    return false;
  }
}

function personLine(r) {
  const flag = r.role === 'sales' && r.activities === 0 ? '  ⚠ NO UPDATES' : '';
  return (
    `${r.name}${flag}\n` +
    `   Calls: ${r.calls} (${r.connected_calls} connected, talk ${hours(Math.round(r.talk_seconds / 60))})` +
    ` · Meetings: ${r.meetings} · All activities: ${r.activities}\n` +
    `   New accounts: ${r.accounts_added} · New leads: ${r.leads_converted}` +
    ` · Deals created: ${r.deals_created} · Stage moves: ${r.stage_moves}` +
    ` · Time on CRM: ${hours(r.minutes_online)}`
  );
}

async function runDailyActivityJob({ date = todayIST() } = {}) {
  const rows = await reportModel.activityByUser({ from: date, to: date });
  const adminEmails = (await userModel.listActiveAdmins()).map((a) => a.email);
  const sales = rows.filter((r) => r.role === 'sales' && r.is_active);

  const result = { date, sales_people: sales.length, reminders_sent: 0, report_sent: false };

  // 1. "No updates today" reminders
  for (const person of sales.filter((r) => r.activities === 0)) {
    const sent = await sendOnce({
      key: `daily-no-update:${person.user_id}:${date}`,
      type: 'daily_no_update',
      to: [person.email, ...adminEmails],
      subject: `No CRM updates today (${date}) – ${person.name}`,
      text: [
        `Hi ${person.name},`,
        '',
        `No calls, meetings or notes were logged in the CRM today (${date}).`,
        'Please log today\'s work before you sign off: what you discussed, the outcome, and the next follow-up date.',
        '',
        `Open My Day: ${env.clientUrl}/my-day`,
      ].join('\n'),
    });
    if (sent) result.reminders_sent++;
  }

  // 2. Daily report to admins: every active salesperson, plus anyone else who logged something today
  const people = rows.filter((r) => (r.role === 'sales' && r.is_active) || r.activities > 0);
  result.report_sent = await sendOnce({
    key: `daily-report:${date}`,
    type: 'daily_report',
    to: adminEmails,
    subject: `Daily sales activity – ${date}`,
    text: [`Sales activity for ${date}`, '', ...people.map(personLine), '', `Details: ${env.clientUrl}/team-activity`].join('\n'),
  });

  console.log('[daily]', result);
  return result;
}

module.exports = { runDailyActivityJob };
