import { useState } from 'react';
import { useFetch } from '../hooks/useFetch.js';
import OwnerSelect from '../components/OwnerSelect.jsx';
import { formatDate, formatDateTime, minutesToHours, todayString } from '../utils/format.js';

/** Admin: clock-in / clock-out per day and a feed of recent changes. */
export default function TeamActivityPage() {
  const today = todayString();
  const weekAgo = new Date(Date.now() - 6 * 86400000);
  const [from, setFrom] = useState(`${weekAgo.getFullYear()}-${String(weekAgo.getMonth() + 1).padStart(2, '0')}-${String(weekAgo.getDate()).padStart(2, '0')}`);
  const [to, setTo] = useState(today);
  const [userId, setUserId] = useState('');

  const q = `from=${from}&to=${to}${userId ? `&user_id=${userId}` : ''}`;
  const { data: sessions } = useFetch(`/reports/sessions?${q}`);
  const { data: feed } = useFetch(`/reports/activity${userId ? `?user_id=${userId}` : ''}`);

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Team activity</h1>
          <p className="muted">Login and logout times, time on the CRM, and every change people made.</p>
        </div>
      </div>

      <div className="filters">
        <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        <span className="muted">to</span>
        <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        <OwnerSelect value={userId} onChange={setUserId} allLabel="Everyone" includeInactive />
      </div>

      <div className="grid-2">
        <section className="card">
          <h2>Clock-in / clock-out</h2>
          {sessions?.length === 0 ? (
            <p className="muted">No logins in this range.</p>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Day</th>
                  <th>Person</th>
                  <th>First login</th>
                  <th>Last activity</th>
                  <th className="num">Time</th>
                </tr>
              </thead>
              <tbody>
                {(sessions || []).map((s) => (
                  <tr key={`${s.user_id}-${s.day}`}>
                    <td>{formatDate(s.day)}</td>
                    <td>{s.name}</td>
                    <td>{String(s.first_login).slice(11, 16)}</td>
                    <td>{String(s.last_activity).slice(11, 16)}</td>
                    <td className="num">{minutesToHours(s.minutes)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="card">
          <h2>Recent changes</h2>
          <ul className="timeline">
            {(feed || []).map((f) => (
              <li key={f.id}>
                <span className="muted small">{formatDateTime(f.created_at)}</span> · <strong>{f.actor_name || 'System'}</strong> ·{' '}
                {f.action.replace(/_/g, ' ')} {f.entity} #{f.entity_id}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
