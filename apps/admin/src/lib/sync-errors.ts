/** A panel error in plain words, with what to do about it. */
export function explain(
  error: string | null | undefined,
): { text: string; fix?: { label: string; href: string } } | null {
  if (!error) return null;
  const e = error.toLowerCase();
  const settings = { label: 'Open panel connections', href: '/panel-connections' };
  if (/401|403|unauthori|forbidden|token|credential/.test(e))
    return {
      text: 'The panel did not accept MADP’s access key. It may have expired or been changed.',
      fix: settings,
    };
  if (/timeout|timed out|etimedout/.test(e))
    return { text: 'The panel took too long to answer. MADP will try again on the next sync.' };
  if (/econnrefused|enotfound|fetch failed|network|getaddrinfo|socket/.test(e))
    return {
      text: 'MADP could not reach the panel’s website. Check the address, or whether the site is up.',
      fix: settings,
    };
  if (/not.?supported|not available|404|changes feed/.test(e))
    return {
      text: 'This panel does not offer the “what changed” feed yet, so only full imports work for now.',
    };
  if (/busy|already running|409/.test(e))
    return { text: 'Another sync or import for this panel was still running.' };
  return { text: error };
}
