import { useEffect, useRef, useState } from 'react';
import { Delete } from 'lucide-react';

interface Props {
  length: number;
  /** Called once all digits are in; the pad clears itself afterwards. */
  onComplete: (pin: string) => void;
  disabled?: boolean;
  /** Change this to play the "wrong PIN" shake. */
  shakeKey?: number;
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'] as const;

/** PIN dots plus a big phone-style keypad; also accepts the hardware keyboard. */
export function PinPad({ length, onComplete, disabled, shakeKey = 0 }: Props) {
  const [digits, setDigits] = useState('');
  const busy = useRef(false);
  const dotsRef = useRef<HTMLDivElement>(null);

  // Replay the shake each time shakeKey changes.
  useEffect(() => {
    if (!shakeKey || !dotsRef.current) return;
    const el = dotsRef.current;
    el.classList.remove('is-shaking');
    void el.offsetWidth;
    el.classList.add('is-shaking');
    navigator.vibrate?.(120);
  }, [shakeKey]);

  function press(key: string) {
    if (disabled || busy.current) return;
    if (key === 'del') return setDigits((d) => d.slice(0, -1));
    if (!/^\d$/.test(key)) return;
    setDigits((d) => {
      const next = (d + key).slice(0, length);
      if (next.length === length) {
        busy.current = true;
        // let the last dot fill in before handing over
        window.setTimeout(() => {
          onComplete(next);
          setDigits('');
          busy.current = false;
        }, 140);
      }
      return next;
    });
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) press(e.key);
      else if (e.key === 'Backspace') press('del');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <div className={`pin-pad${disabled ? ' is-disabled' : ''}`}>
      <div className="pin-dots" ref={dotsRef} aria-label={`ใส่แล้ว ${digits.length} จาก ${length} หลัก`}>
        {Array.from({ length }, (_, i) => <span key={i} className={i < digits.length ? 'is-filled' : ''} />)}
      </div>
      <div className="pin-keys">
        {KEYS.map((key, i) =>
          key === '' ? <span key={i} /> : (
            <button
              key={i}
              type="button"
              className={`pin-key${key === 'del' ? ' is-del' : ''}`}
              onClick={() => press(key)}
              disabled={disabled}
              aria-label={key === 'del' ? 'ลบ' : key}
            >
              {key === 'del' ? <Delete size={24} /> : key}
            </button>
          ),
        )}
      </div>
    </div>
  );
}
