import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Check } from 'lucide-react';
import { api, errorMessage } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useFetch } from '../hooks/useFetch.js';
import Modal from '../components/Modal.jsx';
import OwnerSelect from '../components/OwnerSelect.jsx';
import DealStageControl from '../components/DealStageControl.jsx';
import CallButton from '../components/CallButton.jsx';
import CallLogTable from '../components/CallLogTable.jsx';
import CallDetail from '../components/CallDetail.jsx';
import ActivityList from '../components/ActivityList.jsx';
import QualificationFields, { qualificationFromAccount } from '../components/QualificationFields.jsx';
import { LifecycleBadge } from '../components/Badge.jsx';
import AccountForm from '../components/forms/AccountForm.jsx';
import ContactForm from '../components/forms/ContactForm.jsx';
import DealForm from '../components/forms/DealForm.jsx';
import SubscriptionForm from '../components/forms/SubscriptionForm.jsx';
import ActivityForm from '../components/forms/ActivityForm.jsx';
import CallResultForm from '../components/forms/CallResultForm.jsx';
import {
  LIFECYCLE_STAGES,
  dealTypeLabel,
  formatDate,
  formatDateTime,
  formatINR,
  formatRange,
  followUpState,
  lifecycleLabel,
  qualificationChecklist,
} from '../utils/format.js';

const TABS = [
  { key: 'overview', label: 'Overview' },
  { key: 'calls', label: 'Calls & activity' },
  { key: 'deals', label: 'Deals' },
  { key: 'renewals', label: 'Tools & renewals' },
  { key: 'history', label: 'History' },
];

export default function AccountDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'overview';
  const { user, isAdmin } = useAuth();
  const { data, loading, error, reload } = useFetch(`/accounts/${id}`);
  const { data: audit, reload: reloadAudit } = useFetch(`/audit/account/${id}`);

  // Which modal is open: { type, record?, dealId?, contactId?, live?, prefill? }
  const [modal, setModal] = useState(null);
  const close = () => setModal(null);

  if (loading && !data) return <div className="page muted">Loading…</div>;
  if (error) return <div className="page alert alert-error">{error}</div>;
  if (!data) return null;

  const { account, contacts, deals, subscriptions, stageHistory, ownershipHistory, activities } = data;
  const canEdit = isAdmin || account.owner_id === user.id;
  const calls = activities.filter((a) => a.type === 'call');
  const otherActivities = activities.filter((a) => a.type !== 'call');
  const openDeals = deals.filter((d) => d.stage !== 'won' && d.stage !== 'lost');
  const primary = contacts.find((c) => c.is_primary) || contacts[0];

  const refresh = () => {
    reload();
    reloadAudit();
  };
  const run = async (fn) => {
    try {
      await fn();
      refresh();
    } catch (err) {
      alert(errorMessage(err));
    }
  };
  const saved = () => {
    close();
    refresh();
  };

  async function saveAccount(payload) {
    await api.patch(`/accounts/${id}`, payload);
    saved();
  }
  async function saveContact(payload) {
    if (modal.record) await api.patch(`/contacts/${modal.record.id}`, payload);
    else await api.post(`/accounts/${id}/contacts`, payload);
    saved();
  }
  async function saveDeal(payload) {
    if (modal.record) await api.patch(`/deals/${modal.record.id}`, payload);
    else await api.post('/deals', { ...payload, account_id: id });
    saved();
  }
  async function saveSubscription(payload) {
    if (modal.record) await api.patch(`/subscriptions/${modal.record.id}`, payload);
    else await api.post('/subscriptions', { ...payload, account_id: id, deal_id: modal.prefill?.deal_id });
    saved();
  }

  function onDealStageChanged(updated) {
    refresh();
    if (updated.suggest_subscription && window.confirm('Deal won. Add the tool sold as a subscription now, so its renewal is tracked?')) {
      setModal({
        type: 'subscription',
        prefill: { product_id: updated.product_id, value_inr: updated.final_value_inr, start_date: String(updated.won_at || '').slice(0, 10), deal_id: updated.id },
      });
    }
  }

  const backTo = { customer: '/customers', lead: '/leads', disqualified: '/prospects?tab=not_interested' }[account.lifecycle_stage] || '/prospects';
  const nextDeal = openDeals.filter((d) => d.next_follow_up_at).sort((a, b) => (a.next_follow_up_at < b.next_follow_up_at ? -1 : 1))[0];
  const nextDate = [account.next_follow_up_at, nextDeal?.next_follow_up_at].filter(Boolean).sort()[0];
  const nextStep = nextDate === account.next_follow_up_at ? account.next_step : nextDeal?.next_step;
  const openValue = openDeals.reduce(
    (sum, d) => sum + ((d.expected_min_inr ?? d.expected_max_inr ?? 0) + (d.expected_max_inr ?? d.expected_min_inr ?? 0)) / 2,
    0
  );

  return (
    <div className="page">
      {/* ---------- Header ---------- */}
      <div className="page-header">
        <div>
          <div className="breadcrumb">
            <Link to={backTo} className="back-link">
              <ArrowLeft size={14} strokeWidth={1.5} aria-hidden="true" /> Back
            </Link>
          </div>
          <h1>
            {account.name} <LifecycleBadge stage={account.lifecycle_stage} />
          </h1>
          <p className="muted">
            Owner: <strong>{account.owner_name || 'Unassigned'}</strong>
            {account.domain && ` · ${account.domain}`}
            {account.city && ` · ${account.city}`}
          </p>
        </div>
        <div className="filters">
          {canEdit && primary?.phone && (
            <CallButton phone={primary.phone} className="btn btn-call" onCall={() => setModal({ type: 'call', contactId: primary.id, live: true })} />
          )}
          {canEdit && (
            <button className="btn" onClick={() => setModal({ type: 'call' })}>
              Log call result
            </button>
          )}
          {canEdit && (
            <select
              value={account.lifecycle_stage}
              onChange={(e) => {
                const stage = e.target.value;
                const reason = stage === 'disqualified' ? window.prompt('Why is this company not interested?') : null;
                if (stage === 'disqualified' && reason === null) return;
                run(() => api.patch(`/accounts/${id}/stage`, { stage, reason }));
              }}
              title="Change stage"
            >
              {LIFECYCLE_STAGES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.value === 'disqualified' ? 'Not interested' : s.label}
                </option>
              ))}
            </select>
          )}
          {canEdit && (
            <button className="btn btn-ghost" onClick={() => setModal({ type: 'edit' })}>
              Edit
            </button>
          )}
          {isAdmin && (
            <button className="btn btn-ghost" onClick={() => setModal({ type: 'owner' })}>
              Reassign
            </button>
          )}
          {isAdmin && (
            <button
              className="btn btn-danger-ghost"
              onClick={async () => {
                if (!window.confirm(`Delete ${account.name}? (It stays in the audit log.)`)) return;
                try {
                  await api.delete(`/accounts/${id}`);
                  navigate('/prospects');
                } catch (err) {
                  alert(errorMessage(err));
                }
              }}
            >
              Delete
            </button>
          )}
        </div>
      </div>

      {account.lifecycle_stage === 'disqualified' && (
        <div className="alert alert-warn banner">
          <div>
            <strong>Not interested</strong> — marked by {account.disqualified_by_name || 'someone'} on {formatDate(account.disqualified_at)}
            {account.disqualified_reason ? `: "${account.disqualified_reason}"` : ''}. Kept on record.
          </div>
          {canEdit && (
            <button className="btn btn-sm" onClick={() => run(() => api.patch(`/accounts/${id}/stage`, { stage: 'prospect' }))}>
              Reopen as prospect
            </button>
          )}
        </div>
      )}

      {/* ---------- Summary strip ---------- */}
      <div className="summary-strip">
        <div>
          <span className="label-sm">Last contact</span>
          {account.last_activity_at ? formatDateTime(account.last_activity_at) : 'Never'}
        </div>
        <div className={`followup-${followUpState(nextDate)}`}>
          <span className="label-sm">Next follow-up</span>
          {nextDate ? `${formatDate(nextDate)}${nextStep ? ` · ${nextStep}` : ''}` : '—'}
        </div>
        <div>
          <span className="label-sm">Qualified</span>
          <span className={`qual-pill qual-${account.qual_score >= 5 ? 'high' : account.qual_score >= 3 ? 'mid' : 'low'}`}>{account.qual_score}/6</span>
        </div>
        <div>
          <span className="label-sm">Calls</span>
          {calls.length}
        </div>
        <div>
          <span className="label-sm">Open deals</span>
          {openDeals.length}
          {openValue > 0 && ` · ${formatINR(openValue)}`}
        </div>
      </div>

      {/* ---------- Tabs ---------- */}
      <div className="page-tabs" role="tablist">
        {TABS.map((t) => {
          const count = { calls: activities.length, deals: deals.length, renewals: subscriptions.length }[t.key];
          return (
            <button key={t.key} role="tab" aria-selected={tab === t.key} className={`page-tab ${tab === t.key ? 'active' : ''}`} onClick={() => setParams({ tab: t.key })}>
              {t.label}
              {count ? <span className="page-tab-count">{count}</span> : null}
            </button>
          );
        })}
      </div>

      {tab === 'overview' && (
        <div className="grid-2">
          <section className="card">
            <div className="card-header">
              <h2>Contacts</h2>
              {canEdit && (
                <button className="btn btn-sm" onClick={() => setModal({ type: 'contact' })}>
                  Add contact
                </button>
              )}
            </div>
            {contacts.length === 0 ? (
              <p className="muted">No contacts yet. Add the person you will call.</p>
            ) : (
              <table className="table">
                <tbody>
                  {contacts.map((c) => (
                    <tr key={c.id}>
                      <td>
                        <strong>{c.name}</strong> {c.is_primary ? <span className="badge badge-lead">Primary</span> : null}
                        <div className="muted small">{c.title}</div>
                      </td>
                      <td>
                        {c.email ? <a href={`mailto:${c.email}`}>{c.email}</a> : '—'}
                        <div className="small">{c.phone || ''}</div>
                      </td>
                      <td className="row-actions">
                        {canEdit && (
                          <>
                            <CallButton phone={c.phone} onCall={() => setModal({ type: 'call', contactId: c.id, live: true })} />
                            <button className="btn btn-sm btn-ghost" onClick={() => setModal({ type: 'contact', record: c })}>
                              Edit
                            </button>
                            <button className="btn btn-sm btn-ghost" onClick={() => window.confirm(`Remove ${c.name}?`) && run(() => api.delete(`/contacts/${c.id}`))}>
                              Remove
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <section className="card">
            <div className="card-header">
              <h2>
                Qualification{' '}
                <span className={`qual-pill qual-${account.qual_score >= 5 ? 'high' : account.qual_score >= 3 ? 'mid' : 'low'}`}>{account.qual_score}/6</span>
              </h2>
              {canEdit && (
                <button className="btn btn-sm" onClick={() => setModal({ type: 'qualification' })}>
                  Edit
                </button>
              )}
            </div>
            <ul className="checklist">
              {qualificationChecklist(account).map((item) => (
                <li key={item.label} className={item.value ? 'done' : ''}>
                  <span className="check" aria-hidden="true">
                    <Check size={12} strokeWidth={2} />
                  </span>
                  <span className="checklist-label">{item.label}</span>
                  <span className={item.value ? '' : 'muted'}>{item.value || 'Unknown'}</span>
                </li>
              ))}
            </ul>
          </section>

          <section className="card card-span-2">
            <h2>Company details</h2>
            <dl className="details details-2col">
              <dt>Website</dt>
              <dd>
                {account.website ? (
                  <a href={/^https?:/.test(account.website) ? account.website : `https://${account.website}`} target="_blank" rel="noreferrer">
                    {account.website}
                  </a>
                ) : (
                  '—'
                )}
              </dd>
              <dt>Industry</dt>
              <dd>{account.industry || '—'}</dd>
              <dt>Employees</dt>
              <dd>{account.employee_count ?? '—'}</dd>
              <dt>Source</dt>
              <dd>{account.source}</dd>
              <dt>Added</dt>
              <dd>{formatDate(account.created_at)}</dd>
              <dt>First contacted</dt>
              <dd>{formatDate(account.first_contacted_at)}</dd>
              <dt>Became lead</dt>
              <dd>{formatDate(account.became_lead_at)}</dd>
              <dt>LinkedIn</dt>
              <dd>
                {account.linkedin_url ? (
                  <a href={account.linkedin_url} target="_blank" rel="noreferrer">
                    Open
                  </a>
                ) : (
                  '—'
                )}
              </dd>
            </dl>
            {account.notes && <p className="notes">{account.notes}</p>}
          </section>
        </div>
      )}

      {tab === 'calls' && (
        <>
          <section className="card card-flush">
            <div className="card-header card-header-pad">
              <h2>Calls ({calls.length})</h2>
              {canEdit && (
                <div className="row-actions">
                  <button className="btn btn-sm" onClick={() => setModal({ type: 'call' })}>
                    Log call result
                  </button>
                </div>
              )}
            </div>
            <CallLogTable calls={calls} onOpen={(c) => setModal({ type: 'callDetail', id: c.id })} showAccount={false} emptyText="No calls yet." />
          </section>
          <section className="card">
            <div className="card-header">
              <h2>Meetings, emails & notes ({otherActivities.length})</h2>
              {canEdit && (
                <button className="btn btn-sm" onClick={() => setModal({ type: 'activity' })}>
                  Add meeting / email / note
                </button>
              )}
            </div>
            <ActivityList activities={otherActivities} emptyText="Nothing yet." />
          </section>
        </>
      )}

      {tab === 'deals' && (
        <section className="card">
          <div className="card-header">
            <h2>Deals</h2>
            {canEdit && (
              <button className="btn btn-sm" onClick={() => setModal({ type: 'deal' })}>
                New deal
              </button>
            )}
          </div>
          {deals.length === 0 ? (
            <p className="muted">No deals yet. A deal is created automatically when a prospect is interested in a product.</p>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Deal</th>
                  <th>Type</th>
                  <th>Stage</th>
                  <th className="num">Value</th>
                  <th>Next follow-up</th>
                  <th>Owner</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {deals.map((d) => (
                  <tr key={d.id}>
                    <td>
                      <strong>{d.title}</strong>
                      <div className="muted small">{d.product_name ? `${d.oem_name} ${d.product_name}` : 'No product yet'}</div>
                      {d.stage === 'lost' && <div className="small text-danger">Lost: {d.lost_reason}</div>}
                    </td>
                    <td>{dealTypeLabel(d.deal_type)}</td>
                    <td>
                      <DealStageControl deal={d} onChanged={onDealStageChanged} />
                    </td>
                    <td className="num">{d.stage === 'won' ? formatINR(d.final_value_inr) : formatRange(d.expected_min_inr, d.expected_max_inr)}</td>
                    <td className={`followup-${followUpState(d.next_follow_up_at)}`}>
                      {formatDate(d.next_follow_up_at)}
                      {d.next_step && d.next_follow_up_at && <div className="next-step">{d.next_step}</div>}
                    </td>
                    <td>{d.owner_name || '—'}</td>
                    <td className="row-actions">
                      {canEdit && d.stage !== 'won' && d.stage !== 'lost' && (
                        <button className="btn btn-sm" onClick={() => setModal({ type: 'call', dealId: d.id })}>
                          Log call
                        </button>
                      )}
                      {(isAdmin || d.owner_id === user.id) && (
                        <button className="btn btn-sm btn-ghost" onClick={() => setModal({ type: 'deal', record: d })}>
                          Edit
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}

      {tab === 'renewals' && (
        <section className="card">
          <div className="card-header">
            <h2>Tools sold & renewals</h2>
            {canEdit && (
              <button className="btn btn-sm" onClick={() => setModal({ type: 'subscription' })}>
                Add subscription
              </button>
            )}
          </div>
          {subscriptions.length === 0 ? (
            <p className="muted">Nothing sold yet.</p>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Start</th>
                  <th>First renewal</th>
                  <th>Next renewal</th>
                  <th className="num">Value</th>
                  <th>Client POC</th>
                  <th>OEM POC</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {subscriptions.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <strong>{s.oem_name}</strong> {s.product_name}
                      <div className="muted small">
                        {s.status}
                        {s.licenses ? ` · ${s.licenses} seats` : ''}
                      </div>
                    </td>
                    <td>{formatDate(s.start_date)}</td>
                    <td>{formatDate(s.first_renewal_date)}</td>
                    <td className={s.days_to_renewal < 0 ? 'text-danger' : s.days_to_renewal <= 60 ? 'text-warn' : ''}>
                      {formatDate(s.next_renewal_date)}
                      <div className="small">{s.days_to_renewal < 0 ? `${-s.days_to_renewal}d overdue` : `in ${s.days_to_renewal}d`}</div>
                    </td>
                    <td className="num">{formatINR(s.value_inr)}</td>
                    <td>
                      {s.client_contact_name || '—'}
                      <div className="muted small">{[s.client_contact_email, s.client_contact_phone].filter(Boolean).join(' · ')}</div>
                    </td>
                    <td>
                      {s.oem_contact_name || '—'}
                      <div className="muted small">{[s.oem_contact_email, s.oem_contact_phone].filter(Boolean).join(' · ')}</div>
                    </td>
                    <td className="row-actions">
                      {canEdit && (
                        <button className="btn btn-sm btn-ghost" onClick={() => setModal({ type: 'subscription', record: s })}>
                          Edit
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}

      {tab === 'history' && (
        <section className="card">
          <h2>History</h2>
          <HistoryList stageHistory={stageHistory} ownershipHistory={ownershipHistory} audit={audit || []} />
        </section>
      )}

      {/* ---------- Modals ---------- */}
      {modal?.type === 'edit' && (
        <Modal title="Edit account" onClose={close} wide>
          <AccountForm initial={account} onSubmit={saveAccount} onCancel={close} />
        </Modal>
      )}
      {modal?.type === 'contact' && (
        <Modal title={modal.record ? 'Edit contact' : 'Add contact'} onClose={close}>
          <ContactForm initial={modal.record} onSubmit={saveContact} onCancel={close} />
        </Modal>
      )}
      {modal?.type === 'deal' && (
        <Modal title={modal.record ? 'Edit deal' : 'New deal'} onClose={close} wide>
          <DealForm initial={modal.record} isNew={!modal.record} accountId={id} onSubmit={saveDeal} onCancel={close} />
        </Modal>
      )}
      {modal?.type === 'subscription' && (
        <Modal title={modal.record ? 'Edit subscription' : 'Add subscription'} onClose={close} wide>
          <SubscriptionForm initial={modal.record} isNew={!modal.record} prefill={modal.prefill} contacts={contacts} onSubmit={saveSubscription} onCancel={close} />
        </Modal>
      )}
      {modal?.type === 'call' && (
        <Modal title={modal.live ? 'Call' : 'Call result'} onClose={close} xl={modal.live} wide={!modal.live}>
          <CallResultForm accountId={id} dealId={modal.dealId} contactId={modal.contactId} live={modal.live} onSaved={saved} onCancel={close} />
        </Modal>
      )}
      {modal?.type === 'callDetail' && (
        <Modal title="Call" onClose={close} wide>
          <CallDetail activityId={modal.id} onChanged={refresh} />
        </Modal>
      )}
      {modal?.type === 'activity' && (
        <Modal title="Add meeting, email or note" onClose={close} wide>
          <ActivityForm accountId={id} onSaved={saved} onCancel={close} />
        </Modal>
      )}
      {modal?.type === 'qualification' && <QualificationModal account={account} onClose={close} onSaved={saved} />}
      {modal?.type === 'owner' && <ReassignModal account={account} onClose={close} onDone={saved} />}
    </div>
  );
}

function QualificationModal({ account, onClose, onSaved }) {
  const { data: products } = useFetch('/products');
  const [value, setValue] = useState(qualificationFromAccount(account));
  const [error, setError] = useState('');

  async function submit(e) {
    e.preventDefault();
    try {
      await api.patch(`/accounts/${account.id}/qualification`, value);
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <Modal title={`Qualification – ${account.name}`} onClose={onClose} wide>
      <form onSubmit={submit} className="call-flow">
        <QualificationFields value={value} onChange={setValue} products={products || []} />
        {error && <div className="alert alert-error">{error}</div>}
        <div className="form-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary">Save</button>
        </div>
      </form>
    </Modal>
  );
}

function ReassignModal({ account, onClose, onDone }) {
  const [ownerId, setOwnerId] = useState(account.owner_id || '');
  const [includeDeals, setIncludeDeals] = useState(true);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');

  async function submit(e) {
    e.preventDefault();
    try {
      await api.patch(`/accounts/${account.id}/owner`, { owner_id: ownerId, include_open_deals: includeDeals, reason });
      onDone();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <Modal title={`Reassign ${account.name}`} onClose={onClose}>
      <form className="form-grid" onSubmit={submit}>
        <label className="field field-full">
          <span className="field-label">New owner</span>
          <OwnerSelect value={ownerId} onChange={setOwnerId} required />
        </label>
        <label className="field field-full">
          <span className="field-label">Reason</span>
          <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Salesperson changed" />
        </label>
        <label className="checkbox field-full">
          <input type="checkbox" checked={includeDeals} onChange={(e) => setIncludeDeals(e.target.checked)} />
          Also move open deals (won/lost deals keep their original owner)
        </label>
        {error && <div className="alert alert-error field-full">{error}</div>}
        <div className="form-actions field-full">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary">Reassign</button>
        </div>
      </form>
    </Modal>
  );
}

/** Merges stage changes, ownership changes and field edits into one timeline. */
function HistoryList({ stageHistory, ownershipHistory, audit }) {
  const items = [
    ...stageHistory.map((h) => ({
      at: h.changed_at,
      who: h.changed_by_name,
      text: h.from_stage ? `Stage: ${lifecycleLabel(h.from_stage)} → ${lifecycleLabel(h.to_stage)}` : `Created as ${lifecycleLabel(h.to_stage)}`,
    })),
    ...ownershipHistory.map((h) => ({
      at: h.changed_at,
      who: h.changed_by_name,
      text: `Owner: ${h.from_user_name || 'none'} → ${h.to_user_name}${h.reason ? ` (${h.reason})` : ''}`,
    })),
    ...audit
      .filter((a) => a.action === 'update')
      .map((a) => ({ at: a.created_at, who: a.actor_name, text: `Edited ${Object.keys(a.after_data || {}).join(', ')}` })),
  ].sort((x, y) => (x.at < y.at ? 1 : -1));

  if (items.length === 0) return <p className="muted">No history yet.</p>;
  return (
    <ul className="timeline">
      {items.map((item, i) => (
        <li key={i}>
          <span className="muted small">{formatDateTime(item.at)}</span> · <strong>{item.who || 'System'}</strong> · {item.text}
        </li>
      ))}
    </ul>
  );
}
