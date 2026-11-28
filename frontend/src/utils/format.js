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
  { value: 'disqualified', label: 'Disqualified' },
];

export const DEAL_TYPES = [
  { value: 'new', label: 'New' },
  { value: 'renewal', label: 'Renewal' },
  { value: 'upsell', label: 'Upsell' },
];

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

export function todayString() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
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
