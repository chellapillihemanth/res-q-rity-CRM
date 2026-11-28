import { useState } from 'react';
import { formatINR } from '../utils/format.js';

/** List every month 'YYYY-MM' between two 'YYYY-MM-DD' dates (so empty months show as 0). */
function monthsBetween(from, to) {
  const out = [];
  let [y, m] = from.slice(0, 7).split('-').map(Number);
  const [ey, em] = to.slice(0, 7).split('-').map(Number);
  while (y < ey || (y === ey && m <= em)) {
    out.push(`${y}-${String(m).padStart(2, '0')}`);
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
  }
  return out;
}

const monthLabel = (ym) =>
  new Date(`${ym}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });

/** Nice round axis maximum, e.g. 1,370,000 -> 1,500,000 */
function niceMax(value) {
  if (value <= 0) return 100000;
  const pow = 10 ** Math.floor(Math.log10(value));
  const steps = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
  return steps.map((s) => s * pow).find((v) => v >= value);
}

/** Bar path with 4px rounded top corners, flat on the baseline. */
function barPath(x, y, w, h, r = 4) {
  if (h <= 0) return '';
  const rr = Math.min(r, w / 2, h);
  return `M${x},${y + h} V${y + rr} Q${x},${y} ${x + rr},${y} H${x + w - rr} Q${x + w},${y} ${x + w},${y + rr} V${y + h} Z`;
}

/** Monthly booked revenue: single series bar chart with hover tooltip + table view. */
export default function RevenueChart({ rows, from, to }) {
  const [hover, setHover] = useState(null);
  const [showTable, setShowTable] = useState(false);

  const byMonth = Object.fromEntries((rows || []).map((r) => [r.month, r]));
  const months = monthsBetween(from, to).slice(-24);
  const data = months.map((m) => ({
    month: m,
    revenue: byMonth[m]?.revenue || 0,
    renewal: byMonth[m]?.renewal_revenue || 0,
    deals: byMonth[m]?.deals || 0,
  }));

  const W = 720;
  const H = 240;
  const pad = { top: 12, right: 8, bottom: 28, left: 64 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;
  const max = niceMax(Math.max(...data.map((d) => d.revenue), 0));
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * max);
  const slot = plotW / data.length;
  const barW = Math.max(4, Math.min(36, slot - 2 - slot * 0.3));
  const yFor = (v) => pad.top + plotH - (v / max) * plotH;

  if (showTable) {
    return (
      <div>
        <div className="chart-toolbar">
          <button className="btn btn-ghost btn-sm" onClick={() => setShowTable(false)}>
            Show chart
          </button>
        </div>
        <table className="table">
          <thead>
            <tr>
              <th>Month</th>
              <th className="num">Deals won</th>
              <th className="num">Revenue</th>
              <th className="num">of which renewals</th>
            </tr>
          </thead>
          <tbody>
            {data.map((d) => (
              <tr key={d.month}>
                <td>{monthLabel(d.month)}</td>
                <td className="num">{d.deals}</td>
                <td className="num">{formatINR(d.revenue)}</td>
                <td className="num">{formatINR(d.renewal)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  const hovered = hover !== null ? data[hover] : null;

  return (
    <div className="chart">
      <div className="chart-toolbar">
        <button className="btn btn-ghost btn-sm" onClick={() => setShowTable(true)}>
          Table view
        </button>
      </div>
      <div className="chart-frame">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Revenue booked per month" onMouseLeave={() => setHover(null)}>
          {ticks.map((t) => (
            <g key={t}>
              <line className="chart-grid" x1={pad.left} x2={W - pad.right} y1={yFor(t)} y2={yFor(t)} />
              <text className="chart-axis" x={pad.left - 8} y={yFor(t)} dy="0.32em" textAnchor="end">
                {t === 0 ? '0' : formatINR(t)}
              </text>
            </g>
          ))}
          {data.map((d, i) => {
            const x = pad.left + i * slot + (slot - barW) / 2;
            const y = yFor(d.revenue);
            const showLabel = data.length <= 12 || i % 2 === 0;
            return (
              <g key={d.month}>
                <path className={`chart-bar ${hover === i ? 'is-hover' : ''}`} d={barPath(x, y, barW, pad.top + plotH - y)} />
                {showLabel && (
                  <text className="chart-axis" x={x + barW / 2} y={H - 8} textAnchor="middle">
                    {monthLabel(d.month)}
                  </text>
                )}
                {/* invisible hit target, wider than the bar */}
                <rect
                  x={pad.left + i * slot}
                  y={pad.top}
                  width={slot}
                  height={plotH}
                  fill="transparent"
                  onMouseEnter={() => setHover(i)}
                />
              </g>
            );
          })}
        </svg>
        {hovered && (
          <div
            className="chart-tooltip"
            style={{ left: `${((pad.left + hover * slot + slot / 2) / W) * 100}%`, top: `${(yFor(hovered.revenue) / H) * 100}%` }}
          >
            <div className="chart-tooltip-title">{monthLabel(hovered.month)}</div>
            <div>
              Revenue <strong>{formatINR(hovered.revenue)}</strong>
            </div>
            <div className="muted">
              {hovered.deals} deal{hovered.deals === 1 ? '' : 's'} · renewals {formatINR(hovered.renewal)}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
