// Lead qualification: 6 things we want to know about every prospect.
// The score is simply how many of them are known (0-6).
const AppError = require('./AppError');

const QUAL_FIELDS = [
  'qual_need',
  'qual_current_tools',
  'qual_users',
  'qual_decision_maker',
  'qual_decision_maker_name',
  'qual_budget',
  'qual_timeline',
];

/** Accepts { need, current_tools, users, decision_maker, decision_maker_name, budget, timeline } */
function cleanQualification(input = {}) {
  const out = {};
  const text = (v, max) => (v === undefined ? undefined : String(v ?? '').trim().slice(0, max) || null);

  if (input.need !== undefined) out.qual_need = text(input.need, 255);
  if (input.current_tools !== undefined) out.qual_current_tools = text(input.current_tools, 255);
  if (input.users !== undefined) {
    const n = input.users === '' || input.users === null ? null : parseInt(input.users, 10);
    if (n !== null && (!Number.isInteger(n) || n < 0)) throw new AppError(400, 'Users must be a positive number');
    out.qual_users = n;
  }
  if (input.decision_maker !== undefined) {
    const v = input.decision_maker || null;
    if (v !== null && !['yes', 'no'].includes(v)) throw new AppError(400, 'decision_maker must be yes or no');
    out.qual_decision_maker = v;
  }
  if (input.decision_maker_name !== undefined) out.qual_decision_maker_name = text(input.decision_maker_name, 150);
  if (input.budget !== undefined) out.qual_budget = text(input.budget, 100);
  if (input.timeline !== undefined) out.qual_timeline = text(input.timeline, 50);
  return out;
}

/** Need, current setup, size, authority (decision maker known), budget, timeline. */
function qualificationScore(q) {
  return [
    q.qual_need,
    q.qual_current_tools,
    q.qual_users,
    q.qual_decision_maker === 'yes' || q.qual_decision_maker_name,
    q.qual_budget,
    q.qual_timeline,
  ].filter((v) => v !== null && v !== undefined && v !== '' && v !== false).length;
}

module.exports = { QUAL_FIELDS, cleanQualification, qualificationScore };
