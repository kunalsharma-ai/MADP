/** Why SampConnect did not open, in words for the team. Looked up by code, so an address can never put words here. */
export const OPEN_PROBLEMS: Record<string, { title: string; text: string; settings?: boolean }> = {
  connect_closed: {
    title: 'SampConnect is closed',
    text: 'The main switch is off, so nobody can open it: no member and nobody of the team. Switch it on in SampConnect, Settings, “Open or closed”.',
    settings: true,
  },
  connect_not_configured: {
    title: 'SampConnect is not connected yet',
    text: 'Paste the code from SampConnect’s Console in SampConnect, Settings. After that it opens from here.',
    settings: true,
  },
  connect_key: {
    title: 'SampConnect does not accept the saved key',
    text: 'Somebody made a new code in SampConnect’s Console. Paste the newest one in SampConnect, Settings.',
    settings: true,
  },
  connect_address: {
    title: 'There is no SampConnect at the saved address',
    text: 'Paste the code from SampConnect’s Console again in SampConnect, Settings.',
    settings: true,
  },
  connect_timeout: {
    title: 'SampConnect took too long to answer',
    text: 'It is busy or just starting. Please try again in a minute.',
  },
  connect_unreachable: {
    title: 'SampConnect does not answer',
    text: 'Its server is down or is just being updated. Please try again in a few minutes.',
  },
  no_rights: {
    title: 'You have no access to SampConnect',
    text: 'Ask a Super Admin to give you the SampConnect section.',
  },
  other: {
    title: 'SampConnect could not be opened',
    text: 'Something went wrong. Please try again in a minute.',
  },
};
