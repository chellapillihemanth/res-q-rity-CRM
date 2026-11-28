import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, errorMessage } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useFetch } from '../hooks/useFetch.js';
import Modal from '../components/Modal.jsx';
import OwnerSelect from '../components/OwnerSelect.jsx';
import DealStageControl from '../components/DealStageControl.jsx';
import { LifecycleBadge } from '../components/Badge.jsx';
import AccountForm from '../components/forms/AccountForm.jsx';
import ContactForm from '../components/forms/ContactForm.jsx';
import DealForm from '../components/forms/DealForm.jsx';
import SubscriptionForm from '../components/forms/SubscriptionForm.jsx';
import ActivityForm from '../components/forms/ActivityForm.jsx';
import ActivityList from '../components/ActivityList.jsx';
import CallButton from '../components/CallButton.jsx';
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
} from '../utils/format.js';

export default function AccountDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, isAdmin } = useAuth();
  const { data, loading, error, reload } = useFetch(`/accounts/${id}`);
  const { data: audit, reload: reloadAudit } = useFetch(`/audit/account/${id}`);

  // Which modal is open: { type: 'edit' | 'contact' | 'deal' | 'subscription' | 'owner', record? }
  const [modal, setModal] = useState(null);
  const close = () => setModal(null);

  if (loading && !data) return <div className="page muted">Loading…</div>;
  if (error) return <div className="page alert alert-error">{error}</div>;
  if (!data) return null;

  const { account, contacts, deals, subscriptions, stageHistory, ownershipHistory, activities } = data;
  const canEdit = isAdmin || account.owner_id === user.id;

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

  async function saveAccount(payload) {
    await api.patch(`/accounts/${id}`, payload);
    close();
    refresh();
  }
  async function saveContact(payload) {
    if (modal.record) await api.patch(`/contacts/${modal.record.id}`, payload);
    else await api.post(`/accounts/${id}/contacts`, payload);
    close();
    refresh();
  }
  async function saveDeal(payload) {
    if (modal.record) await api.patch(`/deals/${modal.record.id}`, payload);
    else await api.post('/deals', { ...payload, account_id: id });
    close();
    refresh();
  }
  async function saveSubscription(payload) {
    if (modal.record) await api.patch(`/subscriptions/${modal.record.id}`, payload);
    else await api.post('/subscriptions', { ...payload, account_id: id, deal_id: modal.prefill?.deal_id });
    close();
    refresh();
  }

  function onDealStageChanged(updated) {
    refresh();
    if (updated.suggest_subscription && window.confirm('Deal won! Add the tool sold as a subscription now (for renewal tracking)?')) {
      setModal({
        type: 'subscription',
        prefill: {
          product_id: updated.product_id,
          value_inr: updated.final_value_inr,
          start_date: String(updated.won_at || '').slice(0, 10),
          deal_id: updated.id,
        },
      });
    }
  }

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <div className="breadcrumb">
            <Link to={`/${account.lifecycle_stage === 'customer' ? 'customers' : account.lifecycle_stage === 'lead' ? 'leads' : 'prospects'}`}>
              ← Back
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
          {canEdit && (
            <button className="btn btn-primary" onClick={() => setModal({ type: 'call' })}>
              Log call result
            </button>
          )}
          {canEdit && (
            <select
              value={account.lifecycle_stage}
              onChange={(e) => run(() => api.patch(`/accounts/${id}/stage`, { stage: e.target.value }))}
              title="Change lifecycle stage"
            >
              {LIFECYCLE_STAGES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          )}
          {canEdit && (
            <button className="btn" onClick={() => setModal({ type: 'edit' })}>
              Edit
            </button>
          )}
          {isAdmin && (
            <button className="btn" onClick={() => setModal({ type: 'owner' })}>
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

      <div className="grid-2">
        <section className="card">
          <h2>Details</h2>
          <dl className="details">
            <dt>Website</dt>
            <dd>{account.website ? <a href={/^https?:/.test(account.website) ? account.website : `https://${account.website}`} target="_blank" rel="noreferrer">{account.website}</a> : '—'}</dd>
            <dt>Industry</dt>
            <dd>{account.industry || '—'}</dd>
            <dt>Employees</dt>
            <dd>{account.employee_count ?? '—'}</dd>
            <dt>Source</dt>
            <dd>{account.source}</dd>
            <dt>LinkedIn</dt>
            <dd>{account.linkedin_url ? <a href={account.linkedin_url} target="_blank" rel="noreferrer">Open</a> : '—'}</dd>
            <dt>Added</dt>
            <dd>{formatDate(account.created_at)}</dd>
            <dt>Became lead</dt>
            <dd>{formatDate(account.became_lead_at)}</dd>
            <dt>First contacted</dt>
            <dd>{formatDate(account.first_contacted_at)}</dd>
            <dt>Last contact</dt>
            <dd>{account.last_activity_at ? formatDateTime(account.last_activity_at) : 'Never'}</dd>
            <dt>Next follow-up</dt>
            <dd className={`followup-${followUpState(account.next_follow_up_at)}`}>
              {formatDate(account.next_follow_up_at)}
              {account.next_step && account.next_follow_up_at && <div className="next-step">{account.next_step}</div>}
            </dd>
          </dl>
          {account.notes && <p className="notes">{account.notes}</p>}
        </section>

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
            <p className="muted">No contacts yet.</p>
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
                      <div className="small">{c.phone ? <a href={`tel:${c.phone}`}>{c.phone}</a> : ''}</div>
                    </td>
                    <td className="row-actions">
                      {canEdit && (
                        <>
                          <CallButton phone={c.phone} onCall={() => setModal({ type: 'call', contactId: c.id })} />
                          <button className="btn btn-sm btn-ghost" onClick={() => setModal({ type: 'contact', record: c })}>
                            Edit
                          </button>
                          <button
                            className="btn btn-sm btn-ghost"
                            onClick={() => window.confirm(`Remove ${c.name}?`) && run(() => api.delete(`/contacts/${c.id}`))}
                          >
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

        <section className="card card-span-2">
          <div className="card-header">
            <h2>Activity ({activities.length})</h2>
            {canEdit && (
              <div className="row-actions">
                <button className="btn btn-sm" onClick={() => setModal({ type: 'call' })}>
                  Log call result
                </button>
                <button className="btn btn-sm btn-ghost" onClick={() => setModal({ type: 'activity' })}>
                  Add meeting / email / note
                </button>
              </div>
            )}
          </div>
          <ActivityList activities={activities} emptyText="No calls or meetings logged yet." />
        </section>

        <section className="card card-span-2">
          <div className="card-header">
            <h2>Deals</h2>
            {canEdit && (
              <button className="btn btn-sm" onClick={() => setModal({ type: 'deal' })}>
                New deal
              </button>
            )}
          </div>
          {deals.length === 0 ? (
            <p className="muted">No deals yet.</p>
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

        <section className="card card-span-2">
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

        <section className="card card-span-2">
          <h2>History</h2>
          <HistoryList stageHistory={stageHistory} ownershipHistory={ownershipHistory} audit={audit || []} />
        </section>
      </div>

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
          <SubscriptionForm
            initial={modal.record}
            isNew={!modal.record}
            prefill={modal.prefill}
            contacts={contacts}
            onSubmit={saveSubscription}
            onCancel={close}
          />
        </Modal>
      )}
      {modal?.type === 'call' && (
        <Modal title="Call result" onClose={close} wide>
          <CallResultForm
            accountId={id}
            dealId={modal.dealId}
            contactId={modal.contactId}
            onSaved={() => {
              close();
              refresh();
            }}
            onCancel={close}
          />
        </Modal>
      )}
      {modal?.type === 'activity' && (
        <Modal title="Add meeting, email or note" onClose={close} wide>
          <ActivityForm
            accountId={id}
            onSaved={() => {
              close();
              refresh();
            }}
            onCancel={close}
          />
        </Modal>
      )}
      {modal?.type === 'owner' &&<ReassignModal account={account} onClose={close} onDone={() => { close(); refresh(); }} />}
    </div>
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
      .map((a) => ({
        at: a.created_at,
        who: a.actor_name,
        text: `Edited ${Object.keys(a.after_data || {}).join(', ')}`,
      })),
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
