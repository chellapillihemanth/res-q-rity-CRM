// Calling for the whole CRM. Any screen can do: const { startCall } = useCalls();
//   startCall({ accountId, contactId, dealId, phone, contact, company, onSaved, queue })
//   openResult({ accountId, contactId, dealId, callId, onSaved })   <- log a call made some other way
// The call screen lives here, not in the pages, so the call goes on while the user looks at another page.
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useFetch } from '../hooks/useFetch.js';
import * as line from '../services/phoneLine.js';
import Modal from '../components/Modal.jsx';
import CallDock from '../components/CallDock.jsx';
import CallResultForm from '../components/forms/CallResultForm.jsx';

const CallContext = createContext(null);
const CALL_HOURS = { start: 9, end: 21 }; // TRAI: commercial calls only 9 AM - 9 PM

/** Hand the number to the phone / laptop calling app (Phone Link, Teams, …). */
function dialWithPhoneApp(phone) {
  if (window.CRM_DISABLE_DIAL) return; // set by automated UI checks, which cannot answer the browser's "open app?" prompt
  window.location.href = `tel:${String(phone).replace(/[^\d+]/g, '')}`;
}

export function CallProvider({ children }) {
  const { data: config } = useFetch('/calls/config');
  const [phone, setPhone] = useState(line.getState());
  const [target, setTarget] = useState(null); // who we are calling / logging
  const [minimized, setMinimized] = useState(false);
  const [nextUp, setNextUp] = useState(null); // { savedCompany, queue }
  const session = useRef(0);

  useEffect(() => line.subscribe(setPhone), []);
  useEffect(() => () => line.disconnect(), []); // logged out of the CRM -> hang up

  const calling = ['connecting', 'ringing', 'live'].includes(phone.phase);

  // The call ended while the screen was small: open it again, the result is still needed.
  useEffect(() => {
    if (phone.phase === 'ended') setMinimized(false);
  }, [phone.phase]);

  const open = useCallback((t) => {
    session.current += 1;
    setNextUp(null);
    setMinimized(false);
    setTarget({ ...t, key: session.current });
  }, []);

  function startCall(t) {
    if (target) {
      setMinimized(false); // finish the current one first
      return;
    }
    const hour = new Date().getHours();
    if (hour < CALL_HOURS.start || hour >= CALL_HOURS.end) {
      if (!window.confirm('It is outside 9 AM – 9 PM. Commercial calls at this time can break TRAI rules. Call anyway?')) return;
    }
    line.reset();
    const browser = Boolean(config?.enabled);
    open({ ...t, live: true, browser });
    if (browser) line.dial(t, config.client_region);
    else dialWithPhoneApp(t.phone);
  }

  function openResult(t) {
    if (target) {
      setMinimized(false);
      return;
    }
    line.reset();
    open({ ...t, live: false, browser: false });
  }

  function close() {
    setTarget(null);
    setMinimized(false);
    line.reset();
  }

  /** The X, Escape or a click outside. Never loses a running call. */
  function requestClose() {
    if (minimized) return;
    if (target.browser && calling) setMinimized(true);
    else if (target.browser && phone.rang) {
      if (window.confirm('Close without saving the result? You can still add it later under Calls.')) {
        target.onSaved?.();
        close();
      }
    } else close();
  }

  function saved(result) {
    const { onSaved, queue, company } = target;
    close();
    onSaved?.(result);
    if (queue) setNextUp({ company: company || 'Call', queue });
  }

  function callNext() {
    const [first, ...rest] = nextUp.queue;
    startCall({ ...first, queue: rest });
  }

  const value = {
    config,
    phone,
    calling,
    target,
    startCall,
    openResult,
    redial: () => line.dial(target, config?.client_region),
    usePhoneApp: () => {
      setTarget((t) => ({ ...t, browser: false }));
      line.reset();
      dialWithPhoneApp(target.phone);
    },
    hangUp: line.hangUp,
    toggleMute: line.toggleMute,
    sendDigit: line.sendDigit,
  };

  return (
    <CallContext.Provider value={value}>
      {children}
      {target && (
        <Modal title={target.live ? 'Call' : 'Call result'} onClose={requestClose} xl={target.live} wide={!target.live} hidden={minimized} minimize={target.browser && calling}>
          <CallResultForm
            key={target.key}
            accountId={target.accountId}
            contactId={target.contactId}
            dealId={target.dealId}
            callId={target.callId}
            live={target.live}
            browser={target.browser}
            onSaved={saved}
            onCancel={requestClose}
          />
        </Modal>
      )}
      <CallDock minimized={Boolean(target) && minimized} onOpen={() => setMinimized(false)} nextUp={nextUp} onNext={callNext} onDismiss={() => setNextUp(null)} />
    </CallContext.Provider>
  );
}

export function useCalls() {
  return useContext(CallContext);
}
