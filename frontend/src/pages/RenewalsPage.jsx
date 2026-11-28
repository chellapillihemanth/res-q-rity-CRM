import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, errorMessage } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useFetch } from '../hooks/useFetch.js';
import OwnerSelect from '../components/OwnerSelect.jsx';
import { formatDate, formatINR } from '../utils/format.js';

export default function RenewalsPage() {
  const { isAdmin } = useAuth();
  const [dueWithin, setDueWithin] = useState('90');
  const [ownerId, setOwnerId] = useState('');
  const [jobResult, setJobResult] = useState(null);

  const params = new URLSearchParams({ status: 'active' });
  if (dueWithin) params.set('due_within', dueWithin);
  if (ownerId) params.set('owner_id', ownerId);
  const { data: subs, loading, error, reload } = useFetch(`/subscriptions?${params}`);

  const total = (subs || []).reduce((s, r) => s + (r.value_inr || 0), 0);

  async function runJob() {
    try {
      const res = await api.post('/jobs/renewals/run');
      setJobResult(res.data);
    } catch (err) {
      alert(errorMessage(err));
    }
  }

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Renewals</h1>
          <p className="muted">
            Reminder emails go out automatically 60, 30 and 7 days before renewal, and a renewal deal is added to the pipeline.
          </p>
        </div>
        {isAdmin && (
          <button className="btn" onClick={runJob}>
            Run renewal check now
          </button>
        )}
      </div>

      {jobResult && (
        <div className="alert alert-info">
          Checked {jobResult.checked} subscriptions · {jobResult.deals_created} renewal deals created · {jobResult.emails_sent} emails sent
          {jobResult.errors ? ` · ${jobResult.errors} errors (see server log)` : ''}
        </div>
      )}

      <div className="filters">
        <select value={dueWithin} onChange={(e) => setDueWithin(e.target.value)}>
          <option value="30">Next 30 days</option>
          <option value="60">Next 60 days</option>
          <option value="90">Next 90 days</option>
          <option value="180">Next 6 months</option>
          <option value="365">Next 12 months</option>
          <option value="">All active</option>
        </select>
        <OwnerSelect value={ownerId} onChange={setOwnerId} allLabel="All owners" includeInactive />
        <span className="muted">
          {(subs || []).length} subscriptions · {formatINR(total)} up for renewal
        </span>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      <div className="card card-flush">
        <table className="table">
          <thead>
            <tr>
              <th>Client</th>
              <th>Tool</th>
              <th>Renewal date</th>
              <th className="num">Value</th>
              <th>Client POC</th>
              <th>OEM POC</th>
              <th>Owner</th>
            </tr>
          </thead>
          <tbody>
            {loading && !subs && (
              <tr>
                <td colSpan={7} className="muted">
                  Loading…
                </td>
              </tr>
            )}
            {subs?.length === 0 && (
              <tr>
                <td colSpan={7} className="muted empty">
                  No renewals in this window.
                </td>
              </tr>
            )}
            {subs?.map((s) => (
              <tr key={s.id}>
                <td>
                  <Link to={`/accounts/${s.account_id}`}>{s.account_name}</Link>
                </td>
                <td>
                  <strong>{s.oem_name}</strong> {s.product_name}
                </td>
                <td className={s.days_to_renewal < 0 ? 'text-danger' : s.days_to_renewal <= 30 ? 'text-warn' : ''}>
                  {formatDate(s.next_renewal_date)}
                  <div className="small">{s.days_to_renewal < 0 ? `${-s.days_to_renewal} days overdue` : `in ${s.days_to_renewal} days`}</div>
                </td>
                <td className="num">{formatINR(s.value_inr)}</td>
                <td>
                  {s.client_contact_name || '—'}
                  <div className="muted small">{[s.client_contact_email, s.client_contact_phone].filter(Boolean).join(' · ')}</div>
                </td>
                <td>
                  {s.oem_contact_name || '—'}
                  <div className="muted small">{[s.oem_contact_email, s.oem_contact_phone].filter(Boolean).join(' · ')}</div>
                </td>
                <td>{s.owner_name || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button className="btn btn-ghost btn-sm" onClick={reload}>
        Refresh
      </button>
    </div>
  );
}
