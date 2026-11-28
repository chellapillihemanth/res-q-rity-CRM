/** Label + input wrapper used by every form. */
export default function Field({ label, required, hint, children, full = false }) {
  return (
    <label className={`field ${full ? 'field-full' : ''}`}>
      <span className="field-label">
        {label}
        {required && <span className="required"> *</span>}
      </span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

/** Builds an onChange handler for a key: onChange={bind(form, setForm, 'name')} */
export function bind(form, setForm, key) {
  return {
    value: form[key] ?? '',
    onChange: (e) => {
      const value = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
      setForm({ ...form, [key]: value });
    },
  };
}
