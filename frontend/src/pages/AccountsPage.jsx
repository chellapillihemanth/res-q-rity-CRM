import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Phone } from 'lucide-react';
import { api, errorMessage } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useFetch } from '../hooks/useFetch.js';
import Modal from '../components/Modal.jsx';
import OwnerSelect from '../components/OwnerSelect.jsx';
import CallButton from '../components/CallButton.jsx';
import CallDetail from '../components/CallDetail.jsx';
import { LifecycleBadge } from '../components/Badge.jsx';
import AccountForm from '../components/forms/AccountForm.jsx';
import { useCalls } from '../context/CallContext.jsx';
import { PROSPECT_TABS, formatDate, followUpState, outcomeInfo } from '../utils/format.js';

const TITLES = {
  prospect: { title: 'Prospects', add: 'Add prospect', sub: 'Companies to call. Every prospect is in exactly one tab — nothing is ever deleted.' },
  lead: { title: 'Leads', add: 'Add lead', sub: 'Companies that showed interest. Qualify them and open deals.' },
  customer: { title: 'Customers', add: null, sub: 'Companies that have bought from us.' },
};

const EMPTY = {
  new: 'No new prospects. Import from Apollo or add one.',
  trying: 'Nobody waiting for a call back.',
  not_now: 'No prospects in "spoke – not yet".',
  not_interested: 'Nobody has been marked not interested.',
  converted: 'No prospects have become leads yet.',
  lead: 'No leads yet. They appear when a prospect is interested.',
  customer: 'No customers yet. Accounts become customers when a deal is won.',
};

/** Prospects (with status tabs), Leads and Customers. */
export default function AccountsPage({ stage }) {
  const { user, isAdmin } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const copy = TITLES[stage];
  const isProspects = stage === 'prospect';
  const tab = isProspects ? params.get('tab') || 'new' : null;

  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [ownerId, setOwnerId] = useState('');
  const [page, setPage] = useState(1);
  const [showAdd, setShowAdd] = useState(false);
  const { startCall } = useCalls();
  const [openCallId, setOpenCallId] = useState(null);

  const q = new URLSearchParams({ page: String(page), limit: '50' });
  if (isProspects) q.set('view', tab);
  else q.set('stage', stage);
  if (query) q.set('search', query);
  if (ownerId) q.set('owner_id', ownerId);
  const { data, loading, error, reload } = useFetch(`/accounts?${q}`);
  const { data: counts, reload: reloadCounts } = useFetch(isProspects ? `/accounts/prospect-counts${ownerId ? `?owner_id=${ownerId}` : ''}` : null);

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;
  const canEdit = (a) => isAdmin || a.owner_id === user.id;
  const refresh = () => {
    reload();
    reloadCounts();
  };

  function switchTab(key) {
    setPage(1);
    setParams({ tab: key });
  }

  async function reopen(a) {
    if (!window.confirm(`Move ${a.name} back to prospects so it can be called again?`)) return;
    try {
      await api.patch(`/accounts/${a.id}/stage`, { stage: 'prospect' });
      refresh();
    } catch (err) {
      alert(errorMessage(err));
    }
  }

  async function createAccount(payload) {
    const res = await api.post('/accounts', payload);
    setShowAdd(false);
    navigate(`/accounts/${res.data.id}`);
  }

  // Everyone in this list who can be called, in order. After each result the CRM offers the next one.
  const callable = ['new', 'trying', 'not_now', 'lead'].includes(isProspects ? tab : stage)
    ? (data?.data || []).filter((a) => canEdit(a) && a.contact_phone && !a.contact_do_not_call)
    : [];
  const targetFor = (a) => ({
    accountId: a.id,
    contactId: a.contact_id,
    phone: a.contact_phone,
    contact: a.contact_name,
    company: a.name,
    onSaved: refresh,
  });
  const callTarget = (a) => ({ ...targetFor(a), queue: callable.slice(callable.indexOf(a) + 1).map(targetFor) });

  const view = isProspects ? tab : stage;
  const columns = COLUMNS[view];

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>{copy.title}</h1>
          <p className="muted">{copy.sub}</p>
        </div>
        <div className="filters">
          {copy.add && (
            <button className="btn" onClick={() => setShowAdd(true)}>
              {copy.add}
            </button>
          )}
          {callable.length > 0 && (
            <button className="btn btn-call" onClick={() => startCall(callTarget(callable[0]))} title="Calls the first person, then offers the next one after each result">
              <Phone size={16} strokeWidth={2} aria-hidden="true" />
              Start calling ({callable.length})
            </button>
          )}
        </div>
      </div>

      {isProspects && (
        <div className="status-tabs" role="tablist">
          {PROSPECT_TABS.map((t) => (
            <button key={t.key} role="tab" aria-selected={tab === t.key} className={`status-tab ${tab === t.key ? 'active' : ''} status-tab-${t.key}`} onClick={() => switchTab(t.key)}>
              <span className="status-tab-count">{counts ? counts[t.key] : '·'}</span>
              <span>{t.label}</span>
            </button>
          ))}
        </div>
      )}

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
              {columns.map((c) => (
                <th key={c.key} className={c.num ? 'num' : ''}>
                  {c.label}
                </th>
              ))}
              <th></th>
            </tr>
          </thead>
          <tbody>
            {loading && !data && (
              <tr>
                <td colSpan={columns.length + 1} className="muted">
                  Loading…
                </td>
              </tr>
            )}
            {data?.data.length === 0 && (
              <tr>
                <td colSpan={columns.length + 1} className="muted empty">
                  {query ? 'No matches.' : EMPTY[view]}
                </td>
              </tr>
            )}
            {data?.data.map((a) => (
              <tr key={a.id} onClick={() => navigate(`/accounts/${a.id}`)}>
                {columns.map((c) => (
                  <td key={c.key} className={typeof c.className === 'function' ? c.className(a) : c.className || (c.num ? 'num' : '')}>
                    {c.render(a)}
                  </td>
                ))}
                <td className="row-actions" onClick={(e) => e.stopPropagation()}>
                  {view === 'not_interested' ? (
                    <>
                      {a.last_call_id && (
                        <button className="btn btn-sm btn-ghost" onClick={() => setOpenCallId(a.last_call_id)}>
                          View call
                        </button>
                      )}
                      {canEdit(a) && (
                        <button className="btn btn-sm" onClick={() => reopen(a)}>
                          Reopen
                        </button>
                      )}
                    </>
                  ) : (
                    canEdit(a) &&
                    view !== 'converted' &&
                    view !== 'customer' &&
                    (a.contact_phone ? (
                      <CallButton target={callTarget(a)} doNotCall={Boolean(a.contact_do_not_call)} />
                    ) : (
                      <Link to={`/accounts/${a.id}`} className="btn btn-sm btn-ghost">
                        Add contact
                      </Link>
                    ))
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
      {openCallId && (
        <Modal title="Call" onClose={() => setOpenCallId(null)} wide>
          <CallDetail activityId={openCallId} />
        </Modal>
      )}
    </div>
  );
}

/* ---------- Column sets per tab ---------- */

const company = {
  key: 'company',
  label: 'Company',
  render: (a) => (
    <>
      <Link to={`/accounts/${a.id}`} onClick={(e) => e.stopPropagation()}>
        {a.name}
      </Link>
      <div className="muted small">{[a.industry, a.city].filter(Boolean).join(' · ') || a.domain || ''}</div>
    </>
  ),
};
const contact = {
  key: 'contact',
  label: 'Contact',
  render: (a) =>
    a.contact_name ? (
      <>
        {a.contact_name}
        <div className="muted small">{[a.contact_title, a.contact_phone].filter(Boolean).join(' · ')}</div>
      </>
    ) : (
      <span className="muted">No contact yet</span>
    ),
};
const owner = { key: 'owner', label: 'Owner', render: (a) => a.owner_name || '—' };
const added = { key: 'added', label: 'Added', render: (a) => formatDate(a.created_at) };
const attempts = { key: 'attempts', label: 'Calls', num: true, render: (a) => a.call_count };
const lastResult = {
  key: 'last',
  label: 'Last result',
  render: (a) => {
    if (!a.last_call_outcome) return <span className="muted">—</span>;
    const o = outcomeInfo(a.last_call_outcome);
    return (
      <>
        <span className={`badge badge-tone-${o.tone}`}>{o.label}</span>
        <div className="muted small">{formatDate(a.last_activity_at)}</div>
      </>
    );
  },
};
const nextDue = (label) => ({
  key: 'next',
  label,
  className: (a) => `followup-${followUpState(a.next_due_at)}`,
  render: (a) => (
    <>
      {formatDate(a.next_due_at)}
      {a.next_step && a.next_due_at && <div className="next-step">{a.next_step}</div>}
    </>
  ),
});
const lastContact = {
  key: 'lastContact',
  label: 'Last contact',
  className: (a) => (a.last_activity_at ? '' : 'muted'),
  render: (a) => (a.last_activity_at ? formatDate(a.last_activity_at) : 'Never'),
};
const qualScore = {
  key: 'qual',
  label: 'Qualified',
  render: (a) => (
    <span className={`qual-pill qual-${a.qual_score >= 5 ? 'high' : a.qual_score >= 3 ? 'mid' : 'low'}`} title="How many of the 6 qualification questions are answered">
      {a.qual_score}/6
    </span>
  ),
};

const COLUMNS = {
  new: [company, contact, owner, added],
  trying: [company, contact, attempts, lastResult, nextDue('Try again'), owner],
  not_now: [company, contact, lastResult, nextDue('Check back'), qualScore, owner],
  not_interested: [
    company,
    { key: 'reason', label: 'Reason', render: (a) => a.disqualified_reason || <span className="muted">Not given</span> },
    { key: 'by', label: 'Marked by', render: (a) => a.disqualified_by_name || '—' },
    { key: 'when', label: 'When', render: (a) => formatDate(a.disqualified_at) },
    attempts,
  ],
  converted: [
    company,
    { key: 'became', label: 'Became lead', render: (a) => formatDate(a.became_lead_at) },
    { key: 'stage', label: 'Now', render: (a) => <LifecycleBadge stage={a.lifecycle_stage} /> },
    qualScore,
    owner,
  ],
  lead: [company, contact, qualScore, { key: 'deals', label: 'Open deals', num: true, render: (a) => a.open_deal_count }, lastContact, nextDue('Next follow-up'), owner],
  customer: [company, contact, { key: 'deals', label: 'Open deals', num: true, render: (a) => a.open_deal_count }, lastContact, nextDue('Next follow-up'), owner],
};
