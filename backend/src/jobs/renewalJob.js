// Renewal automation. Runs every morning (and once at startup). Safe to run any number of times.
//
// For each active subscription renewing within the reminder window (default 60 days):
//  1. Make sure an open RENEWAL deal exists in the pipeline (created once per renewal date).
//  2. Email the account owner + all admins at 60 / 30 / 7 days before, and when overdue
//     (each reminder only once, tracked in notification_log).
const env = require('../config/env');
const { withTransaction } = require('../config/db');
const subscriptionModel = require('../models/subscriptionModel');
const dealModel = require('../models/dealModel');
const userModel = require('../models/userModel');
const auditModel = require('../models/auditModel');
const notificationModel = require('../models/notificationModel');
const { sendEmail } = require('../services/emailService');
const { todayIST } = require('../utils/helpers');

const formatINR = (n) => (n ? `Rs ${Number(n).toLocaleString('en-IN')}` : 'not set');

/** Which reminder bucket a subscription is in: 60 / 30 / 7 / 'overdue'. */
function reminderBucket(daysLeft, thresholds) {
  if (daysLeft < 0) return 'overdue';
  const ascending = [...thresholds].sort((a, b) => a - b); // [7, 30, 60]
  return ascending.find((t) => daysLeft <= t) ?? null;
}

async function ensureRenewalDeal(sub) {
  const key = `renewal-deal:${sub.id}:${sub.next_renewal_date}`;
  const isNew = await notificationModel.claim({ key, type: 'renewal_deal' });
  if (!isNew) return false;

  try {
    const existing = await dealModel.findRenewalDealForSubscription(sub.id);
    if (existing) return false;

    await withTransaction(async (conn) => {
      const record = {
        account_id: sub.account_id,
        product_id: sub.product_id,
        owner_id: sub.owner_id,
        title: `Renewal - ${sub.product_name} (${sub.next_renewal_date})`,
        deal_type: 'renewal',
        stage: 'first_call',
        expected_min_inr: sub.value_inr,
        expected_max_inr: sub.value_inr,
        expected_close_date: sub.next_renewal_date,
        next_follow_up_at: todayIST(),
        parent_subscription_id: sub.id,
      };
      const dealId = await dealModel.create(record, conn);
      await dealModel.addStageHistory({ dealId, fromStage: null, toStage: 'first_call', changedBy: null }, conn);
      await auditModel.log({ actorId: null, entity: 'deal', entityId: dealId, action: 'auto_create_renewal', after: record }, conn);
    });
    return true;
  } catch (err) {
    await notificationModel.release(key); // retry next run
    throw err;
  }
}

async function sendReminder(sub, bucket, adminEmails) {
  const key = `renewal-reminder:${sub.id}:${sub.next_renewal_date}:${bucket}`;
  const recipients = [...new Set([sub.owner_email, ...adminEmails].filter(Boolean))];
  if (recipients.length === 0) return false;

  const isNew = await notificationModel.claim({
    key,
    type: 'renewal_reminder',
    sentTo: recipients.join(','),
    payload: { subscription_id: sub.id, days_left: sub.days_to_renewal },
  });
  if (!isNew) return false;

  const when = sub.days_to_renewal < 0 ? `was due ${Math.abs(sub.days_to_renewal)} day(s) ago` : `is due in ${sub.days_to_renewal} day(s)`;
  const subject = `Renewal ${sub.days_to_renewal < 0 ? 'OVERDUE' : 'reminder'}: ${sub.account_name} - ${sub.product_name}`;
  const text = [
    `The ${sub.oem_name} ${sub.product_name} subscription for ${sub.account_name} ${when} (${sub.next_renewal_date}).`,
    '',
    `Current value: ${formatINR(sub.value_inr)}`,
    `Account owner: ${sub.owner_name || 'unassigned'}`,
    `Client POC: ${sub.client_contact_name || '-'} ${sub.client_contact_email || ''} ${sub.client_contact_phone || ''}`,
    `OEM POC: ${sub.oem_contact_name || '-'} ${sub.oem_contact_email || ''} ${sub.oem_contact_phone || ''}`,
    '',
    `A renewal deal is in the pipeline. Open the CRM: ${env.clientUrl}/accounts/${sub.account_id}`,
  ].join('\n');

  try {
    await sendEmail({ to: recipients, subject, text });
    return true;
  } catch (err) {
    await notificationModel.release(key); // retry next run
    console.error(`[renewals] email failed for subscription ${sub.id}:`, err.message);
    return false;
  }
}

async function runRenewalJob() {
  const thresholds = env.renewalReminderDays;
  const maxDays = Math.max(...thresholds);
  const subs = await subscriptionModel.listDueForReminder(maxDays);
  const adminEmails = (await userModel.listActiveAdmins()).map((a) => a.email);

  const result = { checked: subs.length, deals_created: 0, emails_sent: 0, errors: 0 };

  for (const sub of subs) {
    try {
      if (await ensureRenewalDeal(sub)) result.deals_created++;
      const bucket = reminderBucket(sub.days_to_renewal, thresholds);
      if (bucket !== null && (await sendReminder(sub, bucket, adminEmails))) result.emails_sent++;
    } catch (err) {
      result.errors++;
      console.error(`[renewals] subscription ${sub.id} failed:`, err.message);
    }
  }

  console.log('[renewals]', result);
  return result;
}

module.exports = { runRenewalJob, reminderBucket };
