import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client.js';
import { useFetch } from '../hooks/useFetch.js';
import Modal from '../components/Modal.jsx';
import OwnerSelect from '../components/OwnerSelect.jsx';
import DealStageControl from '../components/DealStageControl.jsx';
import DealForm from '../components/forms/DealForm.jsx';
import CallResultForm from '../components/forms/CallResultForm.jsx';
import { OPEN_STAGES, dealTypeLabel, formatDate, formatINR, formatRange, followUpState } from '../utils/format.js';

const midpoint = (d) => ((d.expected_min_inr ?? d.expected_max_inr ?? 0) + (d.expected_max_inr ?? d.expected_min_inr ?? 0)) / 2;

export default function PipelinePage() {
  const [view, setView] = useState('open'); // open | won | lost | due
  const [ownerId, setOwnerId] = useState('');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [logFor, setLogFor] = useState(null); // deal being logged against

  const params = new URLSearchParams();
  if (view === 'due') params.set('follow_up', 'due');
  else params.set('status', view);
  if (ownerId) params.set('owner_id', ownerId);
  if (query) params.set('search', query);
  const { data: deals, loading, error, reload } = useFetch(`/deals?${params}`);

  async function createDeal(payload) {
    await api.post('/deals', payload);
    setShowNew(false);
    reload();
  }

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Pipeline</h1>
          <p className="muted">Every open deal, by stage. Change the stage from the dropdown on each card.</p>
        </div>
        <button className="btn btn-primary" onClick={() => setShowNew(true)}>
          New deal
        </button>
      </div>

      <div className="filters">
        <div className="tabs">
          {[
            ['open', 'Open'],
            ['due', 'Follow-ups due'],
            ['won', 'Won'],
            ['lost', 'Lost'],
          ].map(([key, label]) => (
            <button key={key} className={`tab ${view === key ? 'active' : ''}`} onClick={() => setView(key)}>
              {label}
            </button>
          ))}
        </div>
        <form
          className="filters"
          onSubmit={(e) => {
            e.preventDefault();
            setQuery(search.trim());
          }}
        >
          <input placeholder="Search deal or company…" value={search} onChange={(e) => setSearch(e.target.value)} />
        </form>
        <OwnerSelect value={ownerId} onChange={setOwnerId} allLabel="All owners" includeInactive />
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {loading && !deals && <div className="muted">Loading…</div>}

      {deals && view === 'open' && <Board deals={deals} onChanged={reload} onLog={setLogFor} />}
      {deals && view !== 'open' && <DealTable deals={deals} view={view} onChanged={reload} />}

      {showNew && (
        <Modal title="New deal" onClose={() => setShowNew(false)} wide>
          <DealForm isNew onSubmit={createDeal} onCancel={() => setShowNew(false)} />
        </Modal>
      )}

      {logFor && (
        <Modal title={`Call result – ${logFor.title}`} onClose={() => setLogFor(null)} wide>
          <CallResultForm
            accountId={logFor.account_id}
            dealId={logFor.id}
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

function Board({ deals, onChanged, onLog }) {
  return (
    <div className="board">
      {OPEN_STAGES.map((stage) => {
        const items = deals.filter((d) => d.stage === stage.value);
        const total = items.reduce((s, d) => s + midpoint(d), 0);
        return (
          <div key={stage.value} className="board-col">
            <div className="board-col-header">
              <strong>{stage.label}</strong>
              <span className="muted small">
                {items.length} · {formatINR(total)}
              </span>
            </div>
            {items.length === 0 && <div className="muted small board-empty">No deals</div>}
            {items.map((d) => (
              <div key={d.id} className="deal-card">
                <div className="deal-card-title">{d.title}</div>
                <Link to={`/accounts/${d.account_id}`} className="small">
                  {d.account_name}
                </Link>
                <div className="deal-card-meta">
                  {d.expected_min_inr || d.expected_max_inr ? (
                    <span>{formatRange(d.expected_min_inr, d.expected_max_inr)}</span>
                  ) : (
                    <span className="muted small">Value not set</span>
                  )}
                  {d.deal_type !== 'new' && <span className="badge badge-lead">{dealTypeLabel(d.deal_type)}</span>}
                </div>
                <div className="deal-card-meta small">
                  <span className={`followup-${followUpState(d.next_follow_up_at)}`}>
                    {d.next_follow_up_at ? `${d.next_step || 'Follow-up'} · ${formatDate(d.next_follow_up_at)}` : 'No follow-up set'}
                  </span>
                  <span className="muted">{d.owner_name}</span>
                </div>
                <div className="deal-card-actions">
                  <DealStageControl deal={d} onChanged={onChanged} />
                  <button className="btn btn-sm" onClick={() => onLog(d)}>
                    Log call
                  </button>
                </div>
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}

function DealTable({ deals, view, onChanged }) {
  if (deals.length === 0) return <div className="card muted empty">Nothing here.</div>;
  return (
    <div className="card card-flush">
      <table className="table">
        <thead>
          <tr>
            <th>Deal</th>
            <th>Account</th>
            <th>Type</th>
            <th>Stage</th>
            <th className="num">Value</th>
            <th>{view === 'won' ? 'Won on' : view === 'lost' ? 'Lost on' : 'Follow-up'}</th>
            {view === 'lost' && <th>Reason</th>}
            <th>Owner</th>
          </tr>
        </thead>
        <tbody>
          {deals.map((d) => (
            <tr key={d.id}>
              <td>
                <strong>{d.title}</strong>
                <div className="muted small">{d.product_name ? `${d.oem_name} ${d.product_name}` : ''}</div>
              </td>
              <td>
                <Link to={`/accounts/${d.account_id}`}>{d.account_name}</Link>
              </td>
              <td>{dealTypeLabel(d.deal_type)}</td>
              <td>
                <DealStageControl deal={d} onChanged={onChanged} />
              </td>
              <td className="num">{d.stage === 'won' ? formatINR(d.final_value_inr) : formatRange(d.expected_min_inr, d.expected_max_inr)}</td>
              <td className={view === 'due' ? `followup-${followUpState(d.next_follow_up_at)}` : ''}>
                {formatDate(view === 'won' ? d.won_at : view === 'lost' ? d.lost_at : d.next_follow_up_at)}
              </td>
              {view === 'lost' && <td>{d.lost_reason}</td>}
              <td>{d.owner_name}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
