import { useEffect, useState } from 'react';
import { Lock, ScanFace, ShieldCheck } from 'lucide-react';
import { Modal } from './Modal';
import { PinPad } from './PinPad';
import { Mascot } from './Mascot';
import {
  AUTO_LOCK_OPTIONS, autoLockSeconds, disableLock, isLockEnabled, lockNow, pinLength,
  setAutoLockSeconds, setPin, verifyPin, type PinLength,
} from '../lib/appLock';
import { showSaved } from '../lib/saveFeedback';
import { biometricLabel, disableBiometric, enrollBiometric, isBiometricAvailable, isBiometricEnrolled } from '../lib/biometric';

type Flow = 'create' | 'change' | 'disable';

/** Management card: turn the PIN lock on/off, change the PIN, pick when it re-locks. */
export function PinLockSetting() {
  const [enabled, setEnabled] = useState(isLockEnabled);
  const [autoLock, setAutoLock] = useState(autoLockSeconds);
  const [flow, setFlow] = useState<Flow | null>(null);

  const btn = { width: '100%', justifyContent: 'center', marginTop: 10, marginRight: 0, padding: '10px 0' } as const;

  return (
    <div className="card" style={{ marginTop: 16 }}>
      <div className="section-title" style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: 6 }}>
        <Lock size={18} /> ล็อกแอพด้วย PIN
      </div>
      <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 12 }}>
        {enabled
          ? <><ShieldCheck size={14} style={{ verticalAlign: -2, color: 'var(--green)' }} /> เปิดอยู่ · PIN {pinLength()} หลัก</>
          : 'กันคนอื่นเปิดดูยอดเงินเวลายืมมือถือไป ต้องใส่ PIN ทุกครั้งที่เปิดแอพ'}
      </div>

      {enabled ? (
        <>
          <div className="form-field">
            <div className="form-row">
              <label>ล็อกอีกครั้ง</label>
              <select
                value={autoLock}
                onChange={(e) => {
                  const sec = Number(e.target.value);
                  setAutoLockSeconds(sec);
                  setAutoLock(sec);
                }}
              >
                {AUTO_LOCK_OPTIONS.map((o) => <option key={o.sec} value={o.sec}>{o.label}</option>)}
              </select>
            </div>
          </div>
          <BiometricToggle />
          <button className="upload-btn" style={{ ...btn, marginTop: 12 }} onClick={lockNow}><Lock size={16} /> ล็อกตอนนี้</button>
          <button className="icon-btn" style={btn} onClick={() => setFlow('change')}>เปลี่ยน PIN</button>
          <button className="delete-btn" style={{ marginTop: 10 }} onClick={() => setFlow('disable')}>ปิดการล็อก</button>
        </>
      ) : (
        <button className="upload-btn" style={{ width: '100%', justifyContent: 'center' }} onClick={() => setFlow('create')}>
          <Lock size={16} /> ตั้ง PIN
        </button>
      )}

      <div className="text-secondary-sm" style={{ marginTop: 10 }}>
        เป็นการล็อกหน้าจอ ไม่ได้เข้ารหัสข้อมูล ถ้าลืม PIN ต้องล้างข้อมูลในเครื่องแล้วกู้คืน จึงควรสำรองข้อมูลไว้เสมอ
      </div>

      {flow && (
        <PinFlow
          mode={flow}
          onCancel={() => setFlow(null)}
          onDone={(message) => {
            setFlow(null);
            setEnabled(isLockEnabled());
            setAutoLock(autoLockSeconds());
            void showSaved(message);
          }}
        />
      )}
    </div>
  );
}

/** Face ID / fingerprint as a faster alternative to the PIN (the PIN stays as fallback). */
function BiometricToggle() {
  const [available, setAvailable] = useState<boolean | null>(null);
  const [enrolled, setEnrolled] = useState(isBiometricEnrolled);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    void isBiometricAvailable().then(setAvailable);
  }, []);

  async function toggle() {
    setError('');
    if (enrolled) {
      disableBiometric();
      setEnrolled(false);
      return;
    }
    setBusy(true);
    try {
      await enrollBiometric();
      setEnrolled(true);
      void showSaved(`เปิด ${biometricLabel()} แล้ว`);
    } catch (e) {
      setError(e instanceof DOMException && e.name === 'NotAllowedError' ? 'ยกเลิกแล้ว' : 'ตั้งค่าไม่สำเร็จ ลองอีกครั้ง');
    } finally {
      setBusy(false);
    }
  }

  if (available === null) return null;
  return (
    <div className="bio-toggle">
      <ScanFace size={22} />
      <div className="bio-toggle-text">
        <strong>ปลดล็อกด้วย {biometricLabel()}</strong>
        <span>
          {available
            ? error || (enrolled ? 'เปิดอยู่ · ใช้ PIN แทนได้เสมอ' : 'เร็วกว่าใส่ PIN')
            : 'ใช้ไม่ได้ในเบราว์เซอร์นี้ ต้องเปิดแอพผ่าน https (เช่นลิงก์ Vercel)'}
        </span>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={enrolled}
        aria-label={`ปลดล็อกด้วย ${biometricLabel()}`}
        className={`switch${enrolled ? ' is-on' : ''}`}
        onClick={() => void toggle()}
        disabled={!available || busy}
      >
        <span />
      </button>
    </div>
  );
}

const TITLES = { current: 'ใส่ PIN ปัจจุบัน', new: 'ตั้ง PIN ใหม่', confirm: 'ใส่ PIN อีกครั้ง' } as const;

function PinFlow({ mode, onCancel, onDone }: { mode: Flow; onCancel: () => void; onDone: (message: string) => void }) {
  const [step, setStep] = useState<keyof typeof TITLES>(mode === 'create' ? 'new' : 'current');
  const [length, setLength] = useState<PinLength>(mode === 'create' ? 4 : pinLength());
  const [first, setFirst] = useState('');
  const [error, setError] = useState('');
  const [shakeKey, setShakeKey] = useState(0);

  function fail(message: string) {
    setError(message);
    setShakeKey((k) => k + 1);
  }

  async function onPin(pin: string) {
    if (step === 'current') {
      const result = await verifyPin(pin);
      if (!result.ok) return fail(result.waitMs > 0 ? `ผิดหลายครั้ง รอ ${Math.ceil(result.waitMs / 1000)} วินาที` : 'PIN ไม่ถูกต้อง');
      setError('');
      if (mode === 'disable') {
        disableLock();
        return onDone('ปิดการล็อกแล้ว');
      }
      return setStep('new');
    }
    if (step === 'new') {
      setFirst(pin);
      setError('');
      return setStep('confirm');
    }
    if (pin !== first) {
      setStep('new');
      return fail('PIN สองครั้งไม่ตรงกัน ตั้งใหม่อีกที');
    }
    await setPin(pin, length);
    onDone(mode === 'create' ? 'ล็อกแอพเรียบร้อย 🔒' : 'เปลี่ยน PIN แล้ว');
  }

  return (
    <Modal title={mode === 'disable' ? 'ปิดการล็อก' : mode === 'change' ? 'เปลี่ยน PIN' : 'ตั้ง PIN'} onCancel={onCancel}>
      <div className="pin-flow">
        <Mascot mood={error ? 'shocked' : step === 'confirm' ? 'cheer' : 'happy'} size={72} />
        <div className="lock-title">{TITLES[step]}</div>
        {step === 'new' && (
          <div className="segmented" style={{ width: 200, margin: '0 auto' }}>
            {([4, 6] as const).map((n) => (
              <button key={n} className={length === n ? 'active' : ''} onClick={() => setLength(n)}>{n} หลัก</button>
            ))}
          </div>
        )}
        <div className={`lock-message${error ? ' is-error' : ''}`} aria-live="polite">{error || ' '}</div>
        <PinPad key={`${step}-${length}`} length={step === 'current' ? pinLength() : length} onComplete={(pin) => void onPin(pin)} shakeKey={shakeKey} />
      </div>
    </Modal>
  );
}
