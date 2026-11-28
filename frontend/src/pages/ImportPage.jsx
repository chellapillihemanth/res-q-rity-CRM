import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, errorMessage } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import OwnerSelect from '../components/OwnerSelect.jsx';

/** Upload an Apollo.io CSV export. Preview first (nothing saved), then import. */
export default function ImportPage() {
  const { isAdmin } = useAuth();
  const [file, setFile] = useState(null);
  const [ownerId, setOwnerId] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function send(dryRun) {
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      const form = new FormData();
      form.append('file', file);
      form.append('dry_run', String(dryRun));
      if (ownerId) form.append('owner_id', ownerId);
      const res = await api.post('/import/apollo', form);
      setResult(res.data);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Import from Apollo</h1>
          <p className="muted">
            In Apollo, export your list as CSV and upload it here. Companies become <strong>prospects</strong>, people become their
            contacts. Duplicates (same Apollo ID, domain or name) are matched instead of created twice.
          </p>
        </div>
      </div>

      <section className="card narrow">
        <div className="form-grid">
          <label className="field field-full">
            <span className="field-label">CSV file</span>
            <input
              type="file"
              accept=".csv"
              onChange={(e) => {
                setFile(e.target.files[0] || null);
                setResult(null);
              }}
            />
          </label>
          {isAdmin && (
            <label className="field field-full">
              <span className="field-label">Assign new prospects to</span>
              <OwnerSelect value={ownerId} onChange={setOwnerId} allLabel="Me" />
            </label>
          )}
          {error && <div className="alert alert-error field-full">{error}</div>}
          <div className="form-actions field-full">
            <button className="btn" disabled={!file || busy} onClick={() => send(true)}>
              Preview
            </button>
            <button className="btn btn-primary" disabled={!file || busy || !result?.dry_run} onClick={() => send(false)} title="Preview first">
              {busy ? 'Working…' : 'Import'}
            </button>
          </div>
        </div>
      </section>

      {result && (
        <section className="card narrow">
          <h2>{result.dry_run ? 'Preview — nothing saved yet' : 'Import complete'}</h2>
          <table className="table">
            <tbody>
              <tr><td>Rows in file</td><td className="num">{result.rows}</td></tr>
              <tr><td>New prospects</td><td className="num">{result.accounts_created}</td></tr>
              <tr><td>Matched existing companies</td><td className="num">{result.accounts_matched}</td></tr>
              <tr><td>New contacts</td><td className="num">{result.contacts_created}</td></tr>
              <tr><td>Contacts already present</td><td className="num">{result.contacts_skipped}</td></tr>
              <tr><td>Rows skipped</td><td className="num">{result.rows_skipped}</td></tr>
            </tbody>
          </table>
          <details>
            <summary className="small">Column mapping detected</summary>
            <ul className="small">
              {Object.entries(result.columns_mapped).map(([field, column]) => (
                <li key={field}>
                  {field} ← "{column}"
                </li>
              ))}
            </ul>
          </details>
          {result.errors.length > 0 && (
            <>
              <h3>Problems</h3>
              <ul className="small">
                {result.errors.map((e, i) => (
                  <li key={i}>
                    Line {e.line}: {e.error}
                  </li>
                ))}
              </ul>
            </>
          )}
          {!result.dry_run && <Link to="/prospects">Go to prospects →</Link>}
        </section>
      )}
    </div>
  );
}
