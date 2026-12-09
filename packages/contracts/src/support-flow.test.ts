import { describe, expect, it } from 'vitest';
import { unfilledMessage, unfilledPlaceholders } from './support-flow.js';

describe('unfilledPlaceholders', () => {
  it('finds single and double bracket placeholders', () => {
    expect(unfilledPlaceholders('Hi {oswald},\n\nThanks.\n{{signature}}')).toEqual([
      '{oswald}',
      '{{signature}}',
    ]);
    expect(unfilledPlaceholders('Hi {name}, and {name} again')).toEqual(['{name}']);
    expect(unfilledPlaceholders('Hi { member first name }')).toEqual(['{ member first name }']);
    expect(unfilledPlaceholders('Broken {{member_first_name tag')).toEqual(['{{']);
  });
  it('lets normal replies through', () => {
    expect(unfilledPlaceholders('Hi Asha, your points are credited. Team MHO')).toEqual([]);
    expect(unfilledPlaceholders('Smile :) {} and { } are fine, so is {1} and {}')).toEqual([]);
    expect(unfilledPlaceholders('')).toEqual([]);
  });
  it('explains what to fix', () => {
    expect(unfilledMessage(['{oswald}'])).toContain('{oswald}');
    expect(unfilledMessage(['{a}', '{b}', '{c}', '{d}'])).toContain('and more');
  });
});
