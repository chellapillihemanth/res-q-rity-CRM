import { useEffect, useState } from 'react';
import { Grid3x3, Mic, MicOff, PhoneOff } from 'lucide-react';
import { useCalls } from '../context/CallContext.jsx';

const ICON = { size: 18, strokeWidth: 1.5, 'aria-hidden': true };
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'];

export const clock = (seconds) => `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;

/** Seconds talked so far. Counts only after they answer. */
export function useTalkTime() {
  const { phone } = useCalls();
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (phone.phase !== 'live') return undefined;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [phone.phase]);
  if (!phone.startedAt) return 0;
  return Math.max(0, Math.floor(((phone.endedAt || now) - phone.startedAt) / 1000));
}

export function PhaseText() {
  const { phone } = useCalls();
  const seconds = useTalkTime();
  if (phone.phase === 'connecting') return 'Connecting…';
  if (phone.phase === 'ringing') return 'Ringing…';
  if (phone.phase === 'live') return clock(seconds);
  return phone.answered ? `Ended · ${clock(seconds)}` : 'Not connected';
}

/** Mute, keypad and hang up. Used on the call screen and in the small bar. */
export default function CallControls({ compact = false }) {
  const { phone, calling, hangUp, toggleMute, sendDigit } = useCalls();
  const [keypad, setKeypad] = useState(false);
  if (!calling) return null;
  const live = phone.phase === 'live';

  return (
    <div className={`call-controls ${compact ? 'compact' : ''}`}>
      <button type="button" className={`ctl ${phone.muted ? 'ctl-on' : ''}`} disabled={!live} onClick={toggleMute} aria-pressed={phone.muted} title={phone.muted ? 'Unmute' : 'Mute'}>
        {phone.muted ? <MicOff {...ICON} /> : <Mic {...ICON} />}
        <span>{phone.muted ? 'Unmute' : 'Mute'}</span>
      </button>
      {!compact && (
        <div className="keypad-wrap">
          <button type="button" className={`ctl ${keypad ? 'ctl-on' : ''}`} disabled={!live} onClick={() => setKeypad(!keypad)} aria-expanded={keypad} title="Keypad">
            <Grid3x3 {...ICON} />
            <span>Keypad</span>
          </button>
          {keypad && live && (
            <div className="keypad" role="group" aria-label="Keypad">
              {KEYS.map((k) => (
                <button type="button" key={k} onClick={() => sendDigit(k)}>
                  {k}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      <button type="button" className="ctl ctl-end" onClick={hangUp} title="Hang up">
        <PhoneOff {...ICON} />
        <span>Hang up</span>
      </button>
    </div>
  );
}
