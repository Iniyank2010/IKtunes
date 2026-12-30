import React, { useEffect, useState } from 'react';
import { GoogleAuthProvider, signInWithPopup } from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';

export const DESKTOP_GOOGLE_HASH_PREFIX = '#desktop-google=';

const OFFICIAL_ORIGINS = new Set<string>(['https://iktunes.ai.studio']);
const MAX_PAYLOAD_LENGTH = 16384;
const MIN_PORT = 1024;
const MAX_PORT = 65535;
const MIN_RSA_MODULUS_BYTES = 256; // 2048 bits
const MAX_RSA_MODULUS_BYTES = 1024; // 8192 bits
const STATE_PATTERN = /^[A-Za-z0-9._~=-]{16,512}$/;
const BASE64URL_PATTERN = /^[A-Za-z0-9_-]+={0,2}$/;
const PRIVATE_JWK_FIELDS = ['d', 'p', 'q', 'dp', 'dq', 'qi', 'oth'] as const;

interface ValidatedHandoffPayload {
  state: string;
  port: number;
  publicKey: CryptoKey;
}

interface EncryptedDesktopEnvelope {
  state: string;
  key: string;
  iv: string;
  cipher: string;
}

type HandoffStatus =
  | { phase: 'validating' }
  | { phase: 'ready'; payload: ValidatedHandoffPayload }
  | { phase: 'signing_in'; payload: ValidatedHandoffPayload }
  | { phase: 'redirecting' }
  | { phase: 'error'; message: string };

export function isDesktopGoogleHandoffHash(hash: string): boolean {
  return hash.startsWith(DESKTOP_GOOGLE_HASH_PREFIX);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function decodeBase64Url(input: string): Uint8Array<ArrayBuffer> {
  if (!input || !BASE64URL_PATTERN.test(input)) {
    throw new Error('Invalid base64url encoding.');
  }
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
  const binary = atob(padded);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function encodeBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function isValidRsaExponent(bytes: Uint8Array): boolean {
  if (bytes.length === 0 || bytes.length > 8) return false;
  // Must be odd and at least 3.
  const last = bytes[bytes.length - 1];
  if ((last & 1) === 0) return false;
  let allZeroExceptLast = true;
  for (let i = 0; i < bytes.length - 1; i += 1) {
    if (bytes[i] !== 0) {
      allZeroExceptLast = false;
      break;
    }
  }
  if (allZeroExceptLast && last < 3) return false;
  return true;
}

function validateOrigin(): void {
  if (typeof window === 'undefined' || !OFFICIAL_ORIGINS.has(window.location.origin)) {
    throw new Error(
      'Desktop Google sign-in can only be completed on the official site https://iktunes.ai.studio.'
    );
  }
  if (!window.isSecureContext || !window.crypto?.subtle) {
    throw new Error(
      'Secure Web Crypto support is required to complete desktop sign-in.'
    );
  }
}

async function parseAndValidateHandoffHash(hash: string): Promise<ValidatedHandoffPayload> {
  if (!isDesktopGoogleHandoffHash(hash)) {
    throw new Error('Missing desktop sign-in request data.');
  }

  const encodedPayload = hash.slice(DESKTOP_GOOGLE_HASH_PREFIX.length);
  if (!encodedPayload || encodedPayload.length > MAX_PAYLOAD_LENGTH) {
    throw new Error('The desktop sign-in request is invalid or too large.');
  }

  let parsed: unknown;
  try {
    const rawBytes = decodeBase64Url(encodedPayload);
    const jsonText = new TextDecoder('utf-8', { fatal: true }).decode(rawBytes);
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('The desktop sign-in request could not be decoded.');
  }

  if (!isPlainObject(parsed)) {
    throw new Error('The desktop sign-in request format is invalid.');
  }

  const { state, port, jwk } = parsed;

  if (typeof state !== 'string' || !STATE_PATTERN.test(state)) {
    throw new Error('The desktop sign-in state token is invalid.');
  }

  if (typeof port !== 'number' || !Number.isInteger(port) || port < MIN_PORT || port > MAX_PORT) {
    throw new Error('The desktop sign-in callback port is invalid.');
  }

  if (!isPlainObject(jwk)) {
    throw new Error('The desktop encryption public key is missing or invalid.');
  }

  for (const field of PRIVATE_JWK_FIELDS) {
    if (field in jwk && jwk[field] !== undefined) {
      throw new Error('Invalid key supplied: private key material is not permitted.');
    }
  }

  if (jwk.kty !== 'RSA') {
    throw new Error('Unsupported encryption key type. Expected an RSA public key.');
  }

  if (jwk.alg !== undefined && jwk.alg !== 'RSA-OAEP-256') {
    throw new Error('Unsupported encryption key algorithm. Expected RSA-OAEP-256.');
  }

  if (jwk.use !== undefined && jwk.use !== 'enc') {
    throw new Error('Unsupported encryption key usage. Expected enc.');
  }

  if (jwk.key_ops !== undefined) {
    if (
      !Array.isArray(jwk.key_ops) ||
      jwk.key_ops.length === 0 ||
      !jwk.key_ops.every((op) => op === 'encrypt')
    ) {
      throw new Error('Unsupported encryption key operations.');
    }
  }

  if (typeof jwk.n !== 'string' || typeof jwk.e !== 'string') {
    throw new Error('The RSA public key parameters are incomplete.');
  }

  let modulusBytes: Uint8Array;
  let exponentBytes: Uint8Array;
  try {
    modulusBytes = decodeBase64Url(jwk.n);
    exponentBytes = decodeBase64Url(jwk.e);
  } catch {
    throw new Error('The RSA public key parameters are malformed.');
  }

  if (
    modulusBytes.length < MIN_RSA_MODULUS_BYTES ||
    modulusBytes.length > MAX_RSA_MODULUS_BYTES
  ) {
    throw new Error('The RSA public key size is outside the allowed range.');
  }

  if (!isValidRsaExponent(exponentBytes)) {
    throw new Error('The RSA public key exponent is invalid.');
  }

  const sanitizedJwk: JsonWebKey = {
    kty: 'RSA',
    n: jwk.n,
    e: jwk.e,
    alg: 'RSA-OAEP-256',
    ext: false,
    key_ops: ['encrypt'],
  };

  let publicKey: CryptoKey;
  try {
    publicKey = await window.crypto.subtle.importKey(
      'jwk',
      sanitizedJwk,
      { name: 'RSA-OAEP', hash: 'SHA-256' },
      false,
      ['encrypt']
    );
  } catch {
    throw new Error('Unable to import the desktop RSA-OAEP public key.');
  }

  return { state, port, publicKey };
}

async function encryptGoogleIdToken(
  idToken: string,
  payload: ValidatedHandoffPayload
): Promise<EncryptedDesktopEnvelope> {
  const encoder = new TextEncoder();
  const stateBytes = encoder.encode(payload.state);
  const tokenBytes = encoder.encode(idToken);

  const aesKey = await window.crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt']
  );

  const iv = window.crypto.getRandomValues(new Uint8Array(12));

  const ciphertextBuffer = await window.crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv,
      additionalData: stateBytes,
    },
    aesKey,
    tokenBytes
  );

  const rawAesKey = await window.crypto.subtle.exportKey('raw', aesKey);
  const encryptedAesKeyBuffer = await window.crypto.subtle.encrypt(
    { name: 'RSA-OAEP' },
    payload.publicKey,
    rawAesKey
  );

  return {
    state: payload.state,
    key: encodeBase64Url(new Uint8Array(encryptedAesKeyBuffer)),
    iv: encodeBase64Url(iv),
    cipher: encodeBase64Url(new Uint8Array(ciphertextBuffer)),
  };
}

function buildLoopbackRedirectUrl(port: number, envelope: EncryptedDesktopEnvelope): string {
  const encodedEnvelope = encodeURIComponent(JSON.stringify(envelope));
  const candidate = `http://127.0.0.1:${port}/callback#${encodedEnvelope}`;
  const parsed = new URL(candidate);
  if (
    parsed.protocol !== 'http:' ||
    parsed.hostname !== '127.0.0.1' ||
    parsed.pathname !== '/callback' ||
    parsed.port !== String(port)
  ) {
    throw new Error('Generated desktop callback URL failed validation.');
  }
  return candidate;
}

function mapPopupError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';
  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return '';
    case 'auth/popup-blocked':
      return 'Sign-in popup was blocked by your browser. Allow popups for this site and try again.';
    case 'auth/unauthorized-domain':
      return 'This domain is not authorized for Google sign-in.';
    case 'auth/network-request-failed':
      return 'Network issue while contacting Google sign-in. Check your connection and try again.';
    default:
      return 'Unable to complete Google sign-in for IKtunes Desktop. Please try again.';
  }
}

export const DesktopGoogleHandoff: React.FC = () => {
  const [status, setStatus] = useState<HandoffStatus>({ phase: 'validating' });
  const [inlineError, setInlineError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const validate = async () => {
      try {
        validateOrigin();
        const payload = await parseAndValidateHandoffHash(window.location.hash);
        if (!cancelled) {
          setStatus({ phase: 'ready', payload });
        }
      } catch (error) {
        if (!cancelled) {
          setStatus({
            phase: 'error',
            message:
              error instanceof Error
                ? error.message
                : 'Invalid desktop sign-in request.',
          });
        }
      }
    };
    void validate();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleContinueWithGoogle = async () => {
    if (status.phase !== 'ready') return;
    const { payload } = status;
    setInlineError(null);
    setStatus({ phase: 'signing_in', payload });

    try {
      validateOrigin();
      const result = await signInWithPopup(auth, googleProvider);
      const idToken = GoogleAuthProvider.credentialFromResult(result)?.idToken;
      if (typeof idToken !== 'string' || idToken.trim().length === 0) {
        throw new Error('Google sign-in did not return a valid ID token.');
      }

      const envelope = await encryptGoogleIdToken(idToken, payload);
      const redirectUrl = buildLoopbackRedirectUrl(payload.port, envelope);

      setStatus({ phase: 'redirecting' });
      window.location.replace(redirectUrl);
    } catch (error) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code: unknown }).code)
          : '';
      const message = code
        ? mapPopupError(error)
        : error instanceof Error
          ? error.message
          : 'Unable to complete desktop Google sign-in.';
      setStatus({ phase: 'ready', payload });
      if (message) {
        setInlineError(message);
      }
    }
  };

  const isBusy = status.phase === 'validating' || status.phase === 'signing_in';

  return (
    <div className="min-h-screen w-full bg-[#040812] text-white flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl border border-sky-400/20 bg-[#0b1326]/95 p-8 shadow-2xl shadow-blue-950/60 backdrop-blur-xl">
        <div className="flex flex-col items-center text-center">
          <div className="mb-5 h-16 w-16 overflow-hidden rounded-2xl bg-[#040812] shadow-[0_10px_30px_rgba(34,211,238,0.28),0_6px_22px_rgba(37,99,235,0.45)]">
            <img
              src="/icons/icon-512.png"
              alt="IKtunes"
              width={64}
              height={64}
              className="h-full w-full object-cover"
            />
          </div>

          <h1 className="font-display text-2xl font-bold tracking-tight text-white">
            IK<span className="font-medium text-sky-300">tunes</span> Desktop Sign-In
          </h1>
          <p className="mt-2 text-sm text-slate-300">
            Finish signing in with your Google account to securely return to IKtunes for Windows.
          </p>
        </div>

        <div className="mt-7">
          {status.phase === 'error' ? (
            <div
              role="alert"
              className="rounded-xl border border-red-400/30 bg-red-500/10 p-4 text-sm text-red-200"
            >
              <p className="font-medium text-red-100">Sign-in request blocked</p>
              <p className="mt-1 text-red-200/90">{status.message}</p>
              <p className="mt-3 text-xs text-slate-300">
                Close this tab and start Google sign-in again from the IKtunes desktop app.
              </p>
            </div>
          ) : status.phase === 'redirecting' ? (
            <div
              role="status"
              className="rounded-xl border border-sky-400/30 bg-sky-500/10 p-4 text-center text-sm text-sky-100"
            >
              <p className="font-medium">Returning to IKtunes Desktop…</p>
              <p className="mt-1 text-xs text-slate-300">
                Your session is encrypted for your local desktop app. You can close this tab once
                the app updates.
              </p>
            </div>
          ) : (
            <>
              {inlineError && (
                <div
                  role="alert"
                  className="mb-4 rounded-xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-sm text-red-200"
                >
                  {inlineError}
                </div>
              )}

              <button
                type="button"
                disabled={isBusy}
                onClick={handleContinueWithGoogle}
                className="flex w-full items-center justify-center gap-3 rounded-xl bg-white px-5 py-3.5 text-sm font-semibold text-slate-900 shadow-lg transition hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-400 focus:ring-offset-2 focus:ring-offset-[#0b1326] disabled:cursor-not-allowed disabled:opacity-60"
              >
                <svg
                  className="h-5 w-5 shrink-0"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18A10.97 10.97 0 0 0 1 12c0 1.78.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                  />
                </svg>
                <span>
                  {status.phase === 'validating'
                    ? 'Preparing secure sign-in…'
                    : status.phase === 'signing_in'
                      ? 'Signing in with Google…'
                      : 'Continue with Google'}
                </span>
              </button>

              <p className="mt-4 text-center text-xs text-slate-400">
                Your Google sign-in token is encrypted directly in your browser before being handed
                back to IKtunes Desktop on this device.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
