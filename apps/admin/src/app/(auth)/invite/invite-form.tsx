'use client';

import { useEffect, useState, useTransition } from 'react';
import Link from 'next/link';
import { Check, Eye, EyeOff } from 'lucide-react';
import { acceptInvite, lookInvite } from '../../invite-actions';
import { MadpLoader } from '@/components/madp-logo';
import { btn, input } from '@/components/ui';
import { cn } from '@/lib/cn';

/** Where a new user sets their own password. The token sits after "#" in the address, which no server log keeps. */
export function InviteForm() {
  const [token, setToken] = useState('');
  const [who, setWho] = useState<{ displayName: string; email: string } | null>(null);
  const [bad, setBad] = useState('');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [pending, start] = useTransition();

  useEffect(() => {
    const t = window.location.hash.slice(1);
    setToken(t);
    void lookInvite(t).then((r) => ('error' in r ? setBad(r.error) : setWho(r)));
  }, []);

  if (bad)
    return (
      <div className="w-full max-w-sm space-y-3" role="alert">
        <h1 className="text-xl font-semibold tracking-tight">This link does not work any more</h1>
        <p className="text-sm text-fg-2">{bad}</p>
        <Link href="/login" className={btn.secondary}>
          Go to sign in
        </Link>
      </div>
    );
  if (!who) return <MadpLoader />;

  const long = password.length >= 12;
  const same = !!again && password === again;
  return (
    <form
      className="w-full max-w-sm space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        setError('');
        if (!long) return setError('Use at least 12 characters.');
        if (!same) return setError('The two passwords are not the same.');
        start(async () => {
          const r = await acceptInvite(token, password);
          if (r?.error) setError(r.error);
        });
      }}
    >
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Welcome, {who.displayName}</h1>
        <p className="mt-1 text-sm text-fg-2">
          Set your own password for <b className="break-all text-fg">{who.email}</b>.
        </p>
      </div>
      {/* So a password manager saves it under the right account. */}
      <input type="email" autoComplete="username" value={who.email} readOnly hidden />
      <label className="block space-y-1.5">
        <span className="text-[13px] font-medium">New password</span>
        <span className="relative block">
          <input
            type={show ? 'text' : 'password'}
            autoComplete="new-password"
            className={cn(input, 'pr-12')}
            value={password}
            maxLength={200}
            onChange={(e) => setPassword(e.target.value)}
          />
          <button
            type="button"
            className="absolute inset-y-0 right-0 grid w-11 place-items-center text-fg-3 hover:text-fg"
            aria-label={show ? 'Hide password' : 'Show password'}
            onClick={() => setShow((s) => !s)}
          >
            {show ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
          </button>
        </span>
      </label>
      <label className="block space-y-1.5">
        <span className="text-[13px] font-medium">Type it again</span>
        <input
          type={show ? 'text' : 'password'}
          autoComplete="new-password"
          className={input}
          value={again}
          maxLength={200}
          onChange={(e) => setAgain(e.target.value)}
        />
      </label>
      <ul className="space-y-1 text-[13px]">
        <Rule ok={long}>At least 12 characters</Rule>
        <Rule ok={same}>Both are the same</Rule>
      </ul>
      {error ? (
        <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-[13px] text-danger">
          {error}
        </p>
      ) : null}
      <button disabled={pending} className={cn(btn.primary, 'w-full justify-center')}>
        {pending ? 'Opening MADP…' : 'Set password and open MADP'}
      </button>
    </form>
  );
}

function Rule({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <li className={cn('flex items-center gap-2', ok ? 'text-teal' : 'text-fg-3')}>
      <span className={cn('grid size-4 place-items-center rounded-full border', ok ? 'border-teal' : 'border-border')}>
        {ok ? <Check className="size-3" aria-hidden /> : null}
      </span>
      {children}
    </li>
  );
}
