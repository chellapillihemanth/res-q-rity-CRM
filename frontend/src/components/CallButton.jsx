import { Phone, PhoneOff } from 'lucide-react';
import { useCalls } from '../context/CallContext.jsx';

/** Calls one person. target = see startCall in CallContext.jsx */
export default function CallButton({ target, doNotCall = false, label = 'Call', className = 'btn btn-sm btn-call' }) {
  const { startCall } = useCalls();
  if (!target?.phone) return null;

  if (doNotCall) {
    return (
      <span className="badge badge-tone-bad" title="This person asked not to be called">
        <PhoneOff size={12} strokeWidth={1.5} aria-hidden="true" /> Do not call
      </span>
    );
  }
  return (
    <button
      type="button"
      className={className}
      onClick={(e) => {
        e.stopPropagation();
        startCall(target);
      }}
      title={`Call ${target.contact ? `${target.contact}, ` : ''}${target.phone}`}
    >
      <Phone size={14} strokeWidth={2} aria-hidden="true" />
      {label}
    </button>
  );
}
