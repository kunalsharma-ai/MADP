'use client';

import { useEffect, useState } from 'react';
import { isLostAnswer, reloadAfterLostAnswer } from '@/lib/lost-answer';

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  // A click that got no answer (an old tab after an update, a dropped connection): read the page again, once.
  const lost = isLostAnswer(error);
  const [reloading, setReloading] = useState(lost);
  useEffect(() => {
    if (lost) setReloading(reloadAfterLostAnswer());
  }, [lost]);
  if (reloading)
    return (
      <p role="status" className="mx-auto max-w-lg p-6 text-sm text-fg-2">
        MADP&apos;s answer did not arrive. Reading this page again…
      </p>
    );
  return (
    <div className="mx-auto max-w-lg rounded-xl border border-border bg-surface p-6">
      <h1 className="text-base font-semibold">This screen could not load</h1>
      <p className="mt-1 text-sm text-fg-2">
        {error.message.includes('Not permitted')
          ? 'Your role does not include access to this screen.'
          : lost
            ? 'MADP’s answer to your last click did not arrive. Check your internet connection, then reload the page and check the status before pressing the button again.'
            : 'The MADP API did not respond as expected. Try again; if it keeps failing, check Connectors & sync or the API health endpoint.'}
      </p>
      {error.digest ? <p className="mt-2 font-mono text-xs text-fg-3">Reference {error.digest}</p> : null}
      <button
        onClick={lost ? () => window.location.reload() : reset}
        className="mt-4 rounded-lg border border-border px-3 py-1.5 text-sm"
      >
        Try again
      </button>
    </div>
  );
}
