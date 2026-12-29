import { useState } from 'react';
import { errorMessage } from '../../api/client.js';
import Field, { bind } from '../Field.jsx';

/** Used for both client contacts and OEM contacts (showRegion for OEM). */
export default function ContactForm({ initial = {}, showRegion = false, showPrimary = true, onSubmit, onCancel }) {
  const [form, setForm] = useState({
    name: initial.name || '',
    title: initial.title || '',
    email: initial.email || '',
    phone: initial.phone || '',
    region: initial.region || '',
    is_primary: Boolean(initial.is_primary),
    do_not_call: Boolean(initial.do_not_call),
  });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const payload = { ...form };
      if (!showRegion) delete payload.region;
      if (!showPrimary) {
        delete payload.is_primary;
        delete payload.do_not_call;
      }
      await onSubmit(payload);
    } catch (err) {
      setError(errorMessage(err));
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="form-grid">
      <Field label="Name" required>
        <input {...bind(form, setForm, 'name')} required autoFocus />
      </Field>
      <Field label="Title / role">
        <input {...bind(form, setForm, 'title')} />
      </Field>
      <Field label="Email">
        <input type="email" {...bind(form, setForm, 'email')} />
      </Field>
      <Field label="Direct phone">
        <input {...bind(form, setForm, 'phone')} />
      </Field>
      {showRegion && (
        <Field label="Region">
          <input {...bind(form, setForm, 'region')} />
        </Field>
      )}
      {showPrimary && (
        <label className="checkbox field-full">
          <input type="checkbox" checked={form.is_primary} onChange={(e) => setForm({ ...form, is_primary: e.target.checked })} />
          Primary point of contact
        </label>
      )}
      {showPrimary && (
        <label className="checkbox field-full">
          <input type="checkbox" checked={form.do_not_call} onChange={(e) => setForm({ ...form, do_not_call: e.target.checked })} />
          Do not call this person
        </label>
      )}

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
