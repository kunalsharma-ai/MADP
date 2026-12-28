/**
 * A button's request that never got MADP's answer: the tab is older than the last MADP update (Next.js no longer knows
 * the button), the front proxy answered with its own page, or the connection dropped. The change may or may not have been
 * made, so the screen reads the live state again instead of guessing. Errors MADP's server reports carry a digest and
 * are not this.
 */
export function isLostAnswer(e: unknown): boolean {
  if (!(e instanceof Error) || (e as { digest?: string }).digest) return false;
  return (
    e.name === 'UnrecognizedActionError' ||
    /server action .* was not found on the server|unexpected response was received from the server|failed to fetch|networkerror|load failed/i.test(
      e.message,
    )
  );
}

export const LOST_ANSWER =
  'MADP’s answer to your last click did not arrive, so this page was read again. Check the status here first: if the change is not there, press the button again.';

const KEY = 'madp:lost-answer';
/** Reload the page once and leave a note for it. False when it was already reloaded in the last 30 seconds. */
export function reloadAfterLostAnswer(now = Date.now()): boolean {
  try {
    const last = Number(sessionStorage.getItem(`${KEY}:at`) ?? 0);
    if (now - last < 30_000) return false;
    sessionStorage.setItem(`${KEY}:at`, String(now));
    sessionStorage.setItem(KEY, '1');
  } catch {
    return false; // storage blocked: never risk a reload loop
  }
  window.location.reload();
  return true;
}

/** The note left by the reload, once. */
export function takeLostAnswer(): boolean {
  try {
    const on = sessionStorage.getItem(KEY) === '1';
    sessionStorage.removeItem(KEY);
    return on;
  } catch {
    return false;
  }
}
