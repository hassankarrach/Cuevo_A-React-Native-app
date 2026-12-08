import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Envelope, LockSimple } from '@phosphor-icons/react';
import AuthLayout from '../src/AuthLayout';
import { registerAccount, registrationError, resendRegistration, verifyRegistration } from '../../mobile/src/api/registration';

const storageKey = 'cuevo.web.registration';

export default function Signup() {
  const [challenge, setChallenge] = useState(null);
  const [verified, setVerified] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(0);
  const [retryAt, setRetryAt] = useState(0);
  const pending = useRef(false);

  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(storageKey));
      if (saved?.challengeId && saved.email && saved.maskedEmail && Number.isFinite(Date.parse(saved.resendAvailableAt))) setChallenge(saved);
    } catch { /* Registration can continue in memory when storage is unavailable. */ }
    setNow(Date.now());
  }, []);

  const resendAt = challenge ? Math.max(Date.parse(challenge.resendAvailableAt), retryAt) : 0;
  const remaining = Math.max(0, Math.ceil((resendAt - now) / 1000));
  useEffect(() => {
    if (!remaining) return;
    const timer = setTimeout(() => setNow(Date.now()), 1000);
    return () => clearTimeout(timer);
  }, [remaining, now]);

  function remember(value) {
    setChallenge(value);
    setNow(Date.now());
    try {
      if (value) sessionStorage.setItem(storageKey, JSON.stringify(value));
      else sessionStorage.removeItem(storageKey);
    } catch { /* Keep the current registration available in this page. */ }
  }

  async function run(operation) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try { await operation(); }
    catch (cause) {
      setError(registrationError(cause));
      if (cause.retryAfterSeconds) {
        setNow(Date.now());
        setRetryAt(Date.now() + cause.retryAfterSeconds * 1000);
      }
    } finally { pending.current = false; setBusy(false); }
  }

  function submit(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    void run(async () => {
      if (challenge) {
        await verifyRegistration(challenge, String(fields.get('code')));
        remember(null);
        setVerified(true);
      } else {
        remember(await registerAccount(String(fields.get('email')), String(fields.get('password'))));
      }
    });
  }

  return <AuthLayout>
    <h1>{verified ? 'Email verified' : challenge ? 'Verify your email' : 'Sign up'}</h1>
    {verified ? <p>Your account is ready. <Link href="/" className="text-button">Log in</Link></p> : <>
      {challenge && <p>Enter the six-digit code sent to {challenge.maskedEmail}.</p>}
      <form key={challenge?.challengeId || 'register'} onSubmit={submit}>
        {challenge ? <label className="login-field">
          <Envelope weight="fill" size={21} />
          <input name="code" aria-label="Verification code" placeholder="Verification code" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required />
        </label> : <>
          <label className="login-field"><Envelope weight="fill" size={21} />
            <input name="email" aria-label="Email address" placeholder="Email address" type="email" autoComplete="email" required />
          </label>
          <label className="login-field"><LockSimple weight="fill" size={21} />
            <input name="password" aria-label="Password, at least 8 characters" placeholder="Password (at least 8 characters)" type="password" autoComplete="new-password" minLength={8} maxLength={128} required />
          </label>
        </>}
        {error && <p role="alert" className="error">{error}</p>}
        <button className="primary" disabled={busy}>{challenge ? 'Verify email' : 'Create account'}</button>
        {challenge && <button type="button" className="text-button" disabled={busy || remaining > 0} onClick={() => void run(async () => remember(await resendRegistration(challenge)))}>
          {remaining ? `Resend code in ${remaining}s` : 'Resend code'}
        </button>}
        {challenge && <button type="button" className="text-button" disabled={busy} onClick={() => { remember(null); setError(''); setRetryAt(0); }}>Use another email</button>}
      </form>
      <p className="auth-switch">Already have an account? <Link className="text-button" href="/">Log in</Link></p>
    </>}
  </AuthLayout>;
}
