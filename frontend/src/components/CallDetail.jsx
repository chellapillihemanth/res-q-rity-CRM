import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, errorMessage } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useFetch } from '../hooks/useFetch.js';
import { REVIEW, formatDate, formatDateTime, formatDuration, outcomeInfo } from '../utils/format.js';

/**
 * Everything about one call: result, notes, recording, AI summary, transcript, admin review.
 * The recording fills in after a browser call. AI summaries come in Phase 3.
 */
export default function CallDetail({ activityId, onChanged }) {
  const { isAdmin } = useAuth();
  const { data: call, error, setData } = useFetch(`/activities/${activityId}`);
  const [comment, setComment] = useState(null);
  const [saving, setSaving] = useState(false);
  const [showTranscript, setShowTranscript] = useState(false);

  if (error) return <div className="alert alert-error">{error}</div>;
  if (!call) return <p className="muted">Loading…</p>;

  const outcome = outcomeInfo(call.outcome);
  const review = call.review_status ? REVIEW[call.review_status] : null;
  const recordingSrc = call.recording_url;
  const summary = call.ai_summary || null;
  const commentValue = comment ?? call.review_comment ?? '';

  async function saveReview(status) {
    setSaving(true);
    try {
      const res = await api.patch(`/activities/${call.id}/review`, { status, comment: commentValue });
      setData({ ...call, ...res.data });
      setComment(null);
      onChanged?.();
    } catch (err) {
      alert(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="call-detail">
      <div className="call-detail-head">
        <div>
          <Link to={`/accounts/${call.account_id}`} className="call-detail-company">
            {call.account_name}
          </Link>
          <div className="muted small">
            {call.contact_name ? `${call.contact_name}${call.contact_title ? ` · ${call.contact_title}` : ''} · ` : ''}
            {formatDateTime(call.occurred_at)} · by {call.user_name}
            {call.duration_seconds ? ` · ${formatDuration(call.duration_seconds)}` : ''}
            {call.direction === 'inbound' ? ' · inbound' : ''}
          </div>
        </div>
        {call.outcome && <span className={`badge badge-tone-${outcome.tone}`}>{outcome.label}</span>}
      </div>

      {call.deal_title && <div className="small">Deal: {call.deal_title}</div>}

      <section>
        <h4>What was said</h4>
        <p className="notes">{call.notes}</p>
        {call.next_follow_up_at && (
          <div className="small">
            Next: <strong>{call.next_step || 'Follow up'}</strong> on {formatDate(call.next_follow_up_at)}
          </div>
        )}
      </section>

      <section>
        <h4>Recording</h4>
        {recordingSrc ? (
          <audio controls preload="none" src={recordingSrc} className="audio" />
        ) : (
          <p className="muted small">{call.call_record_id && call.duration_seconds
              ? 'The recording appears here a minute or two after the call.'
              : 'No recording. Answered calls made from the browser are recorded here automatically.'}</p>
        )}
      </section>

      <section>
        <h4>AI summary</h4>
        {summary ? (
          <div className="ai-summary">
            {summary.summary && <p>{summary.summary}</p>}
            <dl className="details">
              {summary.intent && (
                <>
                  <dt>Intent</dt>
                  <dd>{summary.intent}</dd>
                </>
              )}
              {summary.objections?.length > 0 && (
                <>
                  <dt>Objections</dt>
                  <dd>{summary.objections.join(', ')}</dd>
                </>
              )}
              {summary.next_steps?.length > 0 && (
                <>
                  <dt>Next steps</dt>
                  <dd>{summary.next_steps.join('; ')}</dd>
                </>
              )}
            </dl>
          </div>
        ) : (
          <p className="muted small">
            {call.ai_status === 'pending' || call.ai_status === 'processing'
              ? 'Summary is being generated…'
              : 'Available for recorded calls once AI summaries are switched on.'}
          </p>
        )}
        {call.transcript && (
          <>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowTranscript(!showTranscript)}>
              {showTranscript ? 'Hide transcript' : 'Show transcript'}
            </button>
            {showTranscript && <pre className="transcript">{call.transcript}</pre>}
          </>
        )}
      </section>

      <section className="review-box">
        <h4>Admin review</h4>
        {review && (
          <p className="small">
            <span className={`badge badge-tone-${review.tone}`}>{review.label}</span> by {call.reviewer_name} · {formatDateTime(call.reviewed_at)}
          </p>
        )}
        {isAdmin ? (
          <>
            <textarea rows={2} value={commentValue} onChange={(e) => setComment(e.target.value)} placeholder="Feedback for the salesperson (they will see this)" />
            <div className="row-actions review-actions">
              {review && (
                <button type="button" className="btn btn-sm btn-ghost" disabled={saving} onClick={() => saveReview(null)}>
                  Clear review
                </button>
              )}
              <button type="button" className="btn btn-sm btn-review-bad" disabled={saving} onClick={() => saveReview('needs_coaching')}>
                Needs coaching
              </button>
              <button type="button" className="btn btn-sm btn-review-good" disabled={saving} onClick={() => saveReview('good')}>
                Good call
              </button>
            </div>
          </>
        ) : call.review_comment ? (
          <p className="notes">{call.review_comment}</p>
        ) : (
          !review && <p className="muted small">Not reviewed yet.</p>
        )}
      </section>
    </div>
  );
}
