import 'server-only';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { SessionUser } from '@madp/contracts';
import { SESSION_COOKIE } from './api';
import { LOOK_COOKIE } from './look';

const cookieOpts = {
  httpOnly: true,
  sameSite: 'strict' as const,
  secure: process.env.NODE_ENV === 'production',
  path: '/',
  // The API decides when a session ends (Sessions & tokens: idle time and longest sign-in, or never). The cookie
  // only has to outlive that, so it is kept for the browser's maximum of 400 days.
  maxAge: 400 * 24 * 60 * 60,
};

/**
 * Starts the browser's session and opens MADP: the account's own look and a short welcome on the first screen.
 * Without `user` the session can only set up two-factor, so it goes there first.
 */
export async function enter(token: string, user: SessionUser | undefined): Promise<never> {
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, cookieOpts);
  if (!user) redirect('/mfa');
  if (user.look) jar.set(LOOK_COOKIE, JSON.stringify(user.look), cookieOpts);
  else jar.delete(LOOK_COOKIE);
  // Read and cleared by the page (components/intro.tsx), so not httpOnly. It holds nothing.
  jar.set('madp_welcome', '1', { ...cookieOpts, httpOnly: false, maxAge: 120 });
  redirect('/');
}
