import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useFetch } from '../hooks/useFetch.js';
import OwnerSelect from '../components/OwnerSelect.jsx';
import RevenueChart from '../components/RevenueChart.jsx';
import { formatDate, formatINR, lifecycleLabel, stageLabel } from '../utils/format.js';

const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Date presets based on the Indian financial year (April–March). */
function presetRange(preset) {
  const now = new Date();
  const fyStartYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  switch (preset) {
    case 'last_fy':
      return { from: `${fyStartYear - 1}-04-01`, to: `${fyStartYear}-03-31` };
    case 'quarter': {
      const qStartMonth = Math.floor(((now.getMonth() + 9) % 12) / 3) * 3; // months since April
      const start = new Date(fyStartYear, 3 + qStartMonth, 1);
      const end = new Date(start.getFullYear(), start.getMonth() + 3, 0);
      return { from: ymd(start), to: ymd(end) };
    }
    case 'month': {
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
      return { from: ymd(start), to: ymd(end) };
    }
    default:
      return { from: `${fyStartYear}-04-01`, to: `${fyStartYear + 1}-03-31` };
  }
}

function Stat({ label, value, sub, tone }) {
  return (
    <div className={`stat ${tone ? `stat-${tone}` : ''}`}>
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {sub && <div className="stat-sub">{sub}</div>}
    </div>
  );
}

export default function DashboardPage() {
  const { isAdmin } = useAuth();
  const [preset, setPreset] = useState('fy');
  const [ownerId, setOwnerId] = useState('');
  const range = useMemo(() => presetRange(preset), [preset]);

  const url = `/reports/dashboard?from=${range.from}&to=${range.to}${ownerId ? `&owner_id=${ownerId}` : ''}`;
  const { data, loading, error } = useFetch(url);

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Dashboard</h1>
          <p className="muted">
            {formatDate(range.from)} – {formatDate(range.to)}
            {!isAdmin && ' · your numbers'}
          </p>
        </div>
        <div className="filters">
          <select value={preset} onChange={(e) => setPreset(e.target.value)}>
            <option value="fy">This financial year</option>
            <option value="quarter">This quarter</option>
            <option value="month">This month</option>
            <option value="last_fy">Last financial year</option>
          </select>
          {isAdmin && <OwnerSelect value={ownerId} onChange={setOwnerId} allLabel="Whole team" includeInactive />}
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {loading && !data && <div className="muted">Loading…</div>}

      {data && (
        <>
          {data.review && (data.review.not_interested > 0 || data.review.unreviewed_calls > 0) && (
            <div className="review-strip">
              <strong>To review (last {data.review.days} days):</strong>
              {data.review.not_interested > 0 && (
                <Link to="/prospects?tab=not_interested">
                  {data.review.not_interested} prospect{data.review.not_interested === 1 ? '' : 's'} marked not interested →
                </Link>
              )}
              {data.review.unreviewed_calls > 0 && (
                <Link to="/calls?review=unreviewed">
                  {data.review.unreviewed_calls} call{data.review.unreviewed_calls === 1 ? '' : 's'} not reviewed →
                </Link>
              )}
            </div>
          )}
          <div className="stats">
            <Stat
              label="Revenue booked"
              value={formatINR(data.revenue.total)}
              sub={`New ${formatINR(data.revenue.new)} · Renewal ${formatINR(data.revenue.renewal)}${data.revenue.upsell ? ` · Upsell ${formatINR(data.revenue.upsell)}` : ''}`}
            />
            <Stat
              label="Open pipeline"
              value={formatINR(data.pipeline.total_value)}
              sub={`${data.pipeline.total_deals} deals · weighted ${formatINR(data.pipeline.weighted_value)}`}
            />
            <Stat
              label="Win rate"
              value={`${data.win_loss.win_rate}%`}
              sub={`${data.win_loss.won} won · ${data.win_loss.lost} lost · avg ${formatINR(data.win_loss.avg_deal_size)}`}
            />
            <Stat
              label="Prospect → Lead"
              value={`${data.conversion.prospect_to_lead_rate}%`}
              sub={`${data.conversion.became_lead} of ${data.conversion.accounts_created} added in period`}
            />
            <Stat
              label="Calls logged"
              value={data.activity.calls}
              sub={`${data.activity.connected_calls} connected · ${data.activity.meetings} meetings · ${data.activity.total} activities`}
            />
            <Stat
              label="Follow-ups overdue"
              value={data.follow_ups.overdue}
              tone={data.follow_ups.overdue > 0 ? 'warn' : ''}
              sub={`${data.follow_ups.today} due today · ${data.follow_ups.missing} open deals with no date`}
            />
            <Stat
              label="Renewals next 90 days"
              value={formatINR(data.renewals.total_value)}
              sub={`${data.renewals.items.length} subscription${data.renewals.items.length === 1 ? '' : 's'}`}
            />
          </div>

          <div className="grid-2">
            <section className="card card-span-2">
              <h2>Revenue booked per month</h2>
              <RevenueChart rows={data.revenue.by_month} from={range.from} to={range.to} />
            </section>

            <section className="card">
              <h2>Open pipeline by stage</h2>
              <PipelineBars stages={data.pipeline.stages} />
            </section>

            <section className="card">
              <h2>Accounts</h2>
              <table className="table">
                <tbody>
                  {data.accounts_by_stage.map((r) => (
                    <tr key={r.stage}>
                      <td>{lifecycleLabel(r.stage)}</td>
                      <td className="num">{r.count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="muted small">
                Lead → Customer: {data.conversion.lead_to_customer_rate}% of accounts added this period.
              </p>
            </section>

            {isAdmin && (
              <section className="card card-span-2">
                <h2>Performance by person</h2>
                <table className="table">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th className="num">Won</th>
                      <th className="num">Lost</th>
                      <th className="num">Win rate</th>
                      <th className="num">Revenue</th>
                      <th className="num">Open deals now</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.performance.map((p) => {
                      const closed = p.won_count + p.lost_count;
                      return (
                        <tr key={p.user_id}>
                          <td>
                            {p.name} {!p.is_active && <span className="muted small">(inactive)</span>}
                          </td>
                          <td className="num">{p.won_count}</td>
                          <td className="num">{p.lost_count}</td>
                          <td className="num">{closed ? `${Math.round((p.won_count / closed) * 100)}%` : '—'}</td>
                          <td className="num">{formatINR(p.revenue)}</td>
                          <td className="num">{p.open_count}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </section>
            )}

            <section className="card">
              <h2>Upcoming renewals</h2>
              {data.renewals.items.length === 0 ? (
                <p className="muted">Nothing renewing in the next 90 days.</p>
              ) : (
                <table className="table">
                  <tbody>
                    {data.renewals.items.slice(0, 8).map((r) => (
                      <tr key={r.id}>
                        <td>
                          <Link to={`/accounts/${r.account_id}`}>{r.account_name}</Link>
                          <div className="muted small">
                            {r.oem_name} {r.product_name}
                          </div>
                        </td>
                        <td className={r.days_to_renewal < 0 ? 'text-danger' : r.days_to_renewal <= 30 ? 'text-warn' : ''}>
                          {formatDate(r.next_renewal_date)}
                          <div className="small">{r.days_to_renewal < 0 ? `${-r.days_to_renewal}d overdue` : `in ${r.days_to_renewal}d`}</div>
                        </td>
                        <td className="num">{formatINR(r.value_inr)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <Link to="/renewals" className="small">
                All renewals →
              </Link>
            </section>

            <section className="card">
              <h2>Top reasons deals were lost</h2>
              {data.lost_reasons.length === 0 ? (
                <p className="muted">No lost deals in this period.</p>
              ) : (
                <table className="table">
                  <tbody>
                    {data.lost_reasons.map((r) => (
                      <tr key={r.reason}>
                        <td>{r.reason}</td>
                        <td className="num">{r.count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}

/** Horizontal magnitude bars, one hue, value labelled on every row (only 4 rows). */
function PipelineBars({ stages }) {
  const max = Math.max(...stages.map((s) => s.value), 1);
  return (
    <div className="hbars">
      {stages.map((s) => (
        <div key={s.stage} className="hbar-row" title={`${stageLabel(s.stage)}: ${s.deals} deals, ${formatINR(s.value)} (weighted ${formatINR(s.weighted_value)})`}>
          <div className="hbar-label">{stageLabel(s.stage)}</div>
          <div className="hbar-track">
            <div className="hbar-fill" style={{ width: `${(s.value / max) * 100}%` }} />
          </div>
          <div className="hbar-value">
            {formatINR(s.value)} <span className="muted small">· {s.deals}</span>
          </div>
        </div>
      ))}
    </div>
  );
}
