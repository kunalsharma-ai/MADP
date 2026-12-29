import { describe, expect, it } from 'vitest';
import { LookKey } from '@madp/contracts';
import { LOOKS, lookColors, lookVars, turn } from './look';

describe('colour themes', () => {
  it('has every theme the API accepts, each with four colours', () => {
    expect(['custom', ...LOOKS.map((l) => l.key)].sort()).toEqual([...LookKey.options].sort());
    for (const l of LOOKS) expect(l.colors.every((c) => /^#[0-9a-f]{6}$/.test(c))).toBe(true);
  });
  it('builds a full theme from one colour of your own', () => {
    expect(turn('#ff0000', 120)).toMatch(/^#00[0-9a-f]{2}00$/);
    const c = lookColors({ theme: 'custom', custom: '#ffffff' });
    expect(c.every((x) => /^#[0-9a-f]{6}$/.test(x))).toBe(true);
    expect(c[0]).not.toBe('#ffffff');
  });
  it('sets nothing for the classic look', () => {
    expect(lookVars({ theme: 'classic', custom: null })).toEqual({});
    expect(lookVars({ theme: 'ocean', custom: null })['--v1']).toBe('#0284c7');
  });
});
