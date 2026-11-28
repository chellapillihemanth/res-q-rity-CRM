import { useState } from 'react';
import { api, errorMessage } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useFetch } from '../hooks/useFetch.js';
import Modal from '../components/Modal.jsx';
import ContactForm from '../components/forms/ContactForm.jsx';

export default function OemsPage() {
  const { isAdmin } = useAuth();
  const { data: oems, reload: reloadOems } = useFetch('/oems');
  const [selectedId, setSelectedId] = useState(null);
  const activeId = selectedId || oems?.[0]?.id || null;
  const { data: oem, reload: reloadOem } = useFetch(activeId ? `/oems/${activeId}` : null);

  const [newOem, setNewOem] = useState('');
  const [newProduct, setNewProduct] = useState('');
  const [contactModal, setContactModal] = useState(null); // { record? }

  const refresh = () => {
    reloadOems();
    reloadOem();
  };
  const run = async (fn) => {
    try {
      await fn();
      refresh();
    } catch (err) {
      alert(errorMessage(err));
    }
  };

  async function saveContact(payload) {
    if (contactModal.record) await api.patch(`/oem-contacts/${contactModal.record.id}`, payload);
    else await api.post(`/oems/${activeId}/contacts`, payload);
    setContactModal(null);
    refresh();
  }

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>OEMs & Products</h1>
          <p className="muted">The vendors we resell, the tools they make, and our contacts at each OEM.</p>
        </div>
      </div>

      <div className="split">
        <section className="card">
          <h2>OEMs</h2>
          <ul className="list-select">
            {(oems || []).map((o) => (
              <li key={o.id}>
                <button className={o.id === activeId ? 'active' : ''} onClick={() => setSelectedId(o.id)}>
                  <span>{o.name}</span>
                  <span className="muted small">
                    {o.product_count} products · {o.contact_count} contacts
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <form
            className="inline-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (!newOem.trim()) return;
              run(async () => {
                const res = await api.post('/oems', { name: newOem.trim() });
                setNewOem('');
                setSelectedId(res.data.id);
              });
            }}
          >
            <input placeholder="New OEM name" value={newOem} onChange={(e) => setNewOem(e.target.value)} />
            <button className="btn btn-sm">Add</button>
          </form>
        </section>

        {oem && (
          <div className="stack">
            <section className="card">
              <div className="card-header">
                <h2>{oem.name} products</h2>
                {isAdmin && (
                  <button
                    className="btn btn-sm btn-danger-ghost"
                    onClick={() =>
                      window.confirm(`Delete OEM ${oem.name}?`) &&
                      run(async () => {
                        await api.delete(`/oems/${oem.id}`);
                        setSelectedId(null);
                      })
                    }
                  >
                    Delete OEM
                  </button>
                )}
              </div>
              <table className="table">
                <tbody>
                  {oem.products.map((p) => (
                    <tr key={p.id}>
                      <td>{p.name}</td>
                      <td className="row-actions">
                        {isAdmin && (
                          <button className="btn btn-sm btn-ghost" onClick={() => window.confirm(`Delete ${p.name}?`) && run(() => api.delete(`/products/${p.id}`))}>
                            Delete
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {oem.products.length === 0 && (
                    <tr>
                      <td className="muted">No products yet.</td>
                    </tr>
                  )}
                </tbody>
              </table>
              <form
                className="inline-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!newProduct.trim()) return;
                  run(async () => {
                    await api.post('/products', { oem_id: oem.id, name: newProduct.trim() });
                    setNewProduct('');
                  });
                }}
              >
                <input placeholder="New product, e.g. Falcon EDR" value={newProduct} onChange={(e) => setNewProduct(e.target.value)} />
                <button className="btn btn-sm">Add</button>
              </form>
            </section>

            <section className="card">
              <div className="card-header">
                <h2>{oem.name} contacts</h2>
                <button className="btn btn-sm" onClick={() => setContactModal({})}>
                  Add contact
                </button>
              </div>
              {oem.contacts.length === 0 ? (
                <p className="muted">No OEM contacts yet.</p>
              ) : (
                <table className="table">
                  <tbody>
                    {oem.contacts.map((c) => (
                      <tr key={c.id}>
                        <td>
                          <strong>{c.name}</strong>
                          <div className="muted small">{[c.title, c.region].filter(Boolean).join(' · ')}</div>
                        </td>
                        <td>
                          {c.email ? <a href={`mailto:${c.email}`}>{c.email}</a> : '—'}
                          <div className="small">{c.phone}</div>
                        </td>
                        <td className="row-actions">
                          <button className="btn btn-sm btn-ghost" onClick={() => setContactModal({ record: c })}>
                            Edit
                          </button>
                          {isAdmin && (
                            <button className="btn btn-sm btn-ghost" onClick={() => window.confirm(`Remove ${c.name}?`) && run(() => api.delete(`/oem-contacts/${c.id}`))}>
                              Remove
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          </div>
        )}
      </div>

      {contactModal && (
        <Modal title={contactModal.record ? 'Edit OEM contact' : `Add ${oem?.name} contact`} onClose={() => setContactModal(null)}>
          <ContactForm initial={contactModal.record} showRegion showPrimary={false} onSubmit={saveContact} onCancel={() => setContactModal(null)} />
        </Modal>
      )}
    </div>
  );
}
