import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useFetch } from '../hooks/useFetch.js';
import Modal from '../components/Modal.jsx';
import OwnerSelect from '../components/OwnerSelect.jsx';
import CallLogTable from '../components/CallLogTable.jsx';
import CallDetail from '../components/CallDetail.jsx';
import CallsWithoutResult from '../components/CallsWithoutResult.jsx';
import { OUTCOMES, addDaysString, todayString } from '../utils/format.js';

const RANGES = [
  { key: 'today', label: 'Today', from: () => todayString() },
  { key: 'yesterday', label: 'Yesterday', from: () => addDaysString(-1), to: () => addDaysString(-1) },
  { key: '7d', label: '7 days', from: () => addDaysString(-6) },
  { key: '30d', label: '30 days', from: () => addDaysString(-29) },
];

/** Every call in one place. Admin: whole team + review. Sales: their own calls + feedback. */
export default function CallsPage() {
  const { isAdmin } = useAuth();
  const [params, setParams] = useSearchParams();
  const [range, setRange] = useState(params.get('range') || '7d');
  const [userId, setUserId] = useState('');
  const [outcome, setOutcome] = useState(params.get('outcome') || '');
  const [review, setReview] = useState(params.get('review') || '');
  const [openId, setOpenId] = useState(null);

  const r = RANGES.find((x) => x.key === range) || RANGES[2];
  const q = new URLSearchParams({ type: 'call', from: r.from(), to: r.to ? r.to() : todayString(), limit: '300' });
  if (userId) q.set('user_id', userId);
  if (outcome) q.set('outcome', outcome);
  if (review) q.set('review', review);
  const { data: calls, loading, error, reload } = useFetch(`/activities?${q}`);

  const total = calls?.length || 0;
  const connected = (calls || []).filter((c) => ['interested', 'meeting_scheduled', 'callback', 'not_interested'].includes(c.outcome)).length;
  const positive = (calls || []).filter((c) => ['interested', 'meeting_scheduled'].includes(c.outcome)).length;

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Calls</h1>
          <p className="muted">
            {isAdmin
              ? 'Every call the team logged. Open a call to read the notes, listen to the recording and leave feedback.'
              : 'Your calls, with feedback from your manager.'}
          </p>
        </div>
      </div>

      <CallsWithoutResult onSaved={reload} />

      <div className="filters">
        <div className="tabs">
          {RANGES.map((x) => (
            <button key={x.key} className={`tab ${range === x.key ? 'active' : ''}`} onClick={() => setRange(x.key)}>
              {x.label}
            </button>
          ))}
        </div>
        {isAdmin && <OwnerSelect value={userId} onChange={setUserId} allLabel="Everyone" includeInactive />}
        <select value={outcome} onChange={(e) => setOutcome(e.target.value)}>
          <option value="">All results</option>
          {OUTCOMES.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <select
          value={review}
          onChange={(e) => {
            setReview(e.target.value);
            setParams({});
          }}
        >
          <option value="">Any review</option>
          <option value="unreviewed">Not reviewed</option>
          <option value="good">Good call</option>
          <option value="needs_coaching">Needs coaching</option>
        </select>
      </div>

      <div className="stats stats-compact">
        <div className="stat">
          <div className="stat-label">Calls</div>
          <div className="stat-value">{total}</div>
        </div>
        <div className="stat">
          <div className="stat-label">Spoke to someone</div>
          <div className="stat-value">{connected}</div>
          <div className="stat-sub">{total ? Math.round((connected / total) * 100) : 0}% of calls</div>
        </div>
        <div className="stat">
          <div className="stat-label">Interested / meeting</div>
          <div className="stat-value">{positive}</div>
          <div className="stat-sub">{connected ? Math.round((positive / connected) * 100) : 0}% of conversations</div>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      <div className="card card-flush">
        {loading && !calls ? (
          <p className="muted empty">Loading…</p>
        ) : (
          <CallLogTable calls={calls} onOpen={(c) => setOpenId(c.id)} showUser={isAdmin} emptyText="No calls in this period." />
        )}
      </div>

      {openId && (
        <Modal title="Call" onClose={() => setOpenId(null)} wide>
          <CallDetail activityId={openId} onChanged={reload} />
        </Modal>
      )}
    </div>
  );
}
