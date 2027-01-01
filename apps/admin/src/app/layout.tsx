import type { Metadata } from 'next';
import { cookies, headers } from 'next/headers';
import { Look } from '@madp/contracts';
import { GeistSans } from 'geist/font/sans';
import { GeistMono } from 'geist/font/mono';
import { Providers } from '@/components/providers';
import { LOOK_COOKIE, lookVars } from '@/lib/look';
import 'flag-icons/css/flag-icons.min.css';
import './globals.css';
import '@/components/data-table.css';

export const metadata: Metadata = {
  title: { default: 'MADP', template: '%s · MADP' },
  description: 'Master Audience Data Platform — Frequent Research Fieldwork Solutions',
  robots: { index: false, follow: false },
};

/** The colour theme this browser used last, so the page is painted in it from the start. */
function readLook(raw: string | undefined): Look | null {
  try {
    return raw ? Look.parse(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Reading the request makes every page render per request, so each gets the nonce of its own CSP (src/proxy.ts).
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  const look = readLook((await cookies()).get(LOOK_COOKIE)?.value);
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${GeistSans.variable} ${GeistMono.variable}`}
      data-look={look && look.theme !== 'classic' ? look.theme : undefined}
      style={look ? lookVars(look) : undefined}
    >
      <body className="font-sans">
        <Providers nonce={nonce}>{children}</Providers>
      </body>
    </html>
  );
}
