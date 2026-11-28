import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, errorMessage } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useFetch } from '../hooks/useFetch.js';
import Modal from '../components/Modal.jsx';
import OwnerSelect from '../components/OwnerSelect.jsx';
import AccountForm from '../components/forms/AccountForm.jsx';
import { formatDate, followUpState } from '../utils/format.js';

const TITLES = {
  prospect: { title: 'Prospects', add: 'Add prospect', empty: 'No prospects yet. Add one or import from Apollo.' },
  lead: { title: 'Leads', add: 'Add lead', empty: 'No leads yet. Promote a prospect once they engage.' },
  customer: { title: 'Customers', add: null, empty: 'No customers yet. Accounts become customers when a deal is won.' },
};

/** One page for prospects, leads and customers - `stage` decides which. */
export default function AccountsPage({ stage }) {
  const { user, isAdmin } = useAuth();
  const navigate = useNavigate();
  const copy = TITLES[stage];

  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [ownerId, setOwnerId] = useState('');
  const [page, setPage] = useState(1);
  const [showAdd, setShowAdd] = useState(false);

  const params = new URLSearchParams({ stage, page: String(page), limit: '50' });
  if (query) params.set('search', query);
  if (ownerId) params.set('owner_id', ownerId);
  const { data, loading, error, reload } = useFetch(`/accounts?${params}`);
  const { data: counts, reload: reloadCounts } = useFetch('/accounts/stage-counts');

  const countFor = (s) => counts?.find((c) => c.stage === s)?.count || 0;
  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;

  async function changeStage(account, toStage) {
    try {
      await api.patch(`/accounts/${account.id}/stage`, { stage: toStage });
      reload();
      reloadCounts();
    } catch (err) {
      alert(errorMessage(err));
    }
  }

  async function createAccount(payload) {
    const res = await api.post('/accounts', payload);
    setShowAdd(false);
    navigate(`/accounts/${res.data.id}`);
  }

  const canEdit = (a) => isAdmin || a.owner_id === user.id;

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>{copy.title}</h1>
          <p className="muted">
            {countFor('prospect')} prospects · {countFor('lead')} leads · {countFor('customer')} customers
          </p>
        </div>
        {copy.add && (
          <button className="btn btn-primary" onClick={() => setShowAdd(true)}>
            {copy.add}
          </button>
        )}
      </div>

      <form
        className="filters"
        onSubmit={(e) => {
          e.preventDefault();
          setPage(1);
          setQuery(search.trim());
        }}
      >
        <input placeholder="Search name, domain, city, industry…" value={search} onChange={(e) => setSearch(e.target.value)} />
        <button className="btn">Search</button>
        <OwnerSelect
          value={ownerId}
          onChange={(v) => {
            setPage(1);
            setOwnerId(v);
          }}
          allLabel="All owners"
          includeInactive
        />
      </form>

      {error && <div className="alert alert-error">{error}</div>}

      <div className="card card-flush">
        <table className="table table-hover">
          <thead>
            <tr>
              <th>Company</th>
              <th>Industry</th>
              <th>City</th>
              <th>Owner</th>
              <th className="num">Open deals</th>
              <th>Last contact</th>
              <th>Next follow-up</th>
              <th>Added</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {loading && !data && (
              <tr>
                <td colSpan={9} className="muted">
                  Loading…
                </td>
              </tr>
            )}
            {data?.data.length === 0 && (
              <tr>
                <td colSpan={9} className="muted empty">
                  {query ? 'No matches.' : copy.empty}
                </td>
              </tr>
            )}
            {data?.data.map((a) => (
              <tr key={a.id} onClick={() => navigate(`/accounts/${a.id}`)}>
                <td>
                  <Link to={`/accounts/${a.id}`} onClick={(e) => e.stopPropagation()}>
                    {a.name}
                  </Link>
                  {a.domain && <div className="muted small">{a.domain}</div>}
                </td>
                <td>{a.industry || '—'}</td>
                <td>{a.city || '—'}</td>
                <td>{a.owner_name || '—'}</td>
                <td className="num">{a.open_deal_count}</td>
                <td className={a.last_activity_at ? '' : 'muted'}>{a.last_activity_at ? formatDate(a.last_activity_at) : 'Never'}</td>
                <td className={`followup-${followUpState(a.next_due_at)}`}>{formatDate(a.next_due_at)}</td>
                <td>{formatDate(a.created_at)}</td>
                <td className="row-actions" onClick={(e) => e.stopPropagation()}>
                  {canEdit(a) && stage === 'prospect' && (
                    <>
                      <button className="btn btn-sm" onClick={() => changeStage(a, 'lead')}>
                        Make lead
                      </button>
                      <button className="btn btn-sm btn-ghost" onClick={() => changeStage(a, 'disqualified')}>
                        Disqualify
                      </button>
                    </>
                  )}
                  {canEdit(a) && stage === 'lead' && (
                    <button className="btn btn-sm btn-ghost" onClick={() => changeStage(a, 'disqualified')}>
                      Disqualify
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {data && data.total > data.limit && (
        <div className="pagination">
          <button className="btn btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            ← Prev
          </button>
          <span className="muted">
            Page {page} of {totalPages} · {data.total} total
          </span>
          <button className="btn btn-sm" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>
            Next →
          </button>
        </div>
      )}

      {showAdd && (
        <Modal title={copy.add} onClose={() => setShowAdd(false)} wide>
          <AccountForm isNew defaultStage={stage === 'lead' ? 'lead' : 'prospect'} onSubmit={createAccount} onCancel={() => setShowAdd(false)} />
        </Modal>
      )}
    </div>
  );
}
