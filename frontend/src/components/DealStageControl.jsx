import { useState } from 'react';
import { api, errorMessage } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { DEAL_STAGES, lakhsToRupees, rupeesToLakhs } from '../utils/format.js';
import Modal from './Modal.jsx';
import Field from './Field.jsx';

/**
 * Stage dropdown for a deal. Won asks for the final value, Lost asks for a reason.
 * onChanged(updatedDeal) is called after a successful change.
 */
export default function DealStageControl({ deal, onChanged }) {
  const { user, isAdmin } = useAuth();
  const [pending, setPending] = useState(null); // 'won' | 'lost' while the modal is open
  const [finalLakhs, setFinalLakhs] = useState('');
  const [lostReason, setLostReason] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const isClosed = deal.stage === 'won' || deal.stage === 'lost';
  const canEdit = isAdmin || deal.owner_id === user.id;
  const disabled = !canEdit || (isClosed && !isAdmin);

  async function save(stage, extra = {}) {
    setSaving(true);
    setError('');
    try {
      const res = await api.patch(`/deals/${deal.id}/stage`, { stage, ...extra });
      setPending(null);
      onChanged?.(res.data);
    } catch (err) {
      setError(errorMessage(err));
      if (!pending) alert(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  function handleSelect(e) {
    const stage = e.target.value;
    if (stage === 'won') {
      setFinalLakhs(rupeesToLakhs(deal.expected_max_inr ?? deal.expected_min_inr));
      setError('');
      setPending('won');
    } else if (stage === 'lost') {
      setLostReason('');
      setError('');
      setPending('lost');
    } else {
      save(stage);
    }
  }

  return (
    <>
      <select
        className={`stage-select stage-select-${deal.stage}`}
        value={deal.stage}
        onChange={handleSelect}
        disabled={disabled || saving}
        onClick={(e) => e.stopPropagation()}
        title={disabled ? 'Only the owner or an admin can change this deal' : 'Change stage'}
      >
        {DEAL_STAGES.map((s) => (
          <option key={s.value} value={s.value}>
            {s.label}
          </option>
        ))}
      </select>

      {pending === 'won' && (
        <Modal title={`Mark "${deal.title}" as won`} onClose={() => setPending(null)}>
          <form
            className="form-grid"
            onSubmit={(e) => {
              e.preventDefault();
              save('won', { final_value_inr: lakhsToRupees(finalLakhs) });
            }}
          >
            <Field label="Final deal value (₹ lakhs)" required full>
              <input type="number" min="0" step="0.01" value={finalLakhs} onChange={(e) => setFinalLakhs(e.target.value)} required autoFocus />
            </Field>
            {error && <div className="alert alert-error field-full">{error}</div>}
            <div className="form-actions field-full">
              <button type="button" className="btn btn-ghost" onClick={() => setPending(null)}>
                Cancel
              </button>
              <button className="btn btn-primary" disabled={saving}>
                Mark as won
              </button>
            </div>
          </form>
        </Modal>
      )}

      {pending === 'lost' && (
        <Modal title={`Mark "${deal.title}" as lost`} onClose={() => setPending(null)}>
          <form
            className="form-grid"
            onSubmit={(e) => {
              e.preventDefault();
              save('lost', { lost_reason: lostReason });
            }}
          >
            <Field label="Why was it lost?" required full>
              <select value={lostReason} onChange={(e) => setLostReason(e.target.value)} required>
                <option value="">Select a reason…</option>
                <option>Price too high</option>
                <option>Chose a competitor</option>
                <option>No budget</option>
                <option>No decision / went silent</option>
                <option>Timing - not now</option>
                <option>Requirement mismatch</option>
                <option>Other</option>
              </select>
            </Field>
            {error && <div className="alert alert-error field-full">{error}</div>}
            <div className="form-actions field-full">
              <button type="button" className="btn btn-ghost" onClick={() => setPending(null)}>
                Cancel
              </button>
              <button className="btn btn-danger" disabled={saving}>
                Mark as lost
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
