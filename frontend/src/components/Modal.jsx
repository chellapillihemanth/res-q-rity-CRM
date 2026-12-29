import { useEffect } from 'react';
import { Minus, X } from 'lucide-react';

/**
 * Simple dialog. Closes on Escape or clicking the backdrop.
 * hidden = keep everything typed, but out of sight. minimize = the button only makes it small.
 */
export default function Modal({ title, onClose, children, wide = false, xl = false, hidden = false, minimize = false }) {
  useEffect(() => {
    if (hidden) return undefined;
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, hidden]);

  return (
    <div className="modal-backdrop" hidden={hidden} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'modal-wide' : ''} ${xl ? 'modal-xl' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-header">
          <h3>{title}</h3>
          <button className="icon-btn" onClick={onClose} title={minimize ? 'Make small, the call continues' : 'Close'} aria-label={minimize ? 'Make small' : 'Close'}>
            {minimize ? <Minus size={16} strokeWidth={1.5} /> : <X size={16} strokeWidth={1.5} />}
          </button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}
