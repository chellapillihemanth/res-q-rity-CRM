import { TIMELINES } from '../utils/format.js';

/**
 * The 6 qualification questions, as compact inputs.
 * value/onChange use API names: { need, current_tools, users, decision_maker, decision_maker_name, budget, timeline }
 */
export default function QualificationFields({ value, onChange, products = [] }) {
  const set = (patch) => onChange({ ...value, ...patch });

  return (
    <div className="qual-grid">
      <label className="qual-row">
        <span className="qual-label">Need</span>
        <span className="qual-input">
          <input list="qual-need-options" value={value.need || ''} onChange={(e) => set({ need: e.target.value })} placeholder="What are they looking for?" />
          <datalist id="qual-need-options">
            {products.map((p) => (
              <option key={p.id} value={`${p.oem_name} ${p.name}`} />
            ))}
            <option value="Security awareness training" />
            <option value="Endpoint protection (EDR)" />
            <option value="Email security" />
            <option value="VAPT / audit" />
          </datalist>
        </span>
      </label>

      <label className="qual-row">
        <span className="qual-label">Current setup</span>
        <span className="qual-input">
          <input value={value.current_tools || ''} onChange={(e) => set({ current_tools: e.target.value })} placeholder="e.g. Proofpoint, Defender, nothing" />
        </span>
      </label>

      <label className="qual-row">
        <span className="qual-label">Size</span>
        <span className="qual-input">
          <input type="number" min="0" value={value.users ?? ''} onChange={(e) => set({ users: e.target.value })} placeholder="Users / employees" />
        </span>
      </label>

      <div className="qual-row">
        <span className="qual-label">Decision maker?</span>
        <span className="qual-input qual-dm">
          <span className="choices choices-sm">
            {[
              ['yes', 'Yes, this person'],
              ['no', 'No, someone else'],
            ].map(([v, label]) => (
              <button
                type="button"
                key={v}
                className={`choice ${value.decision_maker === v ? 'active' : ''}`}
                onClick={() => set({ decision_maker: value.decision_maker === v ? '' : v })}
              >
                {label}
              </button>
            ))}
          </span>
          {value.decision_maker === 'no' && (
            <input value={value.decision_maker_name || ''} onChange={(e) => set({ decision_maker_name: e.target.value })} placeholder="Who decides? (name / role)" />
          )}
        </span>
      </div>

      <label className="qual-row">
        <span className="qual-label">Budget</span>
        <span className="qual-input">
          <input value={value.budget || ''} onChange={(e) => set({ budget: e.target.value })} placeholder="e.g. 10–15 L, not decided" />
        </span>
      </label>

      <div className="qual-row">
        <span className="qual-label">Timeline</span>
        <span className="qual-input">
          <span className="choices choices-sm">
            {TIMELINES.map((t) => (
              <button type="button" key={t} className={`choice ${value.timeline === t ? 'active' : ''}`} onClick={() => set({ timeline: value.timeline === t ? '' : t })}>
                {t}
              </button>
            ))}
          </span>
        </span>
      </div>
    </div>
  );
}

/** Account row (qual_* columns) -> form value. */
export function qualificationFromAccount(a = {}) {
  return {
    need: a.qual_need || '',
    current_tools: a.qual_current_tools || '',
    users: a.qual_users ?? '',
    decision_maker: a.qual_decision_maker || '',
    decision_maker_name: a.qual_decision_maker_name || '',
    budget: a.qual_budget || '',
    timeline: a.qual_timeline || '',
  };
}

/** Same scoring as the backend (utils/qualification.js). */
export function qualificationScore(q) {
  return [q.need, q.current_tools, q.users, q.decision_maker === 'yes' || q.decision_maker_name, q.budget, q.timeline].filter(
    (v) => v !== null && v !== undefined && v !== '' && v !== false
  ).length;
}
