import { useState } from 'react';
import { errorMessage } from '../../api/client.js';
import { useFetch } from '../../hooks/useFetch.js';
import { lakhsToRupees, rupeesToLakhs } from '../../utils/format.js';
import Field, { bind } from '../Field.jsx';

/**
 * A tool sold to a client. Renewal dates are calculated from start date + term
 * unless you type a first renewal date yourself.
 */
export default function SubscriptionForm({ initial = {}, isNew = false, contacts = [], prefill = {}, onSubmit, onCancel }) {
  const { data: products } = useFetch('/products');
  const [form, setForm] = useState({
    product_id: initial.product_id || prefill.product_id || '',
    start_date: initial.start_date || prefill.start_date || '',
    term_months: initial.term_months || 12,
    first_renewal_date: initial.first_renewal_date || '',
    next_renewal_date: initial.next_renewal_date || '',
    value_lakhs: rupeesToLakhs(initial.value_inr ?? prefill.value_inr),
    licenses: initial.licenses || '',
    client_contact_id: initial.client_contact_id || '',
    oem_contact_id: initial.oem_contact_id || '',
    status: initial.status || 'active',
    notes: initial.notes || '',
  });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const product = (products || []).find((p) => String(p.id) === String(form.product_id));
  const { data: oemContacts } = useFetch(product ? `/oem-contacts?oem_id=${product.oem_id}` : null);

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const payload = {
        product_id: form.product_id,
        start_date: form.start_date,
        term_months: form.term_months,
        value_inr: lakhsToRupees(form.value_lakhs),
        licenses: form.licenses || null,
        client_contact_id: form.client_contact_id || null,
        oem_contact_id: form.oem_contact_id || null,
        notes: form.notes,
      };
      if (form.first_renewal_date) payload.first_renewal_date = form.first_renewal_date;
      if (!isNew) {
        payload.status = form.status;
        if (form.next_renewal_date) payload.next_renewal_date = form.next_renewal_date;
      }
      await onSubmit(payload);
    } catch (err) {
      setError(errorMessage(err));
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="form-grid">
      <Field label="Product" required full>
        <select {...bind(form, setForm, 'product_id')} required>
          <option value="">Select product…</option>
          {(products || []).map((p) => (
            <option key={p.id} value={p.id}>
              {p.oem_name} — {p.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Start date" required>
        <input type="date" {...bind(form, setForm, 'start_date')} required />
      </Field>
      <Field label="Term (months)">
        <input type="number" min="1" max="120" {...bind(form, setForm, 'term_months')} />
      </Field>
      <Field label="First renewal date" hint="Leave empty = start date + term">
        <input type="date" {...bind(form, setForm, 'first_renewal_date')} />
      </Field>
      {!isNew && (
        <Field label="Next renewal date">
          <input type="date" {...bind(form, setForm, 'next_renewal_date')} />
        </Field>
      )}
      <Field label="Value (₹ lakhs)">
        <input type="number" min="0" step="0.01" {...bind(form, setForm, 'value_lakhs')} />
      </Field>
      <Field label="Licenses / seats">
        <input type="number" min="0" {...bind(form, setForm, 'licenses')} />
      </Field>
      <Field label="Client POC">
        <select {...bind(form, setForm, 'client_contact_id')}>
          <option value="">—</option>
          {contacts.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
              {c.title ? ` (${c.title})` : ''}
            </option>
          ))}
        </select>
      </Field>
      <Field label="OEM POC" hint={product ? `${product.oem_name} contacts` : 'Pick a product first'}>
        <select {...bind(form, setForm, 'oem_contact_id')} disabled={!product}>
          <option value="">—</option>
          {(oemContacts || []).map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
              {c.region ? ` (${c.region})` : ''}
            </option>
          ))}
        </select>
      </Field>
      {!isNew && (
        <Field label="Status">
          <select {...bind(form, setForm, 'status')}>
            <option value="active">Active</option>
            <option value="expired">Expired</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </Field>
      )}
      <Field label="Notes" full>
        <textarea rows={2} {...bind(form, setForm, 'notes')} />
      </Field>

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
