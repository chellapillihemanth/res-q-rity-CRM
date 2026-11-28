import { Link } from 'react-router-dom';
import { activityTypeLabel, formatDate, formatDateTime, formatDuration, outcomeInfo } from '../utils/format.js';

/** Timeline of activities. showAccount = show which company (for My Day / team views). */
export default function ActivityList({ activities, showAccount = false, emptyText = 'No activity logged yet.' }) {
  if (!activities || activities.length === 0) return <p className="muted">{emptyText}</p>;

  return (
    <ul className="activity-list">
      {activities.map((a) => {
        const outcome = a.outcome ? outcomeInfo(a.outcome) : null;
        return (
          <li key={a.id} className="activity">
            <div className={`activity-type activity-type-${a.type}`}>{activityTypeLabel(a.type)}</div>
            <div className="activity-body">
              <div className="activity-head">
                {showAccount && (
                  <Link to={`/accounts/${a.account_id}`} className="activity-account">
                    {a.account_name}
                  </Link>
                )}
                {outcome && <span className={`badge badge-tone-${outcome.tone}`}>{outcome.label}</span>}
                {a.contact_name && <span className="muted small">with {a.contact_name}</span>}
                {a.deal_title && <span className="muted small">· {a.deal_title}</span>}
                {a.duration_seconds ? <span className="muted small">· {formatDuration(a.duration_seconds)}</span> : null}
                {a.direction === 'inbound' && <span className="muted small">· inbound</span>}
              </div>
              <div className="activity-notes">{a.notes}</div>
              <div className="muted small">
                {formatDateTime(a.occurred_at)} · {a.user_name}
                {a.next_follow_up_at && ` · next: ${a.next_step || 'follow up'} on ${formatDate(a.next_follow_up_at)}`}
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
