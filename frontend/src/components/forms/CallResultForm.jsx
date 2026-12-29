import { useEffect, useMemo, useState } from 'react';
import { api, errorMessage } from '../../api/client.js';
import { useFetch } from '../../hooks/useFetch.js';
import { useCalls } from '../../context/CallContext.jsx';
import CallControls, { PhaseText, useTalkTime } from '../CallControls.jsx';
import { LifecycleBadge } from '../Badge.jsx';
import QualificationFields, { qualificationFromAccount, qualificationScore } from '../QualificationFields.jsx';
import {
  OPEN_STAGES,
  addDaysString,
  formatDate,
  formatDateTime,
  lakhsToRupees,
  outcomeInfo,
  stageLabel,
  todayString,
} from '../../utils/format.js';

/* ------------------------------------------------------------------ *
 * Guided "Call result" screen.
 * Asks plain questions one at a time; each answer reveals the next one.
 *   - No deal selected  -> qualification script (is this prospect interested?)
 *   - Open deal selected -> deal follow-up script (how did it go?)
 * Shows exactly what will happen before saving.
 * ------------------------------------------------------------------ */

const REACHED = [
  { value: 'spoke', label: 'Spoke to them' },
  { value: 'no_answer', label: 'No answer' },
  { value: 'busy', label: 'Busy / call me later' },
  { value: 'wrong_number', label: 'Wrong number' },
];

const INTEREST = [
  { value: 'interested', label: 'Interested', tone: 'good' },
  { value: 'not_now', label: 'Not right now', tone: 'info' },
  { value: 'not_interested', label: 'Not interested', tone: 'bad' },
];

const DEAL_PROGRESS = [
  { value: 'forward', label: 'Moving forward', tone: 'good' },
  { value: 'deciding', label: 'Still deciding', tone: 'info' },
  { value: 'not_going', label: 'Not going ahead', tone: 'bad' },
];

const NEXT_KINDS = [
  { value: 'meeting', label: 'Meeting / demo' },
  { value: 'proposal', label: 'Send proposal / quote' },
  { value: 'call', label: 'Call again' },
];

const NOT_NOW_REASONS = ['Budget next quarter', 'Busy right now', 'Contract with another vendor', 'Other'];
const NOT_INTERESTED_REASONS = [
  'Already using another vendor',
  'No budget',
  'Not the decision maker',
  'Not relevant for them',
  'Other',
];
const LOST_REASONS = ['Price too high', 'Chose a competitor', 'No budget', 'No decision / went silent', 'Requirement mismatch', 'Other'];

const RETRY_DATES = [
  { label: 'Later today', days: 0 },
  { label: 'Tomorrow', days: 1 },
  { label: 'In 2 days', days: 2 },
  { label: 'Next week', days: 7 },
];
const NEXT_DATES = [
  { label: 'Tomorrow', days: 1 },
  { label: 'In 2 days', days: 2 },
  { label: 'In 3 days', days: 3 },
  { label: 'Next week', days: 7 },
];
const CHECK_BACK_DATES = [
  { label: 'In 1 month', days: 30 },
  { label: 'In 3 months', days: 90 },
  { label: 'In 6 months', days: 180 },
];

// What to say on the call. First calls qualify; deal calls move the deal forward.
const FIRST_CALL_SCRIPT = [
  { title: 'Introduce', text: "Hi, this is {me} from Res-Q-Rity. We help companies like {company} with cybersecurity — security awareness training, endpoint protection and more, with partners like KnowBe4 and CrowdStrike." },
  { title: 'Ask, then listen', text: 'How are you handling security today? Any phishing incidents or audit requirements coming up?' },
  { title: 'Qualify', text: 'Fill the 6 boxes on the right as they answer: need, current setup, size, decision maker, budget, timeline.' },
  { title: 'Agree the next step', text: 'If interested: book a demo or offer a quote. If not now: ask when to check back. Not the right person: ask who is.' },
];
const FOLLOW_UP_SCRIPT = [
  { title: 'Recap', text: 'Remind them of the last conversation (see "Last time" on the left).' },
  { title: 'Move it forward', text: 'Confirm interest, answer open questions, fill any gaps in the qualification.' },
  { title: 'Agree the next step', text: 'Demo, proposal, decision date — always leave with a date.' },
];

const EMPTY = {
  reached: '',
  interest: '',
  progress: '',
  product_id: '',
  budget_min: '',
  budget_max: '',
  next_kind: '',
  next_date: '',
  next_time: '',
  reason: '',
  disqualify: true,
  deal_stage: '',
  wrong_action: '',
  notes: '',
  duration: '',
  do_not_call: false,
};

/** browser = the call runs in this browser (Plivo). callId = an earlier browser call that still needs a result. */
export default function CallResultForm({ accountId, contactId, dealId, callId = null, live = false, browser = false, onSaved, onCancel }) {
  const { config, phone, calling, redial, usePhoneApp: switchToPhoneApp } = useCalls();
  const talkTime = useTalkTime();
  const { data } = useFetch(`/accounts/${accountId}`);
  const { data: products } = useFetch('/products');
  const { data: me } = useFetch('/auth/me');

  // live = opened from a Call button: show the "on call" screen first, then the result questions.
  const [phase, setPhase] = useState(live ? 'talk' : 'result');
  const [startedAt] = useState(() => Date.now());
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (phase !== 'talk' || browser) return undefined;
    const t = setInterval(() => setElapsed(Math.floor((Date.now() - startedAt) / 1000)), 1000);
    return () => clearInterval(t);
  }, [phase, startedAt, browser]);

  // Qualification answers (prefilled from the account once it loads).
  const [qual, setQual] = useState(null);
  const [qualInitial, setQualInitial] = useState(null);
  const [showQual, setShowQual] = useState(!live);
  useEffect(() => {
    if (data?.account && qual === null) {
      const q = qualificationFromAccount(data.account);
      setQual(q);
      setQualInitial(q);
    }
  }, [data, qual]);

  const [who, setWho] = useState({ contact_id: contactId ? String(contactId) : '', deal_id: dealId ? String(dealId) : '' });
  const [s, setS] = useState(EMPTY);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (patch) => setS((prev) => ({ ...prev, ...patch }));

  const account = data?.account;
  const contacts = data?.contacts || [];
  const openDeals = (data?.deals || []).filter((d) => d.stage !== 'won' && d.stage !== 'lost');
  const deal = openDeals.find((d) => String(d.id) === who.deal_id) || null;
  const mode = deal ? 'deal' : 'qualify';
  const calls = (data?.activities || []).filter((a) => a.type === 'call');
  const product = (products || []).find((p) => String(p.id) === s.product_id);
  const contact = contacts.find((c) => String(c.id) === who.contact_id);

  // Default to the primary contact.
  useEffect(() => {
    if (!who.contact_id && contacts.length) {
      const primary = contacts.find((c) => c.is_primary) || contacts[0];
      setWho((w) => ({ ...w, contact_id: String(primary.id) }));
    }
  }, [contacts, who.contact_id]);

  // Switching between "general" and a deal changes the script, so start the answers over.
  function changeDeal(value) {
    setWho({ ...who, deal_id: value });
    setS(EMPTY);
  }

  // Suggested next stage for "moving forward".
  const nextStage = useMemo(() => {
    if (!deal) return '';
    const i = OPEN_STAGES.findIndex((x) => x.value === deal.stage);
    return OPEN_STAGES[Math.min(i + 1, OPEN_STAGES.length - 1)].value;
  }, [deal]);

  const plan = buildPlan({ s, mode, account, deal, product });

  // Qualification to send: only if something changed. A chosen product fills "need" if it's empty.
  function qualificationPayload() {
    if (!qual) return undefined;
    const q = { ...qual };
    if (!q.need && product) q.need = `${product.oem_name} ${product.name}`;
    return JSON.stringify(q) === JSON.stringify(qualInitial) ? undefined : q;
  }

  function endCall() {
    const minutes = Math.max(1, Math.ceil(elapsed / 60));
    const talked = Boolean(s.notes.trim()) || (qual && JSON.stringify(qual) !== JSON.stringify(qualInitial));
    set({ duration: String(minutes), reached: s.reached || (talked ? 'spoke' : '') });
    setPhase('result');
  }

  // Browser call is over -> go to the result questions, with the first answer filled in.
  useEffect(() => {
    if (!browser || phase !== 'talk' || phone.phase !== 'ended' || !qual) return undefined;
    if (phone.answered) {
      set({ duration: String(Math.max(1, Math.ceil(talkTime / 60))), reached: s.reached || 'spoke' });
      setPhase('result');
      return undefined;
    }
    if (!phone.rang) return undefined; // never connected: stay here and offer to try again
    let gone = false;
    const next = (reached) => {
      if (gone) return;
      set({ reached });
      setPhase('result');
    };
    // Plivo tells our server whether it was busy or not answered.
    const t = setTimeout(() => {
      api
        .get(`/calls/${phone.callId}`)
        .then(({ data: c }) => next(c.answered ? 'spoke' : c.status === 'busy' ? 'busy' : 'no_answer'))
        .catch(() => next('no_answer'));
    }, 800);
    return () => {
      gone = true;
      clearTimeout(t);
    };
  }, [browser, phase, phone.phase, Boolean(qual)]);

  async function handleSave(e) {
    e.preventDefault();
    if (!plan.ready) return;
    setSaving(true);
    setError('');
    try {
      const res = await api.post('/activities', {
        ...plan.payload,
        qualification: s.reached === 'spoke' ? qualificationPayload() : undefined,
        account_id: accountId,
        call_id: callId || (browser ? phone.callId : null) || undefined,
        do_not_call: s.do_not_call || undefined,
        contact_id: who.contact_id || null,
        deal_id: deal ? deal.id : null,
      });
      onSaved?.(res.data);
    } catch (err) {
      setError(errorMessage(err));
      setSaving(false);
    }
  }

  if (!data || !qual) return <p className="muted">Loading…</p>;

  /* ---------------- ON CALL screen ---------------- */
  if (phase === 'talk') {
    const script = mode === 'deal' ? FOLLOW_UP_SCRIPT : FIRST_CALL_SCRIPT;
    const fill = (text) => text.replace('{me}', me?.user?.name || 'me').replace('{company}', account.name);
    const mmss = `${String(Math.floor(elapsed / 60)).padStart(2, '0')}:${String(elapsed % 60).padStart(2, '0')}`;
    const score = qualificationScore(qual);
    return (
      <div className="on-call">
        <div className={`on-call-bar ${browser ? `phase-${phone.phase}` : ''}`}>
          <div className="on-call-who">
            <div>
              <span className="live-dot" aria-hidden="true" />
              <strong>{contact?.name || 'Contact'}</strong>, {account.name}
            </div>
            {browser && phone.weak && calling && <div className="small text-warn">Weak internet. The sound may break.</div>}
          </div>
          <div className="on-call-timer" aria-label="Call status" role="status">
            {browser ? <PhaseText /> : mmss}
          </div>
          {browser && <CallControls />}
        </div>

        {browser && phone.phase === 'ended' && !phone.rang && (
          <div className="alert alert-error banner" role="alert">
            <span>{phone.error || 'The call was cancelled before it rang.'}</span>
            <span className="row-actions">
              <button type="button" className="btn btn-sm btn-ghost" onClick={switchToPhoneApp}>
                Use my phone instead
              </button>
              <button type="button" className="btn btn-sm btn-call" onClick={redial}>
                Try again
              </button>
            </span>
          </div>
        )}
        {browser && config?.record && calling && <p className="muted small on-call-note">This call is recorded. Tell them at the start.</p>}

        <div className="on-call-grid">
          <div className="on-call-left">
            <div className="contact-card">
              {browser ? (
                <strong>{contact?.name}</strong>
              ) : (
                <select value={who.contact_id} onChange={(e) => setWho({ ...who, contact_id: e.target.value })} aria-label="Contact">
                  {contacts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              )}
              {contact && (
                <div className="small">
                  {contact.title && <div className="muted">{contact.title}</div>}
                  {contact.phone && (browser ? <div>{contact.phone}</div> : <a href={`tel:${contact.phone.replace(/[^\d+]/g, '')}`}>{contact.phone}</a>)}
                  {contact.email && <div className="muted">{contact.email}</div>}
                </div>
              )}
              {openDeals.length > 0 && (
                <select value={who.deal_id} onChange={(e) => changeDeal(e.target.value)} aria-label="About">
                  <option value="">General / first conversation</option>
                  {openDeals.map((d) => (
                    <option key={d.id} value={d.id}>
                      Deal: {d.title}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="last-time">
              <div className="label-sm">Last time</div>
              {calls.length === 0 ? (
                <p className="muted small">First call to this company.</p>
              ) : (
                <>
                  <div className="small muted">
                    {formatDateTime(calls[0].occurred_at)} · {outcomeInfo(calls[0].outcome).label} · {calls[0].user_name}
                  </div>
                  <p className="small last-time-notes">{calls[0].notes}</p>
                </>
              )}
            </div>

            <ol className="script">
              {script.map((step) => (
                <li key={step.title}>
                  <strong>{step.title}</strong>
                  <span>{fill(step.text)}</span>
                </li>
              ))}
            </ol>
          </div>

          <div className="on-call-right">
            <div className="label-sm">
              Qualification <span className={`qual-pill qual-${score >= 5 ? 'high' : score >= 3 ? 'mid' : 'low'}`}>{score}/6</span>
            </div>
            <QualificationFields value={qual} onChange={setQual} products={products || []} />
            <div className="label-sm">Notes</div>
            <textarea
              rows={5}
              value={s.notes}
              onChange={(e) => set({ notes: e.target.value })}
              placeholder="Type while you talk: pain points, objections, names, anything useful."
            />
          </div>
        </div>

        <div className="form-actions" hidden={browser}>
          <button type="button" className="btn btn-ghost" onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => { set({ reached: 'no_answer' }); setPhase('result'); }}>
            They didn't answer
          </button>
          <button type="button" className="btn btn-danger" onClick={endCall}>
            End call → result
          </button>
        </div>
      </div>
    );
  }

  /* ---------------- RESULT screen ---------------- */
  return (
    <form className="call-flow" onSubmit={handleSave}>
      {/* Context */}
      <div className="call-context">
        <div>
          <strong>{account.name}</strong> <LifecycleBadge stage={account.lifecycle_stage} />
          <div className="muted small">
            {calls.length === 0
              ? 'First call to this company'
              : `Call #${calls.length + 1} · last call ${formatDateTime(calls[0].occurred_at)}: ${outcomeInfo(calls[0].outcome).label}`}
          </div>
        </div>
        <div className="call-context-selects">
          <label>
            <span className="field-label">Who did you call?</span>
            <select value={who.contact_id} onChange={(e) => setWho({ ...who, contact_id: e.target.value })}>
              <option value="">—</option>
              {contacts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.phone ? ` · ${c.phone}` : ''}
                </option>
              ))}
            </select>
          </label>
          {openDeals.length > 0 && (
            <label>
              <span className="field-label">About</span>
              <select value={who.deal_id} onChange={(e) => changeDeal(e.target.value)}>
                <option value="">General / new interest</option>
                {openDeals.map((d) => (
                  <option key={d.id} value={d.id}>
                    Deal: {d.title} ({stageLabel(d.stage)})
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      </div>

      {/* Q1 */}
      <Question n={1} title="Did you get through?">
        <Choices options={REACHED} value={s.reached} onChange={(v) => set({ ...EMPTY, reached: v, notes: s.notes, duration: s.duration })} />
      </Question>

      {/* Not reached */}
      {(s.reached === 'no_answer' || s.reached === 'busy') && (
        <Question n={2} title="When should you try again?">
          <DatePick options={RETRY_DATES} value={s.next_date} onChange={(v) => set({ next_date: v })} />
        </Question>
      )}

      {s.reached === 'wrong_number' && (
        <Question n={2} title="What now?" hint={contact ? `Fix ${contact.name}'s number later from Contacts → Edit.` : undefined}>
          <Choices
            options={[
              { value: 'find', label: 'Find the right contact' },
              { value: 'drop', label: 'No other contact – move to Not interested', tone: 'bad' },
            ]}
            value={s.wrong_action}
            onChange={(v) => set({ wrong_action: v, next_date: v === 'find' ? addDaysString(1) : '' })}
          />
          {s.wrong_action === 'find' && <DatePick options={NEXT_DATES} value={s.next_date} onChange={(v) => set({ next_date: v })} />}
        </Question>
      )}

      {/* Spoke — qualification script */}
      {s.reached === 'spoke' && mode === 'qualify' && (
        <>
          <Question n={2} title="Are they interested in our services?">
            <Choices
              options={INTEREST}
              value={s.interest}
              onChange={(v) =>
                set({ interest: v, reason: '', next_kind: '', next_date: '', next_time: '', disqualify: true })
              }
            />
          </Question>

          {s.interest === 'interested' && (
            <>
              <Question n={3} title="What are they interested in?" hint="A deal is created for it so you can track the money.">
                <Choices
                  options={[
                    ...(products || []).map((p) => ({ value: String(p.id), label: `${p.oem_name} ${p.name}` })),
                    { value: 'unsure', label: 'Not sure yet' },
                  ]}
                  value={s.product_id}
                  onChange={(v) => set({ product_id: v })}
                />
                {s.product_id && s.product_id !== 'unsure' && (
                  <div className="inline-fields">
                    <span className="muted small">Rough budget (optional, ₹ lakhs)</span>
                    <input type="number" min="0" step="0.5" placeholder="from" value={s.budget_min} onChange={(e) => set({ budget_min: e.target.value })} />
                    <span className="muted">–</span>
                    <input type="number" min="0" step="0.5" placeholder="to" value={s.budget_max} onChange={(e) => set({ budget_max: e.target.value })} />
                  </div>
                )}
              </Question>
              <NextStepQuestion n={4} s={s} set={set} />
            </>
          )}

          {s.interest === 'not_now' && (
            <Question n={3} title="When should you check back?">
              <DatePick options={CHECK_BACK_DATES} value={s.next_date} onChange={(v) => set({ next_date: v })} />
              <div className="question-sub">Reason (optional)</div>
              <Choices options={NOT_NOW_REASONS.map((r) => ({ value: r, label: r }))} value={s.reason} onChange={(v) => set({ reason: v })} small />
            </Question>
          )}

          {s.interest === 'not_interested' && (
            <Question n={3} title="Why not?">
              <Choices
                options={NOT_INTERESTED_REASONS.map((r) => ({ value: r, label: r }))}
                value={s.reason}
                onChange={(v) =>
                  set({
                    reason: v,
                    disqualify: v !== 'Not the decision maker',
                    next_date: v === 'Not the decision maker' ? addDaysString(1) : '',
                  })
                }
              />
              {s.reason === 'Not the decision maker' && (
                <>
                  <p className="hint-box">Ask who handles security purchases, add that person under Contacts, and call them next.</p>
                  <DatePick options={NEXT_DATES} value={s.next_date} onChange={(v) => set({ next_date: v })} />
                </>
              )}
              {s.reason && s.reason !== 'Not the decision maker' && (
                <label className="checkbox">
                  <input type="checkbox" checked={s.disqualify} onChange={(e) => set({ disqualify: e.target.checked, next_date: '' })} />
                  Move to "Not interested" (kept on record, admin can review and reopen)
                </label>
              )}
              {s.reason && s.reason !== 'Not the decision maker' && !s.disqualify && (
                <>
                  <div className="question-sub">Check back on</div>
                  <DatePick options={CHECK_BACK_DATES} value={s.next_date} onChange={(v) => set({ next_date: v })} />
                </>
              )}
            </Question>
          )}
        </>
      )}

      {/* Spoke — deal follow-up script */}
      {s.reached === 'spoke' && mode === 'deal' && (
        <>
          <Question n={2} title={`How did it go with "${deal.title}"?`}>
            <Choices
              options={DEAL_PROGRESS}
              value={s.progress}
              onChange={(v) => set({ progress: v, deal_stage: v === 'forward' ? nextStage : '', reason: '', next_kind: '', next_date: '', next_time: '' })}
            />
          </Question>

          {s.progress === 'forward' && (
            <>
              <Question n={3} title="Move the deal to" hint={`Currently: ${stageLabel(deal.stage)}`}>
                <Choices options={OPEN_STAGES} value={s.deal_stage} onChange={(v) => set({ deal_stage: v })} />
              </Question>
              <NextStepQuestion n={4} s={s} set={set} />
            </>
          )}

          {s.progress === 'deciding' && (
            <Question n={3} title="When should you follow up?">
              <DatePick options={NEXT_DATES} value={s.next_date} onChange={(v) => set({ next_date: v, next_kind: 'call' })} />
            </Question>
          )}

          {s.progress === 'not_going' && (
            <Question n={3} title="Why are they not going ahead?" hint="The deal will be marked Lost.">
              <Choices options={LOST_REASONS.map((r) => ({ value: r, label: r }))} value={s.reason} onChange={(v) => set({ reason: v })} />
            </Question>
          )}
        </>
      )}

      {/* Qualification (prefilled; filled live on the call screen) */}
      {s.reached === 'spoke' && (
        <div className="question">
          <button type="button" className="question-toggle" onClick={() => setShowQual(!showQual)} aria-expanded={showQual}>
            <span className="question-title">
              What did you learn?{' '}
              <span className={`qual-pill qual-${qualificationScore(qual) >= 5 ? 'high' : qualificationScore(qual) >= 3 ? 'mid' : 'low'}`}>
                {qualificationScore(qual)}/6 qualified
              </span>
            </span>
            <span className="muted small">{showQual ? 'Hide' : 'Show'}</span>
          </button>
          {showQual && <QualificationFields value={qual} onChange={setQual} products={products || []} />}
        </div>
      )}

      {/* Notes */}
      {s.reached && (
        <div className="question">
          <div className="question-title">
            {s.reached === 'spoke' ? 'What did they say?' : 'Notes'}
            {s.reached !== 'spoke' && <span className="muted small"> (optional)</span>}
          </div>
          <textarea
            rows={3}
            value={s.notes}
            onChange={(e) => set({ notes: e.target.value })}
            required={s.reached === 'spoke'}
            placeholder={
              s.reached === 'spoke'
                ? 'e.g. Using Proofpoint today, contract ends in March. 400 employees. Wants a demo for the CISO.'
                : 'e.g. Rang twice, phone switched off'
            }
          />
          {s.reached === 'spoke' && !browser && !callId && (
            <div className="inline-fields">
              <span className="muted small">Call length (minutes, optional)</span>
              <input type="number" min="0" max="600" value={s.duration} onChange={(e) => set({ duration: e.target.value })} />
            </div>
          )}
        </div>
      )}

      {who.contact_id && (s.interest === 'not_interested' || s.progress === 'not_going') && (
        <label className="checkbox">
          <input type="checkbox" checked={s.do_not_call} onChange={(e) => set({ do_not_call: e.target.checked })} />
          {contact?.name || 'They'} asked us never to call again
        </label>
      )}

      {/* What will happen */}
      {(plan.effects.length > 0 || s.do_not_call) && (
        <div className="effects">
          <div className="effects-title">When you save</div>
          <ul>
            {plan.effects.map((e, i) => (
              <li key={i} className={`effect-${e.tone || 'plain'}`}>
                {e.text}
              </li>
            ))}
            {s.do_not_call && <li className="effect-bad">Calling {contact?.name || 'this person'} is blocked in the CRM</li>}
          </ul>
        </div>
      )}

      {error && <div className="alert alert-error">{error}</div>}
      <div className="form-actions">
        <button type="button" className="btn btn-ghost" onClick={onCancel}>
          Cancel
        </button>
        <button className="btn btn-primary" disabled={!plan.ready || saving}>
          {saving ? 'Saving…' : 'Save call'}
        </button>
      </div>
    </form>
  );
}

/* ---------------- building blocks ---------------- */

function Question({ n, title, hint, children }) {
  return (
    <div className="question">
      <div className="question-title">
        <span className="question-n">{n}</span>
        {title}
      </div>
      {hint && <div className="muted small question-hint">{hint}</div>}
      {children}
    </div>
  );
}

function Choices({ options, value, onChange, small = false }) {
  return (
    <div className={`choices ${small ? 'choices-sm' : ''}`}>
      {options.map((o) => (
        <button
          type="button"
          key={o.value}
          className={`choice ${value === o.value ? `active ${o.tone ? `choice-${o.tone}` : ''}` : ''}`}
          onClick={() => onChange(o.value)}
          aria-pressed={value === o.value}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function DatePick({ options, value, onChange }) {
  return (
    <div className="followup-row">
      {options.map((o) => {
        const date = addDaysString(o.days);
        return (
          <button type="button" key={o.label} className={`chip ${value === date ? 'active' : ''}`} onClick={() => onChange(date)}>
            {o.label}
          </button>
        );
      })}
      <input type="date" min={todayString()} value={value} onChange={(e) => onChange(e.target.value)} aria-label="Pick a date" />
    </div>
  );
}

function NextStepQuestion({ n, s, set }) {
  return (
    <Question n={n} title="What's the next step?">
      <Choices options={NEXT_KINDS} value={s.next_kind} onChange={(v) => set({ next_kind: v, next_date: s.next_date || addDaysString(v === 'proposal' ? 2 : 1) })} />
      {s.next_kind && (
        <div className="inline-fields">
          <DatePick options={NEXT_DATES} value={s.next_date} onChange={(v) => set({ next_date: v })} />
          {s.next_kind === 'meeting' && (
            <input type="time" value={s.next_time} onChange={(e) => set({ next_time: e.target.value })} aria-label="Meeting time" />
          )}
        </div>
      )}
    </Question>
  );
}

/* ---------------- answers -> API payload + preview ---------------- */

function nextStepText(kind, time) {
  if (kind === 'meeting') return `Meeting / demo${time ? ` at ${time}` : ''}`;
  if (kind === 'proposal') return 'Send proposal / quote';
  return 'Call again';
}

function buildPlan({ s, mode, account, deal, product }) {
  const effects = [];
  const p = { type: 'call', direction: 'outbound', duration_minutes: s.duration || null };
  let ready = false;
  let prefix = '';

  const follow = (date, step) => {
    p.next_follow_up_at = date;
    p.next_step = step;
    if (date) effects.push({ text: `Next: ${step} on ${formatDate(date)} — shows in My Day`, tone: 'info' });
  };
  const noFollow = () => {
    p.no_follow_up = true;
  };

  if (!account) return { ready, payload: p, effects };
  const name = account.name;

  if (s.reached === 'no_answer' || s.reached === 'busy') {
    p.outcome = s.reached;
    prefix = s.reached === 'no_answer' ? 'No answer.' : 'Busy, asked to call later.';
    follow(s.next_date, 'Call again');
    ready = Boolean(s.next_date);
  }

  if (s.reached === 'wrong_number') {
    p.outcome = 'wrong_number';
    prefix = 'Wrong number.';
    if (s.wrong_action === 'find') {
      follow(s.next_date, 'Find the right contact');
      ready = Boolean(s.next_date);
    } else if (s.wrong_action === 'drop') {
      noFollow();
      p.disqualify = true;
      p.disqualify_reason = 'Wrong number, no other contact';
      effects.push({ text: `${name} moves to the "Not interested" tab (kept — the admin can review it)`, tone: 'bad' });
      ready = true;
    }
  }

  if (s.reached === 'spoke' && mode === 'qualify') {
    if (s.interest === 'interested') {
      p.outcome = s.next_kind === 'meeting' ? 'meeting_scheduled' : 'interested';
      if (account.lifecycle_stage === 'prospect') effects.push({ text: `${name} moves to Leads`, tone: 'good' });
      if (product) {
        p.new_deal = {
          product_id: product.id,
          expected_min_inr: lakhsToRupees(s.budget_min),
          expected_max_inr: lakhsToRupees(s.budget_max || s.budget_min),
        };
        effects.push({ text: `New deal: ${product.oem_name} ${product.name} (First Call stage)`, tone: 'good' });
        prefix = `Interested in ${product.oem_name} ${product.name}.`;
      } else {
        prefix = 'Interested.';
      }
      if (s.next_kind) follow(s.next_date, nextStepText(s.next_kind, s.next_time));
      ready = Boolean(s.product_id && s.next_kind && s.next_date);
    }
    if (s.interest === 'not_now') {
      p.outcome = 'callback';
      prefix = `Not right now${s.reason ? ` (${s.reason})` : ''}.`;
      follow(s.next_date, `Check back${s.reason ? ` – ${s.reason.toLowerCase()}` : ''}`);
      ready = Boolean(s.next_date);
    }
    if (s.interest === 'not_interested') {
      p.outcome = 'not_interested';
      prefix = s.reason ? `Not interested: ${s.reason}.` : '';
      if (s.reason === 'Not the decision maker') {
        follow(s.next_date, 'Call the right person');
        ready = Boolean(s.next_date);
      } else if (s.reason && s.disqualify) {
        noFollow();
        p.disqualify = true;
        p.disqualify_reason = s.reason;
        effects.push({ text: `${name} moves to the "Not interested" tab (kept, with your reason — the admin can review it)`, tone: 'bad' });
        ready = true;
      } else if (s.reason) {
        follow(s.next_date, 'Check back');
        ready = Boolean(s.next_date);
      }
    }
  }

  if (s.reached === 'spoke' && mode === 'deal') {
    if (s.progress === 'forward') {
      p.outcome = s.next_kind === 'meeting' ? 'meeting_scheduled' : 'interested';
      if (s.deal_stage && s.deal_stage !== deal.stage) {
        p.deal_stage = s.deal_stage;
        effects.push({ text: `Deal moves from ${stageLabel(deal.stage)} to ${stageLabel(s.deal_stage)}`, tone: 'good' });
      }
      prefix = 'Moving forward.';
      if (s.next_kind) follow(s.next_date, nextStepText(s.next_kind, s.next_time));
      ready = Boolean(s.next_kind && s.next_date);
    }
    if (s.progress === 'deciding') {
      p.outcome = 'callback';
      prefix = 'Still deciding.';
      follow(s.next_date, 'Follow up on decision');
      ready = Boolean(s.next_date);
    }
    if (s.progress === 'not_going') {
      p.outcome = 'not_interested';
      prefix = s.reason ? `Not going ahead: ${s.reason}.` : '';
      if (s.reason) {
        p.lose_deal_reason = s.reason;
        noFollow();
        effects.push({ text: `Deal "${deal.title}" is marked Lost (${s.reason})`, tone: 'bad' });
      }
      ready = Boolean(s.reason);
    }
  }

  if (s.reached === 'spoke' && !s.notes.trim()) ready = false;
  p.notes = [prefix, s.notes.trim()].filter(Boolean).join('\n');

  return { ready, payload: p, effects };
}
