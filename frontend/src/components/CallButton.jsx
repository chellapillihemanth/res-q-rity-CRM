/**
 * Starts a phone call and opens the call screen at the same time.
 *
 * Today: hands the number to the device's calling app (tel:).
 * Phase 2b: this is the one place to switch to a Plivo click-to-call API request.
 */
const CALL_HOURS = { start: 9, end: 21 }; // TRAI: commercial calls only 9 AM - 9 PM

/** Hand the number to the phone / laptop calling app (Phone Link, Teams, …). */
function dial(number) {
  if (window.CRM_DISABLE_DIAL) return; // set by automated UI checks, which cannot answer the browser's "open app?" prompt
  window.location.href = `tel:${number}`;
}

export default function CallButton({ phone, onCall, className = 'btn btn-sm btn-call' }) {
  if (!phone) return null;
  const dialable = String(phone).replace(/[^\d+]/g, '');

  function handleClick(e) {
    e.stopPropagation();
    const hour = new Date().getHours();
    if (hour < CALL_HOURS.start || hour >= CALL_HOURS.end) {
      const ok = window.confirm('It is outside 9 AM – 9 PM. Commercial calls at this time can break TRAI rules. Call anyway?');
      if (!ok) return;
    }
    dial(dialable);
    onCall?.();
  }

  return (
    <button type="button" className={className} onClick={handleClick} title={`Call ${phone}`}>
      <svg width="13" height="13" viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="currentColor"
          d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1z"
        />
      </svg>
      Call
    </button>
  );
}
