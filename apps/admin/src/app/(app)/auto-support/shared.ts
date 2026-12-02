/** Labels and colours shared by the automated support screens (server and client). */
export const PANEL_LABEL: Record<string, string> = {
  t2o: 'Turn2Opinion',
  mfr: 'MyFrequentRewards',
  mho: 'MyHealthOpinions',
};

export const STATUS_TONE: Record<string, 'accent' | 'teal' | 'warn' | 'danger' | 'neutral'> = {
  NEW: 'accent',
  AUTO_REPLIED: 'teal',
  AWAITING_MEMBER: 'neutral',
  ESCALATED: 'warn',
  AGENT_REPLIED: 'accent',
  REOPENED: 'danger',
  RESOLVED_AUTO: 'teal',
  RESOLVED_AGENT: 'teal',
  CLOSED: 'neutral',
};

/** RESOLVED_AUTO → "Resolved auto". */
export const words = (s: string | null | undefined) =>
  s
    ? s
        .toLowerCase()
        .replace(/_/g, ' ')
        .replace(/^./, (c) => c.toUpperCase())
    : '—';
