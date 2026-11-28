import { useState } from 'react';
import { api, errorMessage } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useFetch } from '../hooks/useFetch.js';
import Modal from '../components/Modal.jsx';
import Field, { bind } from '../components/Field.jsx';
import OwnerSelect from '../components/OwnerSelect.jsx';
import { formatDateTime } from '../utils/format.js';

export default function UsersPage() {
  const { user: me } = useAuth();
  const { data: users, reload } = useFetch('/users');
  const [showAdd, setShowAdd] = useState(false);
  const [resetFor, setResetFor] = useState(null);

  const run = async (fn) => {
    try {
      await fn();
      reload();
    } catch (err) {
      alert(errorMessage(err));
    }
  };

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Users</h1>
          <p className="muted">When a salesperson leaves: hand over their accounts below, then deactivate them. Their history is kept.</p>
        </div>
        <button className="btn btn-primary" onClick={() => setShowAdd(true)}>
          Add user
        </button>
      </div>

      <div className="card card-flush">
        <table className="table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Email</th>
              <th>Role</th>
              <th>Status</th>
              <th>Last login</th>
              <th className="num">Accounts</th>
              <th className="num">Open deals</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {(users || []).map((u) => (
              <tr key={u.id} className={u.is_active ? '' : 'row-muted'}>
                <td>{u.name}</td>
                <td>{u.email}</td>
                <td>{u.role === 'admin' ? 'Admin' : 'Sales'}</td>
                <td>{u.is_active ? 'Active' : 'Deactivated'}</td>
                <td>{formatDateTime(u.last_login_at)}</td>
                <td className="num">{u.account_count}</td>
                <td className="num">{u.open_deal_count}</td>
                <td className="row-actions">
                  <button className="btn btn-sm btn-ghost" onClick={() => setResetFor(u)}>
                    Reset password
                  </button>
                  {u.id !== me.id && (
                    <button
                      className="btn btn-sm btn-ghost"
                      onClick={() =>
                        window.confirm(`${u.is_active ? 'Deactivate' : 'Reactivate'} ${u.name}?`) &&
                        run(() => api.patch(`/users/${u.id}`, { is_active: !u.is_active }))
                      }
                    >
                      {u.is_active ? 'Deactivate' : 'Reactivate'}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <TransferCard onDone={reload} />

      {showAdd && (
        <AddUserModal
          onClose={() => setShowAdd(false)}
          onDone={() => {
            setShowAdd(false);
            reload();
          }}
        />
      )}
      {resetFor && <ResetPasswordModal user={resetFor} onClose={() => setResetFor(null)} />}
    </div>
  );
}

function AddUserModal({ onClose, onDone }) {
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'sales' });
  const [error, setError] = useState('');

  async function submit(e) {
    e.preventDefault();
    try {
      await api.post('/users', form);
      onDone();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <Modal title="Add user" onClose={onClose}>
      <form className="form-grid" onSubmit={submit}>
        <Field label="Name" required>
          <input {...bind(form, setForm, 'name')} required autoFocus />
        </Field>
        <Field label="Email" required>
          <input type="email" {...bind(form, setForm, 'email')} required />
        </Field>
        <Field label="Temporary password" required hint="At least 8 characters">
          <input type="text" {...bind(form, setForm, 'password')} required minLength={8} />
        </Field>
        <Field label="Role">
          <select {...bind(form, setForm, 'role')}>
            <option value="sales">Sales</option>
            <option value="admin">Admin</option>
          </select>
        </Field>
        {error && <div className="alert alert-error field-full">{error}</div>}
        <div className="form-actions field-full">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary">Create user</button>
        </div>
      </form>
    </Modal>
  );
}

function ResetPasswordModal({ user, onClose }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  async function submit(e) {
    e.preventDefault();
    try {
      await api.post(`/users/${user.id}/reset-password`, { password });
      alert(`Password reset. ${user.name} has been logged out everywhere.`);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <Modal title={`Reset password for ${user.name}`} onClose={onClose}>
      <form className="form-grid" onSubmit={submit}>
        <Field label="New password" required full hint="At least 8 characters">
          <input type="text" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} autoFocus />
        </Field>
        {error && <div className="alert alert-error field-full">{error}</div>}
        <div className="form-actions field-full">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary">Reset</button>
        </div>
      </form>
    </Modal>
  );
}

function TransferCard({ onDone }) {
  const [fromId, setFromId] = useState('');
  const [toId, setToId] = useState('');
  const [reason, setReason] = useState('');
  const [message, setMessage] = useState('');

  async function submit(e) {
    e.preventDefault();
    if (!window.confirm('Move all accounts and open deals between these users?')) return;
    try {
      const res = await api.post('/users/transfer', { from_user_id: fromId, to_user_id: toId, reason });
      setMessage(`Moved ${res.data.transferred.accounts} accounts and ${res.data.transferred.open_deals} open deals.`);
      onDone();
    } catch (err) {
      setMessage(errorMessage(err));
    }
  }

  return (
    <section className="card narrow">
      <h2>Hand over a salesperson's accounts</h2>
      <p className="muted small">Moves every account and open deal. Won and lost deals stay credited to whoever closed them.</p>
      <form className="form-grid" onSubmit={submit}>
        <Field label="From">
          <OwnerSelect value={fromId} onChange={setFromId} allLabel="Select…" includeInactive required />
        </Field>
        <Field label="To">
          <OwnerSelect value={toId} onChange={setToId} allLabel="Select…" required />
        </Field>
        <Field label="Reason" full>
          <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Salesperson left the company" />
        </Field>
        {message && <div className="alert alert-info field-full">{message}</div>}
        <div className="form-actions field-full">
          <button className="btn btn-primary" disabled={!fromId || !toId}>
            Transfer
          </button>
        </div>
      </form>
    </section>
  );
}
