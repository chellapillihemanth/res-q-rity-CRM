import { useFetch } from '../hooks/useFetch.js';

/** Dropdown of active users. `allLabel` adds an empty "all" option. */
export default function OwnerSelect({ value, onChange, allLabel, includeInactive = false, ...rest }) {
  const { data: users } = useFetch('/users');
  const list = (users || []).filter((u) => includeInactive || u.is_active);

  return (
    <select value={value ?? ''} onChange={(e) => onChange(e.target.value)} {...rest}>
      {allLabel !== undefined && <option value="">{allLabel}</option>}
      {list.map((u) => (
        <option key={u.id} value={u.id}>
          {u.name}
          {u.is_active ? '' : ' (inactive)'}
        </option>
      ))}
    </select>
  );
}
