import { useState } from 'react';
import { useFetch } from '../hooks/useFetch.js';
import OwnerSelect from '../components/OwnerSelect.jsx';
import ActivityList from '../components/ActivityList.jsx';
import { addDaysString, formatDate, formatDateTime, formatDuration, minutesToHours, todayString } from '../utils/format.js';

const PRESETS = [
  { key: 'today', label: 'Today', from: () => todayString() },
  { key: 'yesterday', label: 'Yesterday', from: () => addDaysString(-1), to: () => addDaysString(-1) },
  { key: '7d', label: 'Last 7 days', from: () => addDaysString(-6) },
  { key: '30d', label: 'Last 30 days', from: () => addDaysString(-29) },
];

/** Admin: what each person did, when they were online, and every logged call. */
export default function TeamActivityPage() {
  const [preset, setPreset] = useState('today');
  const [from, setFrom] = useState(todayString());
  const [to, setTo] = useState(todayString());
  const [userId, setUserId] = useState('');

  function applyPreset(key) {
    const p = PRESETS.find((x) => x.key === key);
    setPreset(key);
    setFrom(p.from());
    setTo(p.to ? p.to() : todayString());
  }

  const q = `from=${from}&to=${to}${userId ? `&user_id=${userId}` : ''}`;
  const { data: people } = useFetch(`/reports/daily-activity?${q}`);
  const { data: activities } = useFetch(`/activities?${q}&limit=200`);
  const { data: sessions } = useFetch(`/reports/sessions?${q}`);
  const { data: feed } = useFetch(`/reports/activity${userId ? `?user_id=${userId}` : ''}`);

  const visiblePeople = (people || []).filter((p) => p.is_active || p.activities > 0);

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Team activity</h1>
          <p className="muted">What each person did, when they were on the CRM, and every call they logged.</p>
        </div>
      </div>

      <div className="filters">
        <div className="tabs">
          {PRESETS.map((p) => (
            <button key={p.key} className={`tab ${preset === p.key ? 'active' : ''}`} onClick={() => applyPreset(p.key)}>
              {p.label}
            </button>
          ))}
        </div>
        <input type="date" value={from} onChange={(e) => { setPreset(''); setFrom(e.target.value); }} />
        <span className="muted">to</span>
        <input type="date" value={to} onChange={(e) => { setPreset(''); setTo(e.target.value); }} />
        <OwnerSelect value={userId} onChange={setUserId} allLabel="Everyone" includeInactive />
      </div>

      <section className="card card-flush">
        <table className="table">
          <thead>
            <tr>
              <th>Person</th>
              <th className="num">Calls</th>
              <th className="num">Connected</th>
              <th className="num">Talk time</th>
              <th className="num">Meetings</th>
              <th className="num">All activities</th>
              <th className="num">New accounts</th>
              <th className="num">New leads</th>
              <th className="num">Deals created</th>
              <th className="num">Stage moves</th>
              <th className="num">Time on CRM</th>
            </tr>
          </thead>
          <tbody>
            {visiblePeople.map((p) => (
              <tr key={p.user_id}>
                <td>
                  {p.name}
                  {p.role === 'sales' && p.is_active && p.activities === 0 && <span className="badge badge-lost"> No updates</span>}
                  <div className="muted small">{p.role === 'admin' ? 'Admin' : 'Sales'}</div>
                </td>
                <td className="num">{p.calls}</td>
                <td className="num">{p.connected_calls}</td>
                <td className="num">{formatDuration(p.talk_seconds) || '—'}</td>
                <td className="num">{p.meetings}</td>
                <td className="num">{p.activities}</td>
                <td className="num">{p.accounts_added}</td>
                <td className="num">{p.leads_converted}</td>
                <td className="num">{p.deals_created}</td>
                <td className="num">{p.stage_moves}</td>
                <td className="num">{minutesToHours(p.minutes_online)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <div className="grid-2">
        <section className="card card-span-2">
          <h2>Logged calls & activities ({(activities || []).length})</h2>
          <ActivityList activities={activities} showAccount emptyText="Nothing logged in this period." />
        </section>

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
