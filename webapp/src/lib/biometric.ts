// Unlock with the device's biometrics (Face ID / Touch ID / fingerprint) via
// WebAuthn. Enrolling creates a platform passkey for this site and keeps its
// public key; unlocking asks the device to sign a fresh random challenge with
// user verification, and the signature is checked here against that key, so
// no server is involved. Like the PIN, this guards the screen; it does not
// encrypt data. Needs a secure context (https, e.g. the Vercel URL, or
// localhost) and is tied to the hostname it was enrolled on.

export const BIO_KEY = 'app-lock-bio';

interface BioConfig {
  credentialId: string; // base64url
  publicKey: string;    // SPKI, base64url
  alg: number;          // COSE: -7 = ES256, -257 = RS256
  rpId: string;
}

const enc = new TextEncoder();

function toB64url(bytes: ArrayBuffer | Uint8Array): string {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  return btoa(String.fromCharCode(...u8)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64url(text: string): Uint8Array {
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (text.length % 4)) % 4);
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

function readConfig(): BioConfig | null {
  try {
    return JSON.parse(localStorage.getItem(BIO_KEY) ?? 'null') as BioConfig | null;
  } catch {
    return null;
  }
}

/** Enrolled on this device and for the site it is open on now. */
export function isBiometricEnrolled(): boolean {
  const config = readConfig();
  return !!config && config.rpId === location.hostname;
}

export function disableBiometric() {
  localStorage.removeItem(BIO_KEY);
}

/** True when this browser can do a biometric/device-unlock check for this site. */
export async function isBiometricAvailable(): Promise<boolean> {
  if (!window.isSecureContext || !window.PublicKeyCredential || !crypto.subtle) return false;
  try {
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

/** iPhone/iPad/Mac say Face ID / Touch ID; everyone else gets a generic label. */
export function biometricLabel(): string {
  return /iPhone|iPad|Macintosh/.test(navigator.userAgent) ? 'Face ID / Touch ID' : 'สแกนใบหน้า / ลายนิ้วมือ';
}

export async function enrollBiometric(): Promise<void> {
  const credential = (await navigator.credentials.create({
    publicKey: {
      rp: { name: 'บันทึกรายรับรายจ่าย', id: location.hostname },
      user: { id: crypto.getRandomValues(new Uint8Array(16)), name: 'app-lock', displayName: 'ล็อกแอพรายรับรายจ่าย' },
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },
        { type: 'public-key', alg: -257 },
      ],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
      attestation: 'none',
      timeout: 60_000,
    },
  })) as PublicKeyCredential | null;
  if (!credential) throw new Error('ยกเลิกแล้ว');

  const response = credential.response as AuthenticatorAttestationResponse;
  const publicKey = response.getPublicKey?.();
  const alg = response.getPublicKeyAlgorithm?.();
  if (!publicKey || (alg !== -7 && alg !== -257)) throw new Error('เครื่องนี้ไม่รองรับ');

  const config: BioConfig = { credentialId: toB64url(credential.rawId), publicKey: toB64url(publicKey), alg, rpId: location.hostname };
  localStorage.setItem(BIO_KEY, JSON.stringify(config));
}

// ECDSA signatures from WebAuthn are DER; WebCrypto wants raw r‖s.
export function derToRawSignature(der: Uint8Array): Uint8Array {
  let i = 2;
  if (der[0] !== 0x30) throw new Error('bad signature');
  if (der[1] & 0x80) i = 2 + (der[1] & 0x7f);
  const readInt = () => {
    if (der[i++] !== 0x02) throw new Error('bad signature');
    const len = der[i++];
    let value = der.slice(i, i + len);
    i += len;
    while (value.length > 32 && value[0] === 0) value = value.slice(1);
    if (value.length > 32) throw new Error('bad signature');
    const out = new Uint8Array(32);
    out.set(value, 32 - value.length);
    return out;
  };
  const r = readInt();
  const s = readInt();
  const raw = new Uint8Array(64);
  raw.set(r, 0);
  raw.set(s, 32);
  return raw;
}

const sha256 = async (data: Uint8Array) => new Uint8Array(await crypto.subtle.digest('SHA-256', data as BufferSource));
const equal = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);

/** Checks a WebAuthn assertion against the stored key. Exported for testing. */
export async function verifyAssertion(
  config: Pick<BioConfig, 'publicKey' | 'alg' | 'rpId'>,
  challenge: Uint8Array,
  origin: string,
  authenticatorData: Uint8Array,
  clientDataJSON: Uint8Array,
  signature: Uint8Array,
): Promise<boolean> {
  const client = JSON.parse(new TextDecoder().decode(clientDataJSON)) as { type: string; challenge: string; origin: string };
  if (client.type !== 'webauthn.get' || client.challenge !== toB64url(challenge) || client.origin !== origin) return false;

  if (!equal(authenticatorData.slice(0, 32), await sha256(enc.encode(config.rpId)))) return false;
  const flags = authenticatorData[32];
  if (!(flags & 0x01) || !(flags & 0x04)) return false; // user present + user verified (biometric / device passcode)

  const signed = new Uint8Array(authenticatorData.length + 32);
  signed.set(authenticatorData, 0);
  signed.set(await sha256(clientDataJSON), authenticatorData.length);

  if (config.alg === -7) {
    const key = await crypto.subtle.importKey('spki', fromB64url(config.publicKey) as BufferSource, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    return crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, derToRawSignature(signature) as BufferSource, signed as BufferSource);
  }
  const key = await crypto.subtle.importKey('spki', fromB64url(config.publicKey) as BufferSource, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  return crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, signature as BufferSource, signed as BufferSource);
}

/** Asks for Face ID / fingerprint. Resolves true only for a valid, user-verified signature. */
export async function verifyBiometric(): Promise<boolean> {
  const config = readConfig();
  if (!config || config.rpId !== location.hostname) return false;
  const challenge = crypto.getRandomValues(new Uint8Array(32));
  const credential = (await navigator.credentials.get({
    publicKey: {
      challenge,
      rpId: config.rpId,
      allowCredentials: [{ type: 'public-key', id: fromB64url(config.credentialId) as BufferSource, transports: ['internal'] }],
      userVerification: 'required',
      timeout: 60_000,
    },
  })) as PublicKeyCredential | null;
  if (!credential) return false;
  const response = credential.response as AuthenticatorAssertionResponse;
  return verifyAssertion(
    config,
    challenge,
    location.origin,
    new Uint8Array(response.authenticatorData),
    new Uint8Array(response.clientDataJSON),
    new Uint8Array(response.signature),
  );
}
