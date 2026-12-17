import { describe, expect, it } from 'vitest';
import { supportTeamName } from './team-name.js';

describe('supportTeamName', () => {
  it('uses the panel signature', () => {
    expect(supportTeamName('Turn2Opinion Support Team', 'Turn2Opinion')).toBe('Turn2Opinion Support Team');
  });
  it('falls back to the brand team name, never a person', () => {
    expect(supportTeamName(null, 'MyFrequentRewards')).toBe('Team MyFrequentRewards Support');
    expect(supportTeamName('  \n ', 'MyHealthOpinions')).toBe('Team MyHealthOpinions Support');
  });
  it('takes the last line of a signature on several lines', () => {
    expect(supportTeamName('Thanks,\n— Team Turn2Opinion  Support\n', 'Turn2Opinion')).toBe(
      'Team Turn2Opinion Support',
    );
  });
});
