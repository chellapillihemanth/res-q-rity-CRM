import { useState } from 'react';
import { errorMessage } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useFetch } from '../../hooks/useFetch.js';
import { DEAL_TYPES, OPEN_STAGES, lakhsToRupees, rupeesToLakhs } from '../../utils/format.js';
import Field, { bind } from '../Field.jsx';
import OwnerSelect from '../OwnerSelect.jsx';

/**
 * Create or edit a deal. Money is typed in lakhs and sent to the API in rupees.
 * If accountId is not given, an account picker is shown.
 */
export default function DealForm({ initial = {}, isNew = false, accountId, onSubmit, onCancel }) {
  const { isAdmin } = useAuth();
  const { data: products } = useFetch('/products');
  const { data: accounts } = useFetch(isNew && !accountId ? '/accounts?limit=200' : null);

  const [form, setForm] = useState({
    account_id: accountId || '',
    title: initial.title || '',
    product_id: initial.product_id || '',
    deal_type: initial.deal_type || 'new',
    stage: 'first_call',
    expected_min_lakhs: rupeesToLakhs(initial.expected_min_inr),
    expected_max_lakhs: rupeesToLakhs(initial.expected_max_inr),
    expected_close_date: initial.expected_close_date || '',
    first_call_at: initial.first_call_at || '',
    next_follow_up_at: initial.next_follow_up_at || '',
    notes: initial.notes || '',
    owner_id: '',
  });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const payload = {
        title: form.title,
        product_id: form.product_id || null,
        deal_type: form.deal_type,
        expected_min_inr: lakhsToRupees(form.expected_min_lakhs),
        expected_max_inr: lakhsToRupees(form.expected_max_lakhs),
        expected_close_date: form.expected_close_date || null,
        first_call_at: form.first_call_at || null,
        next_follow_up_at: form.next_follow_up_at || null,
        notes: form.notes,
      };
      if (isNew) {
        payload.account_id = form.account_id;
        payload.stage = form.stage;
        if (form.owner_id) payload.owner_id = form.owner_id;
      }
      await onSubmit(payload);
    } catch (err) {
      setError(errorMessage(err));
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="form-grid">
      {isNew && !accountId && (
        <Field label="Account" required full>
          <select {...bind(form, setForm, 'account_id')} required>
            <option value="">Select account…</option>
            {(accounts?.data || []).map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} ({a.lifecycle_stage})
              </option>
            ))}
          </select>
        </Field>
      )}
      <Field label="Deal title" required full>
        <input {...bind(form, setForm, 'title')} required placeholder="e.g. KnowBe4 SAT - 500 users" autoFocus />
      </Field>
      <Field label="Product">
        <select {...bind(form, setForm, 'product_id')}>
          <option value="">Not decided yet</option>
          {(products || []).map((p) => (
            <option key={p.id} value={p.id}>
              {p.oem_name} — {p.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Type">
        <select {...bind(form, setForm, 'deal_type')}>
          {DEAL_TYPES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>
      </Field>
      {isNew && (
        <Field label="Stage">
          <select {...bind(form, setForm, 'stage')}>
            {OPEN_STAGES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </Field>
      )}
      {isNew && isAdmin && (
        <Field label="Owner" hint="Defaults to the account owner">
          <OwnerSelect value={form.owner_id} onChange={(v) => setForm({ ...form, owner_id: v })} allLabel="Account owner" />
        </Field>
      )}
      <Field label="Expected value from (₹ lakhs)">
        <input type="number" min="0" step="0.01" {...bind(form, setForm, 'expected_min_lakhs')} placeholder="10" />
      </Field>
      <Field label="Expected value to (₹ lakhs)">
        <input type="number" min="0" step="0.01" {...bind(form, setForm, 'expected_max_lakhs')} placeholder="15" />
      </Field>
      <Field label="First call date">
        <input type="date" {...bind(form, setForm, 'first_call_at')} />
      </Field>
      <Field label="Next follow-up">
        <input type="date" {...bind(form, setForm, 'next_follow_up_at')} />
      </Field>
      <Field label="Expected close date">
        <input type="date" {...bind(form, setForm, 'expected_close_date')} />
      </Field>
      <Field label="Notes" full>
        <textarea rows={3} {...bind(form, setForm, 'notes')} />
      </Field>

      {error && <div className="alert alert-error field-full">{error}</div>}
      <div className="form-actions field-full">
        <button type="button" className="btn btn-ghost" onClick={onCancel}>
          Cancel
        </button>
        <button className="btn btn-primary" disabled={saving}>
          {saving ? 'Saving…' : isNew ? 'Create deal' : 'Save'}
        </button>
      </div>
    </form>
  );
}
