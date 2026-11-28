import { useState } from 'react';
import { errorMessage } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { SOURCES } from '../../utils/format.js';
import Field, { bind } from '../Field.jsx';
import OwnerSelect from '../OwnerSelect.jsx';

/**
 * Create or edit an account.
 * onSubmit(payload) must return a promise; errors are shown inside the form.
 */
export default function AccountForm({ initial = {}, isNew = false, defaultStage = 'prospect', onSubmit, onCancel }) {
  const { isAdmin } = useAuth();
  const [form, setForm] = useState({
    name: initial.name || '',
    website: initial.website || '',
    industry: initial.industry || '',
    employee_count: initial.employee_count ?? '',
    city: initial.city || '',
    linkedin_url: initial.linkedin_url || '',
    source: initial.source || 'manual',
    notes: initial.notes || '',
    lifecycle_stage: defaultStage,
    owner_id: '',
    // Main contact person (only on create)
    contact_name: '',
    contact_title: '',
    contact_email: '',
    contact_phone: '',
  });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const { contact_name, contact_title, contact_email, contact_phone, ...payload } = form;
      if (isNew) {
        payload.contact = { name: contact_name, title: contact_title, email: contact_email, phone: contact_phone };
      } else {
        delete payload.lifecycle_stage;
        delete payload.owner_id;
      }
      if (!payload.owner_id) delete payload.owner_id;
      await onSubmit(payload);
    } catch (err) {
      setError(errorMessage(err));
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="form-grid">
      <Field label="Company name" required full>
        <input {...bind(form, setForm, 'name')} required autoFocus />
      </Field>
      <Field label="Website">
        <input {...bind(form, setForm, 'website')} placeholder="acme.com" />
      </Field>
      <Field label="Industry">
        <input {...bind(form, setForm, 'industry')} />
      </Field>
      <Field label="Employees">
        <input type="number" min="0" {...bind(form, setForm, 'employee_count')} />
      </Field>
      <Field label="City">
        <input {...bind(form, setForm, 'city')} />
      </Field>
      <Field label="LinkedIn URL">
        <input {...bind(form, setForm, 'linkedin_url')} />
      </Field>
      <Field label="Source">
        <select {...bind(form, setForm, 'source')}>
          {SOURCES.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
      </Field>
      {isNew && (
        <Field label="Add as">
          <select {...bind(form, setForm, 'lifecycle_stage')}>
            <option value="prospect">Prospect</option>
            <option value="lead">Lead</option>
          </select>
        </Field>
      )}
      {isNew && isAdmin && (
        <Field label="Owner" hint="Defaults to you">
          <OwnerSelect value={form.owner_id} onChange={(v) => setForm({ ...form, owner_id: v })} allLabel="Me" />
        </Field>
      )}
      {isNew && (
        <>
          <div className="form-section field-full">Main contact person</div>
          <Field label="Name">
            <input {...bind(form, setForm, 'contact_name')} placeholder="e.g. Ravi Kumar" />
          </Field>
          <Field label="Title / role">
            <input {...bind(form, setForm, 'contact_title')} placeholder="e.g. Head of IT" />
          </Field>
          <Field label="Email">
            <input type="email" {...bind(form, setForm, 'contact_email')} />
          </Field>
          <Field label="Phone">
            <input {...bind(form, setForm, 'contact_phone')} placeholder="+91 …" />
          </Field>
        </>
      )}
      <Field label="Notes" full>
        <textarea rows={3} {...bind(form, setForm, 'notes')} />
      </Field>

      {error && <div className="alert alert-error field-full">{error}</div>}
      <div className="form-actions field-full">
        <button type="button" className="btn btn-ghost" onClick={onCancel}>
          Cancel
        </button>
        <button className="btn btn-primary" disabled={saving}>
          {saving ? 'Saving…' : isNew ? 'Create' : 'Save'}
        </button>
      </div>
    </form>
  );
}
