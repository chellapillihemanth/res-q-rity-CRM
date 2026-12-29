import { useCalls } from '../context/CallContext.jsx';
import { useFetch } from '../hooks/useFetch.js';
import { formatDateTime, formatDuration } from '../utils/format.js';

/** Reminder list: calls that were made but have no result yet. Hidden when there are none. */
export default function CallsWithoutResult({ onSaved }) {
  const { openResult, target } = useCalls();
  // The address changes when a call screen opens or closes, so the list is loaded again.
  const { data: calls, reload } = useFetch(`/calls/without-result?open=${target ? 1 : 0}`);
  if (!calls?.length) return null;

  return (
    <section className="card needs-result">
      <h2>
        {calls.length === 1 ? '1 call needs a result' : `${calls.length} calls need a result`}
      </h2>
      <ul>
        {calls.map((c) => (
          <li key={c.id}>
            <div>
              <strong>{c.contact_name || 'Contact'}</strong>, {c.account_name}
              <div className="muted small">
                {formatDateTime(c.created_at)} · {c.duration_seconds ? `talked ${formatDuration(c.duration_seconds)}` : c.status === 'busy' ? 'busy' : 'no answer'}
              </div>
            </div>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() =>
                openResult({
                  accountId: c.account_id,
                  contactId: c.contact_id,
                  dealId: c.deal_id,
                  callId: c.id,
                  company: c.account_name,
                  onSaved: () => {
                    reload();
                    onSaved?.();
                  },
                })
              }
            >
              Add result
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
