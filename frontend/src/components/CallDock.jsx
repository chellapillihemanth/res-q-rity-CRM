import { Maximize2, X } from 'lucide-react';
import { useCalls } from '../context/CallContext.jsx';
import CallControls, { PhaseText } from './CallControls.jsx';

/** Small bar at the bottom: the running call while the user looks at another page, or who to call next. */
export default function CallDock({ minimized, onOpen, nextUp, onNext, onDismiss }) {
  const { target } = useCalls();

  if (minimized) {
    return (
      <div className="call-dock" role="region" aria-label="Current call">
        <span className="live-dot" aria-hidden="true" />
        <button type="button" className="call-dock-who" onClick={onOpen}>
          <strong>{target.contact || 'Call'}</strong>
          <span>{target.company}</span>
        </button>
        <span className="call-dock-time">
          <PhaseText />
        </span>
        <CallControls compact />
        <button type="button" className="icon-btn" onClick={onOpen} title="Open the call screen" aria-label="Open the call screen">
          <Maximize2 size={16} strokeWidth={1.5} />
        </button>
      </div>
    );
  }

  if (nextUp) {
    const next = nextUp.queue[0];
    return (
      <div className="call-dock" role="status">
        <div className="call-dock-who">
          <span>{nextUp.company} saved{next ? '. Next in your list:' : '. That was the last one in this list.'}</span>
          {next && (
            <strong>
              {next.contact || 'Contact'}, {next.company}
            </strong>
          )}
        </div>
        {next && (
          <button type="button" className="btn btn-call" onClick={onNext} autoFocus>
            Call next
          </button>
        )}
        <button type="button" className="icon-btn" onClick={onDismiss} title="Close" aria-label="Close">
          <X size={16} strokeWidth={1.5} />
        </button>
      </div>
    );
  }
  return null;
}
