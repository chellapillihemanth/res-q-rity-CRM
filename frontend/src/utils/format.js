// Labels and formatting shared by all pages.

export const DEAL_STAGES = [
  { value: 'first_call', label: 'First Call' },
  { value: 'lead_qualified', label: 'Lead Qualified' },
  { value: 'negotiation', label: 'Negotiation' },
  { value: 'key_negotiation', label: 'Key Negotiation' },
  { value: 'won', label: 'Won' },
  { value: 'lost', label: 'Lost' },
];
export const OPEN_STAGES = DEAL_STAGES.slice(0, 4);

export const LIFECYCLE_STAGES = [
  { value: 'prospect', label: 'Prospect' },
  { value: 'lead', label: 'Lead' },
  { value: 'customer', label: 'Customer' },
  { value: 'churned', label: 'Churned' },
  { value: 'disqualified', label: 'Not interested' },
];

export const DEAL_TYPES = [
  { value: 'new', label: 'New' },
  { value: 'renewal', label: 'Renewal' },
  { value: 'upsell', label: 'Upsell' },
];

export const ACTIVITY_TYPES = [
  { value: 'call', label: 'Call' },
  { value: 'meeting', label: 'Meeting' },
  { value: 'email', label: 'Email' },
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'note', label: 'Note' },
];

export const OUTCOMES = [
  { value: 'interested', label: 'Interested', tone: 'good' },
  { value: 'meeting_scheduled', label: 'Meeting scheduled', tone: 'good' },
  { value: 'callback', label: 'Asked to call back', tone: 'info' },
  { value: 'not_interested', label: 'Not interested', tone: 'bad' },
  { value: 'no_answer', label: 'No answer', tone: 'muted' },
  { value: 'busy', label: 'Busy / cut the call', tone: 'muted' },
  { value: 'left_message', label: 'Left a message', tone: 'muted' },
  { value: 'wrong_number', label: 'Wrong number', tone: 'bad' },
  { value: 'other', label: 'Other', tone: 'muted' },
];
export const OUTCOME_REQUIRED_TYPES = ['call', 'meeting'];

export const activityTypeLabel = (v) => ACTIVITY_TYPES.find((x) => x.value === v)?.label || v;
export const outcomeInfo = (v) => OUTCOMES.find((x) => x.value === v) || { label: v, tone: 'muted' };

// Prospect status tabs (must match backend accountModel VIEWS)
export const PROSPECT_TABS = [
  { key: 'new', label: 'New – never called' },
  { key: 'trying', label: 'Trying to reach' },
  { key: 'not_now', label: 'Spoke – not yet' },
  { key: 'not_interested', label: 'Not interested' },
  { key: 'converted', label: 'Became lead' },
];

// Lead qualification: 6 things to learn on the first calls.
export const QUAL_ITEMS = [
  { key: 'qual_need', label: 'Need', hint: 'What they want' },
  { key: 'qual_current_tools', label: 'Current setup', hint: 'Tools they use today' },
  { key: 'qual_users', label: 'Size', hint: 'Users / employees' },
  { key: 'qual_decision_maker', label: 'Decision maker', hint: 'Who signs off' },
  { key: 'qual_budget', label: 'Budget' },
  { key: 'qual_timeline', label: 'Timeline' },
];
export const TIMELINES = ['This month', 'This quarter', 'Next quarter', 'This year', 'No timeline'];

/** Which of the 6 qualification items are known for an account. */
export function qualificationChecklist(a) {
  return [
    { label: 'Need', value: a.qual_need },
    { label: 'Current setup', value: a.qual_current_tools },
    { label: 'Size', value: a.qual_users ? `${a.qual_users} users` : null },
    {
      label: 'Decision maker',
      value:
        a.qual_decision_maker === 'yes'
          ? `Yes${a.qual_decision_maker_name ? ` – ${a.qual_decision_maker_name}` : ''}`
          : a.qual_decision_maker_name
          ? `No – ${a.qual_decision_maker_name} decides`
          : null,
    },
    { label: 'Budget', value: a.qual_budget },
    { label: 'Timeline', value: a.qual_timeline },
  ];
}

export const REVIEW = {
  good: { label: 'Good call', tone: 'good' },
  needs_coaching: { label: 'Needs coaching', tone: 'bad' },
};

export const SOURCES = [
  { value: 'apollo', label: 'Apollo.io' },
  { value: 'referral', label: 'Referral' },
  { value: 'manual', label: 'Manual' },
  { value: 'other', label: 'Other' },
];

const findLabel = (list, value) => list.find((x) => x.value === value)?.label || value || '—';
export const stageLabel = (v) => findLabel(DEAL_STAGES, v);
export const lifecycleLabel = (v) => findLabel(LIFECYCLE_STAGES, v);
export const dealTypeLabel = (v) => findLabel(DEAL_TYPES, v);

/** 1250000 -> "₹12.5 L", 25000000 -> "₹2.5 Cr", 45000 -> "₹45,000" */
export function formatINR(value) {
  if (value === null || value === undefined || value === '') return '—';
  const n = Number(value);
  const trim = (x) => x.toFixed(2).replace(/\.?0+$/, '');
  if (Math.abs(n) >= 1e7) return `₹${trim(n / 1e7)} Cr`;
  if (Math.abs(n) >= 1e5) return `₹${trim(n / 1e5)} L`;
  return `₹${n.toLocaleString('en-IN')}`;
}

export function formatRange(min, max) {
  if (min == null && max == null) return '—';
  if (min == null || max == null || min === max) return formatINR(min ?? max);
  return `${formatINR(min)} – ${formatINR(max)}`;
}

/** Forms take money in lakhs (what the team talks in); the API stores rupees. */
export const lakhsToRupees = (l) => (l === '' || l === null || l === undefined ? null : Math.round(Number(l) * 100000));
export const rupeesToLakhs = (r) => (r === null || r === undefined ? '' : String(Number(r) / 100000));

/** "2026-11-28" or "2026-11-28 14:05:00" -> "28 Nov 2026" */
export function formatDate(value) {
  if (!value) return '—';
  const d = new Date(String(value).slice(0, 10) + 'T00:00:00');
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatDateTime(value) {
  if (!value) return '—';
  const d = new Date(String(value).replace(' ', 'T'));
  return d.toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

const pad2 = (n) => String(n).padStart(2, '0');

export function todayString() {
  return addDaysString(0);
}

/** Local date N days from today as 'YYYY-MM-DD'. */
export function addDaysString(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** Current local time for <input type="datetime-local">: 'YYYY-MM-DDTHH:MM' */
export function nowLocalInput() {
  const d = new Date();
  return `${addDaysString(0)}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

/** 'YYYY-MM-DD HH:MM:SS' -> '14:05' */
export const timeOf = (value) => (value ? String(value).slice(11, 16) : '');

/** 125 -> '2m 05s' */
export function formatDuration(seconds) {
  if (!seconds) return '';
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return m ? `${m}m${s ? ` ${pad2(s)}s` : ''}` : `${s}s`;
}

/** 'overdue' | 'today' | '' for follow-up date highlighting */
export function followUpState(date) {
  if (!date) return '';
  const day = String(date).slice(0, 10);
  const today = todayString();
  if (day < today) return 'overdue';
  if (day === today) return 'today';
  return '';
}

export function minutesToHours(min) {
  if (!min) return '0h';
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? `${h}h ${m}m` : `${m}m`;
}
