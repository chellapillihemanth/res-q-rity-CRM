import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useFetch } from '../hooks/useFetch.js';
import Modal from '../components/Modal.jsx';
import ActivityList from '../components/ActivityList.jsx';
import CallResultForm from '../components/forms/CallResultForm.jsx';
import CallButton from '../components/CallButton.jsx';
import { LifecycleBadge } from '../components/Badge.jsx';
import { formatDate, formatDateTime, formatDuration, formatINR, stageLabel } from '../utils/format.js';

/** The salesperson's to-do list for today. Admin can look at anyone's day. */
export default function MyDayPage() {
  const { isAdmin } = useAuth();
  const [owner, setOwner] = useState(''); // '' = me, 'all' = team, or a user id
  const { data: users } = useFetch(isAdmin ? '/users' : null);
  const { data, loading, error, reload } = useFetch(`/my-day${owner ? `?owner_id=${owner}` : ''}`);
  const [logFor, setLogFor] = useState(null); // { accountId, dealId }

  if (error) return <div className="page alert alert-error">{error}</div>;
  if (loading && !data) return <div className="page muted">Loading…</div>;
  if (!data) return null;

  const { stats } = data;
  const overdue = data.follow_ups.filter((f) => f.due_date < data.date);
  const dueToday = data.follow_ups.filter((f) => f.due_date === data.date);

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>My Day</h1>
          <p className="muted">{formatDate(data.date)} · follow-ups, untouched prospects and today's work</p>
        </div>
        {isAdmin && (
          <select value={owner} onChange={(e) => setOwner(e.target.value)}>
            <option value="">Me</option>
            <option value="all">Whole team</option>
            {(users || [])
              .filter((u) => u.is_active)
              .map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
          </select>
        )}
      </div>

      <div className="stats">
        <Stat label="Calls today" value={stats.calls} sub={`${stats.connected_calls} connected · talk ${formatDuration(stats.talk_seconds) || '0m'}`} />
        <Stat label="Activities today" value={stats.total} sub={`${stats.meetings} meetings`} tone={stats.total === 0 ? 'warn' : ''} />
        <Stat label="Overdue follow-ups" value={stats.overdue} tone={stats.overdue > 0 ? 'warn' : ''} />
        <Stat label="Due today" value={stats.due_today} />
        <Stat label="Never contacted" value={stats.never_contacted} sub="prospects & leads" />
      </div>

      <section className="card">
        <h2>Follow-ups due</h2>
        {data.follow_ups.length === 0 ? (
          <p className="muted">Nothing due. Work through the never-contacted list below.</p>
        ) : (
          <FollowUpTable rows={[...overdue, ...dueToday]} today={data.date} showOwner={owner === 'all'} onLog={setLogFor} />
        )}
      </section>

      <div className="grid-2">
        <section className="card">
          <h2>Never contacted ({stats.never_contacted})</h2>
          {data.never_contacted.length === 0 ? (
            <p className="muted">Every prospect has been contacted at least once.</p>
          ) : (
            <table className="table">
              <tbody>
                {data.never_contacted.map((a) => (
                  <tr key={a.id}>
                    <td>
                      <Link to={`/accounts/${a.id}`}>{a.name}</Link> <LifecycleBadge stage={a.lifecycle_stage} />
                      <div className="muted small">
                        {[a.contact_name, a.contact_phone].filter(Boolean).join(' · ') || 'No contact person yet'}
                      </div>
                    </td>
                    <td className="muted small">added {formatDate(a.created_at)}</td>
                    <td className="row-actions">
                      {a.contact_phone ? (
                        <CallButton phone={a.contact_phone} onCall={() => setLogFor({ accountId: a.id, contactId: a.contact_id, live: true })} />
                      ) : (
                        <button className="btn btn-sm" onClick={() => setLogFor({ accountId: a.id })}>
                          Log call
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="card">
          <h2>Renewals in the next 30 days</h2>
          {data.renewals.length === 0 ? (
            <p className="muted">None.</p>
          ) : (
            <table className="table">
              <tbody>
                {data.renewals.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <Link to={`/accounts/${r.account_id}`}>{r.account_name}</Link>
                      <div className="muted small">
                        {r.oem_name} {r.product_name}
                      </div>
                    </td>
                    <td className={r.days_to_renewal < 0 ? 'text-danger' : 'text-warn'}>
                      {formatDate(r.next_renewal_date)}
                      <div className="small">{r.days_to_renewal < 0 ? `${-r.days_to_renewal}d overdue` : `in ${r.days_to_renewal}d`}</div>
                    </td>
                    <td className="num">{formatINR(r.value_inr)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="card card-span-2">
          <h2>Logged today ({data.activities.length})</h2>
          <ActivityList activities={data.activities} showAccount emptyText="Nothing logged yet today." />
        </section>
      </div>

      {logFor && (
        <Modal title={logFor.live ? 'Call' : 'Call result'} onClose={() => setLogFor(null)} xl={logFor.live} wide={!logFor.live}>
          <CallResultForm
            accountId={logFor.accountId}
            dealId={logFor.dealId}
            contactId={logFor.contactId}
            live={logFor.live}
            onSaved={() => {
              setLogFor(null);
              reload();
            }}
            onCancel={() => setLogFor(null)}
          />
        </Modal>
      )}
    </div>
  );
}

function Stat({ label, value, sub, tone }) {
  return (
    <div className={`stat ${tone ? `stat-${tone}` : ''}`}>
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {sub && <div className="stat-sub">{sub}</div>}
    </div>
  );
}

function FollowUpTable({ rows, today, showOwner, onLog }) {
  return (
    <table className="table">
      <thead>
        <tr>
          <th>Due</th>
          <th>Company</th>
          <th>To do</th>
          <th>Deal</th>
          <th>Last contact</th>
          {showOwner && <th>Owner</th>}
          <th></th>
        </tr>
      </thead>
      <tbody>
        {rows.map((f) => (
          <tr key={`${f.kind}-${f.deal_id || f.account_id}`}>
            <td className={f.due_date < today ? 'followup-overdue' : 'followup-today'}>
              {f.due_date < today ? `${formatDate(f.due_date)} (overdue)` : 'Today'}
            </td>
            <td>
              <Link to={`/accounts/${f.account_id}`}>{f.account_name}</Link> <LifecycleBadge stage={f.lifecycle_stage} />
              {f.contact_name && <div className="muted small">{f.contact_name}</div>}
            </td>
            <td>{f.next_step || <span className="muted">Follow up</span>}</td>
            <td>
              {f.deal_title ? (
                <>
                  {f.deal_title}
                  <div className="muted small">{stageLabel(f.deal_stage)}</div>
                </>
              ) : (
                <span className="muted">—</span>
              )}
            </td>
            <td className="muted small">{f.last_activity_at ? formatDateTime(f.last_activity_at) : 'Never'}</td>
            {showOwner && <td>{f.owner_name}</td>}
            <td className="row-actions">
              {f.contact_phone && (
                <CallButton phone={f.contact_phone} onCall={() => onLog({ accountId: f.account_id, dealId: f.deal_id, contactId: f.contact_id, live: true })} />
              )}
              <button className="btn btn-sm" onClick={() => onLog({ accountId: f.account_id, dealId: f.deal_id, contactId: f.contact_id })}>
                Log result
              </button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
