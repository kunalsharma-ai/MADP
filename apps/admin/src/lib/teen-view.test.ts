import { describe, expect, it } from 'vitest';
import { guardianLine, teenName } from './teen-view';

describe('Teen Panel text', () => {
  it('keeps the MFR shape as before', () => {
    expect(guardianLine({ relation: 'step_parent', email: 'a***@x.com' })).toBe('step parent · a***@x.com');
  });
  it("doesn't crash on T2O's guardian without a relation", () => {
    expect(guardianLine({ relation: null, email: 'p***@x.com' })).toBe('guardian · p***@x.com');
    expect(guardianLine({ email: '' })).toBe('guardian');
  });
  it('shows a dash without a guardian', () => {
    expect(guardianLine(null)).toBe('—');
    expect(guardianLine(undefined)).toBe('—');
  });
  it('names a teen with no name neutrally', () => {
    expect(teenName('')).toBe('Teen member');
    expect(teenName(null)).toBe('Teen member');
    expect(teenName('Asha K.')).toBe('Asha K.');
  });
});
