import { useEffect, useState } from 'react';
import { Lock, ScanFace } from 'lucide-react';
import { Mascot, type MascotMood } from './Mascot';
import { PinPad } from './PinPad';
import { db } from '../db/db';
import { clearPinFailures, lockoutRemainingMs, pinLength, unlockApp, useAppLocked, verifyPin } from '../lib/appLock';
import { biometricLabel, isBiometricEnrolled, verifyBiometric } from '../lib/biometric';

/** Full-screen PIN gate shown over the whole app while it is locked. */
export function LockScreen() {
  const locked = useAppLocked();
  if (!locked) return null;
  return <LockGate />;
}

async function eraseEverything() {
  await db.delete();
  localStorage.clear();
  window.location.reload();
}

function LockGate() {
  const [mood, setMood] = useState<MascotMood>('sleepy');
  const [message, setMessage] = useState('');
  const [shakeKey, setShakeKey] = useState(0);
  const [waitMs, setWaitMs] = useState(lockoutRemainingMs);
  const [forgot, setForgot] = useState<'no' | 'ask' | 'sure'>('no');
  const [leaving, setLeaving] = useState(false);
  const [bio] = useState(isBiometricEnrolled);
  const [bioBusy, setBioBusy] = useState(false);

  function welcome() {
    setMood('cheer');
    setMessage('ยินดีต้อนรับกลับมา~');
    setLeaving(true);
    window.setTimeout(unlockApp, 380);
  }

  async function tryBiometric() {
    if (bioBusy) return;
    setBioBusy(true);
    try {
      if (await verifyBiometric()) {
        clearPinFailures();
        setWaitMs(0);
        return welcome();
      }
      setMessage('ยืนยันตัวตนไม่ผ่าน ใส่ PIN แทนได้');
    } catch {
      // cancelled, timed out, or the browser wants a tap first: the button stays there
    } finally {
      setBioBusy(false);
    }
  }

  // Offer biometrics straight away when the app is (or comes back) on screen.
  useEffect(() => {
    if (!bio) return;
    let asked = false;
    const ask = () => {
      if (asked || document.visibilityState !== 'visible') return;
      asked = true;
      void tryBiometric();
    };
    ask();
    document.addEventListener('visibilitychange', ask);
    return () => document.removeEventListener('visibilitychange', ask);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bio]);

  useEffect(() => {
    if (waitMs <= 0) return;
    const timer = window.setInterval(() => setWaitMs(lockoutRemainingMs()), 500);
    return () => window.clearInterval(timer);
  }, [waitMs]);

  async function check(pin: string) {
    const result = await verifyPin(pin);
    if (result.ok) return welcome();
    setMood('shocked');
    setShakeKey((k) => k + 1);
    setWaitMs(result.waitMs);
    setMessage(result.waitMs > 0 ? 'ผิดหลายครั้งแล้ว รอสักครู่' : `PIN ไม่ถูกต้อง${result.triesLeft <= 2 ? ` · ลองได้อีก ${result.triesLeft} ครั้ง` : ''}`);
  }

  const waiting = waitMs > 0;

  return (
    <div className={`lock-screen${leaving ? ' is-leaving' : ''}`} role="dialog" aria-modal="true" aria-label="แอพถูกล็อก">
      <div className="lock-inner">
        <Mascot mood={mood} size={92} />
        <div className="lock-title"><Lock size={16} /> ใส่ PIN เพื่อเปิดแอพ</div>
        <div className={`lock-message${mood === 'shocked' ? ' is-error' : ''}`} aria-live="polite">
          {waiting ? `ลองใหม่ได้ใน ${Math.ceil(waitMs / 1000)} วินาที` : message || 'ข้อมูลการเงินของคุณปลอดภัยดี'}
        </div>

        {forgot === 'no' ? (
          <>
            <PinPad length={pinLength()} onComplete={check} disabled={waiting || leaving} shakeKey={shakeKey} />
            <div className="lock-actions">
              {bio && (
                <button type="button" className="lock-bio" onClick={() => void tryBiometric()} disabled={bioBusy || leaving}>
                  <ScanFace size={22} /> {biometricLabel()}
                </button>
              )}
              <button type="button" className="lock-forgot" onClick={() => setForgot('ask')}>ลืม PIN?</button>
            </div>
          </>
        ) : (
          <div className="lock-forgot-panel">
            <p>
              PIN เก็บไว้ในเครื่องนี้เท่านั้น กู้คืนไม่ได้ ทางเดียวคือ<strong>ล้างข้อมูลทั้งหมดในเครื่อง</strong>
              แล้วกู้คืนจากไฟล์สำรองหรือ Google Sheets ที่เคยซิงก์ไว้
            </p>
            {forgot === 'ask' ? (
              <button type="button" className="delete-btn" onClick={() => setForgot('sure')}>ล้างข้อมูลทั้งหมด</button>
            ) : (
              <button type="button" className="delete-btn is-armed" onClick={() => void eraseEverything()}>
                แตะอีกครั้งเพื่อยืนยัน · ลบแล้วกู้คืนไม่ได้
              </button>
            )}
            <button type="button" className="lock-forgot" onClick={() => setForgot('no')}>กลับไปใส่ PIN</button>
          </div>
        )}
      </div>
    </div>
  );
}
