import { useEffect, useState } from 'react';
import { api, errorMessage } from '../../api/client.js';
import { useFetch } from '../../hooks/useFetch.js';
import {
  ACTIVITY_TYPES,
  OUTCOMES,
  OUTCOME_REQUIRED_TYPES,
  addDaysString,
  nowLocalInput,
  todayString,
} from '../../utils/format.js';
import Field, { bind } from '../Field.jsx';

const QUICK_DATES = [
  { label: 'Tomorrow', days: 1 },
  { label: 'In 3 days', days: 3 },
  { label: 'Next week', days: 7 },
  { label: 'In 2 weeks', days: 14 },
];

/**
 * Log a call / meeting / email / WhatsApp / note on an account.
 * Loads the account's contacts and deals itself. Calls onSaved(activity) after saving.
 */
export default function ActivityForm({ accountId, dealId, contactId, onSaved, onCancel }) {
  const { data } = useFetch(`/accounts/${accountId}`);
  const contacts = data?.contacts || [];
  const openDeals = (data?.deals || []).filter((d) => d.stage !== 'won' && d.stage !== 'lost');

  const [form, setForm] = useState({
    type: 'meeting',
    contact_id: contactId || '',
    deal_id: dealId || '',
    direction: 'outbound',
    outcome: '',
    occurred_at: nowLocalInput(),
    duration_minutes: '',
    notes: '',
    next_follow_up_at: '',
    no_follow_up: false,
  });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  // Default to the primary contact once contacts load.
  useEffect(() => {
    if (!form.contact_id && contacts.length) {
      const primary = contacts.find((c) => c.is_primary) || contacts[0];
      setForm((f) => ({ ...f, contact_id: String(primary.id) }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contacts.length]);

  const needsOutcome = OUTCOME_REQUIRED_TYPES.includes(form.type);
  const showDuration = form.type === 'call' || form.type === 'meeting';
  const selectedDeal = openDeals.find((d) => String(d.id) === String(form.deal_id));

  async function handleSubmit(e) {
    e.preventDefault();
    if (!form.next_follow_up_at && !form.no_follow_up) {
      setError('Pick the next follow-up date, or tick "No follow-up needed".');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const payload = {
        account_id: accountId,
        type: form.type,
        contact_id: form.contact_id || null,
        deal_id: form.deal_id || null,
        direction: form.type === 'call' ? form.direction : null,
        outcome: form.outcome || null,
        occurred_at: form.occurred_at,
        duration_minutes: showDuration ? form.duration_minutes : null,
        notes: form.notes,
        next_follow_up_at: form.no_follow_up ? null : form.next_follow_up_at,
        no_follow_up: form.no_follow_up,
      };
      const res = await api.post('/activities', payload);
      onSaved?.(res.data);
    } catch (err) {
      setError(errorMessage(err));
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="form-grid">
      <div className="field field-full">
        <span className="field-label">Type</span>
        <div className="segmented">
          {/* Calls use the guided "Call result" screen instead */}
          {ACTIVITY_TYPES.filter((t) => t.value !== 'call').map((t) => (
            <button
              type="button"
              key={t.value}
              className={form.type === t.value ? 'active' : ''}
              onClick={() => setForm({ ...form, type: t.value, outcome: OUTCOME_REQUIRED_TYPES.includes(t.value) ? form.outcome : '' })}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <Field label="Contact person">
        <select {...bind(form, setForm, 'contact_id')}>
          <option value="">—</option>
          {contacts.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
              {c.phone ? ` · ${c.phone}` : ''}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Related deal">
        <select {...bind(form, setForm, 'deal_id')}>
          <option value="">General (no deal)</option>
          {openDeals.map((d) => (
            <option key={d.id} value={d.id}>
              {d.title}
            </option>
          ))}
        </select>
      </Field>

      {form.type === 'call' && (
        <Field label="Direction">
          <select {...bind(form, setForm, 'direction')}>
            <option value="outbound">We called them</option>
            <option value="inbound">They called us</option>
          </select>
        </Field>
      )}
      {(needsOutcome || form.type !== 'note') && (
        <Field label="Outcome" required={needsOutcome}>
          <select {...bind(form, setForm, 'outcome')} required={needsOutcome}>
            <option value="">Select…</option>
            {OUTCOMES.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </Field>
      )}
      <Field label="When">
        <input type="datetime-local" {...bind(form, setForm, 'occurred_at')} max={`${todayString()}T23:59`} />
      </Field>
      {showDuration && (
        <Field label="Duration (minutes)">
          <input type="number" min="0" max="600" step="1" {...bind(form, setForm, 'duration_minutes')} />
        </Field>
      )}

      <Field label="What was discussed" required full>
        <textarea
          rows={4}
          {...bind(form, setForm, 'notes')}
          required
          placeholder="e.g. Spoke to Ravi. They use Proofpoint, renewal in March. Wants a quote for 500 users and a demo for the CISO."
        />
      </Field>

      <div className="field field-full">
        <span className="field-label">
          Next follow-up <span className="required">*</span>
          <span className="field-hint"> — {selectedDeal ? `saved on deal "${selectedDeal.title}"` : 'saved on the account'}</span>
        </span>
        <div className="followup-row">
          <input
            type="date"
            min={todayString()}
            value={form.next_follow_up_at}
            disabled={form.no_follow_up}
            onChange={(e) => setForm({ ...form, next_follow_up_at: e.target.value })}
          />
          {QUICK_DATES.map((q) => (
            <button
              type="button"
              key={q.days}
              className={`chip ${form.next_follow_up_at === addDaysString(q.days) ? 'active' : ''}`}
              disabled={form.no_follow_up}
              onClick={() => setForm({ ...form, next_follow_up_at: addDaysString(q.days) })}
            >
              {q.label}
            </button>
          ))}
        </div>
        <label className="checkbox">
          <input type="checkbox" checked={form.no_follow_up} onChange={(e) => setForm({ ...form, no_follow_up: e.target.checked })} />
          No follow-up needed
        </label>
      </div>

      {error && <div className="alert alert-error field-full">{error}</div>}
      <div className="form-actions field-full">
        <button type="button" className="btn btn-ghost" onClick={onCancel}>
          Cancel
        </button>
        <button className="btn btn-primary" disabled={saving}>
          {saving ? 'Saving…' : 'Save'}
        </button>
      </div>
    </form>
  );
}
