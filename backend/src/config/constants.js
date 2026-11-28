// Business constants shared by controllers and reports.

const ROLES = { ADMIN: 'admin', SALES: 'sales' };

// Account lifecycle: one table, the stage tells us prospect vs lead vs customer.
const LIFECYCLE_STAGES = ['prospect', 'lead', 'customer', 'churned', 'disqualified'];

// Stages that count as "converted to lead" for the prospect -> lead ratio.
const LEAD_OR_BEYOND = ['lead', 'customer'];

// Deal pipeline stages, in order.
const OPEN_DEAL_STAGES = ['first_call', 'lead_qualified', 'negotiation', 'key_negotiation'];
const CLOSED_DEAL_STAGES = ['won', 'lost'];
const DEAL_STAGES = [...OPEN_DEAL_STAGES, ...CLOSED_DEAL_STAGES];

// Win probability per stage, used for the weighted pipeline value.
const STAGE_PROBABILITY = {
  first_call: 0.1,
  lead_qualified: 0.25,
  negotiation: 0.5,
  key_negotiation: 0.75,
  won: 1,
  lost: 0,
};

const DEAL_TYPES = ['new', 'renewal', 'upsell'];

// ---- Activities (Phase 2) ----
const ACTIVITY_TYPES = ['call', 'meeting', 'email', 'whatsapp', 'note'];
const ACTIVITY_DIRECTIONS = ['outbound', 'inbound'];
const ACTIVITY_OUTCOMES = [
  'interested',
  'callback',
  'meeting_scheduled',
  'not_interested',
  'no_answer',
  'busy',
  'wrong_number',
  'left_message',
  'other',
];
// Outcomes that mean a real conversation happened (for "connected calls").
const CONNECTED_OUTCOMES = ['interested', 'callback', 'meeting_scheduled', 'not_interested'];
// Outcomes that turn a prospect into a lead automatically.
const PROMOTE_TO_LEAD_OUTCOMES = ['interested', 'meeting_scheduled'];
// Types where an outcome must be chosen.
const OUTCOME_REQUIRED_TYPES = ['call', 'meeting'];
const ACCOUNT_SOURCES = ['apollo', 'referral', 'manual', 'other'];
const SUBSCRIPTION_STATUSES = ['active', 'expired', 'cancelled'];

module.exports = {
  ROLES,
  LIFECYCLE_STAGES,
  LEAD_OR_BEYOND,
  OPEN_DEAL_STAGES,
  CLOSED_DEAL_STAGES,
  DEAL_STAGES,
  STAGE_PROBABILITY,
  DEAL_TYPES,
  ACTIVITY_TYPES,
  ACTIVITY_DIRECTIONS,
  ACTIVITY_OUTCOMES,
  CONNECTED_OUTCOMES,
  PROMOTE_TO_LEAD_OUTCOMES,
  OUTCOME_REQUIRED_TYPES,
  ACCOUNT_SOURCES,
  SUBSCRIPTION_STATUSES,
};
