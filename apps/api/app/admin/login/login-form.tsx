'use client';

import { useState } from 'react';

import { useSubmit } from '@/components/admin/use-submit';

import { sendCode, signIn, type LoginState } from '../actions';

export function LoginForm() {
  const first = useSubmit<LoginState>(sendCode, { step: 'email', email: '' });
  // "Use another address" goes back to the first form; a new code moves on again.
  const [backAt, setBackAt] = useState<LoginState | null>(null);

  if (first.state.step === 'code' && first.state !== backAt) {
    return <CodeForm email={first.state.email} onBack={() => setBackAt(first.state)} />;
  }
  return (
    <form onSubmit={first.onSubmit}>
      <label className="field">
        <span>Admin email</span>
        <input name="email" type="email" autoComplete="email" defaultValue={first.state.email} required autoFocus />
      </label>
      {first.state.error && (
        <p className="wrong" role="alert">
          {first.state.error}
        </p>
      )}
      <button className="btn primary" disabled={first.pending}>
        {first.pending ? 'Sending…' : 'Send me a code'}
      </button>
    </form>
  );
}

function CodeForm({ email, onBack }: { email: string; onBack: () => void }) {
  const { state, onSubmit, pending } = useSubmit<LoginState>(signIn, { step: 'code', email });
  return (
    <form onSubmit={onSubmit}>
      <p>
        If <b>{email}</b> is an admin, a 6-digit code is on its way. It works for 10 minutes.
      </p>
      <small>No email after a minute? Look in the spam folder, and check that this is the address in ADMIN_EMAILS.</small>
      <input type="hidden" name="email" value={email} />
      <label className="field">
        <span>Code</span>
        <input name="code" className="code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} required autoFocus />
      </label>
      {state.error && (
        <p className="wrong" role="alert">
          {state.error}
        </p>
      )}
      <button className="btn primary" disabled={pending}>
        {pending ? 'Checking…' : 'Sign in'}
      </button>
      <button type="button" className="linkish" onClick={onBack}>
        Use another address or send a new code
      </button>
    </form>
  );
}
