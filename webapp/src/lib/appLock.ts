import { useSyncExternalStore } from 'react';
import { BIO_KEY } from './biometric';

// Optional PIN lock for the whole app. This is a privacy screen, not
// encryption: the data in IndexedDB is not encrypted, so it keeps someone who
// picks up the phone out, not someone with the device's files. Only a salted
// PBKDF2 hash of the PIN is stored. Per-device (localStorage), not synced.

const KEY = 'app-lock';
const FAILS_KEY = 'app-lock-fails';

export type PinLength = 4 | 6;

interface LockConfig {
  algo: 'pbkdf2' | 'fnv';
  salt: string;
  hash: string;
  length: PinLength;
  /** Seconds the app may stay in the background before it locks again. */
  autoLockSec: number;
}

export const AUTO_LOCK_OPTIONS: { sec: number; label: string }[] = [
  { sec: 0, label: 'ทันทีที่ออกจากแอพ' },
  { sec: 60, label: 'หลังออกไป 1 นาที' },
  { sec: 300, label: 'หลังออกไป 5 นาที' },
  { sec: 1800, label: 'หลังออกไป 30 นาที' },
];

const MAX_FREE_TRIES = 5;
const BASE_LOCKOUT_MS = 30_000;

function readConfig(): LockConfig | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null') as LockConfig | null;
  } catch {
    return null;
  }
}

function writeConfig(config: LockConfig | null) {
  if (config) localStorage.setItem(KEY, JSON.stringify(config));
  else localStorage.removeItem(KEY);
}

export function isLockEnabled(): boolean {
  return readConfig() !== null;
}

export function pinLength(): PinLength {
  return readConfig()?.length ?? 4;
}

export function autoLockSeconds(): number {
  return readConfig()?.autoLockSec ?? 60;
}

export function setAutoLockSeconds(sec: number) {
  const config = readConfig();
  if (config) writeConfig({ ...config, autoLockSec: sec });
}

const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const fromBase64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

// crypto.subtle only exists in secure contexts (https / localhost); opening the
// dev server from a phone over the LAN is plain http, so keep a fallback.
async function derive(pin: string, salt: Uint8Array, algo: LockConfig['algo']): Promise<string> {
  if (algo === 'pbkdf2') {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations: 150_000 }, key, 256);
    return toBase64(new Uint8Array(bits));
  }
  let h = 0x811c9dc5;
  const input = toBase64(salt) + pin;
  for (let round = 0; round < 20_000; round++) {
    for (let i = 0; i < input.length; i++) {
      h ^= input.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
  }
  return h.toString(16);
}

export async function setPin(pin: string, length: PinLength): Promise<void> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const algo: LockConfig['algo'] = crypto.subtle ? 'pbkdf2' : 'fnv';
  const hash = await derive(pin, salt, algo);
  writeConfig({ algo, salt: toBase64(salt), hash, length, autoLockSec: readConfig()?.autoLockSec ?? 60 });
  localStorage.removeItem(FAILS_KEY);
  emit();
}

export function disableLock() {
  writeConfig(null);
  localStorage.removeItem(FAILS_KEY);
  localStorage.removeItem(BIO_KEY);
  locked = false;
  emit();
}

interface Fails { count: number; until: number }

function readFails(): Fails {
  try {
    return { count: 0, until: 0, ...(JSON.parse(localStorage.getItem(FAILS_KEY) ?? '{}') as Partial<Fails>) };
  } catch {
    return { count: 0, until: 0 };
  }
}

/** The owner proved themselves another way (biometrics): forget wrong PIN tries. */
export function clearPinFailures() {
  localStorage.removeItem(FAILS_KEY);
}

/** Milliseconds until another PIN may be tried (0 = now). */
export function lockoutRemainingMs(): number {
  return Math.max(0, readFails().until - Date.now());
}

export type VerifyResult = { ok: true } | { ok: false; waitMs: number; triesLeft: number };

/** Checks a PIN. Every wrong try past the 5th locks entry for 30 s, doubling each time. */
export async function verifyPin(pin: string): Promise<VerifyResult> {
  const config = readConfig();
  if (!config) return { ok: true };
  const wait = lockoutRemainingMs();
  if (wait > 0) return { ok: false, waitMs: wait, triesLeft: 0 };

  const hash = await derive(pin, fromBase64(config.salt), config.algo);
  if (hash === config.hash) {
    localStorage.removeItem(FAILS_KEY);
    return { ok: true };
  }
  const fails = readFails();
  const count = fails.count + 1;
  const over = count - MAX_FREE_TRIES;
  const until = over >= 0 ? Date.now() + BASE_LOCKOUT_MS * 2 ** over : 0;
  localStorage.setItem(FAILS_KEY, JSON.stringify({ count, until }));
  return { ok: false, waitMs: Math.max(0, until - Date.now()), triesLeft: Math.max(0, MAX_FREE_TRIES - count) };
}

// ---- lock state -----------------------------------------------------------

let locked = isLockEnabled();
const listeners = new Set<() => void>();
function emit() {
  listeners.forEach((l) => l());
}

export function lockNow() {
  if (!isLockEnabled()) return;
  locked = true;
  emit();
}

export function unlockApp() {
  locked = false;
  emit();
}

export function useAppLocked(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => locked,
  );
}

// Lock again after the app has been in the background long enough.
if (typeof document !== 'undefined') {
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (!isLockEnabled()) return;
    if (document.visibilityState === 'hidden') {
      hiddenAt = Date.now();
      if (autoLockSeconds() === 0) lockNow();
    } else if (hiddenAt && Date.now() - hiddenAt >= autoLockSeconds() * 1000) {
      lockNow();
    }
  });
}
