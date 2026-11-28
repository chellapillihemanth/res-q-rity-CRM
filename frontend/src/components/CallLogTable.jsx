import { Link } from 'react-router-dom';
import { Play } from 'lucide-react';
import { REVIEW, formatDuration, outcomeInfo } from '../utils/format.js';

const when = (v) => {
  const d = new Date(String(v).replace(' ', 'T'));
  return d.toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
};

/** Table of calls. Click a row to open its detail (onOpen(activity)). */
export default function CallLogTable({ calls, onOpen, showAccount = true, showUser = true, emptyText = 'No calls yet.' }) {
  if (!calls || calls.length === 0) return <p className="muted empty">{emptyText}</p>;

  return (
    <table className="table table-hover">
      <thead>
        <tr>
          <th>When</th>
          {showUser && <th>Salesperson</th>}
          {showAccount && <th>Company</th>}
          <th>Spoke to</th>
          <th>Result</th>
          <th>What was said</th>
          <th className="num">Length</th>
          <th>Recording</th>
          <th>Review</th>
        </tr>
      </thead>
      <tbody>
        {calls.map((c) => {
          const outcome = outcomeInfo(c.outcome);
          const review = c.review_status ? REVIEW[c.review_status] : null;
          return (
            <tr key={c.id} onClick={() => onOpen(c)}>
              <td className="nowrap">{when(c.occurred_at)}</td>
              {showUser && <td>{c.user_name}</td>}
              {showAccount && (
                <td>
                  <Link to={`/accounts/${c.account_id}`} onClick={(e) => e.stopPropagation()}>
                    {c.account_name}
                  </Link>
                </td>
              )}
              <td>{c.contact_name || <span className="muted">—</span>}</td>
              <td>{c.outcome ? <span className={`badge badge-tone-${outcome.tone}`}>{outcome.label}</span> : '—'}</td>
              <td className="cell-clip">{c.notes}</td>
              <td className="num">{formatDuration(c.duration_seconds) || '—'}</td>
              <td>
                {c.recording_url || c.recording_path ? (
                  <span className="badge badge-tone-info recording-tag">
                    <Play size={12} strokeWidth={1.5} aria-hidden="true" /> Play
                  </span>
                ) : (
                  <span className="muted small">—</span>
                )}
              </td>
              <td>{review ? <span className={`badge badge-tone-${review.tone}`}>{review.label}</span> : <span className="muted small">Not reviewed</span>}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
