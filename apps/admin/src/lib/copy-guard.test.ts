import { describe, expect, it } from 'vitest';
import { COPYABLE, copyAllowed, copyScreen } from './copy-guard';

/** Stand-in for a DOM element: matches the copyable selector or not. */
const el = (copyable: boolean) => ({ closest: (s: string) => (s === COPYABLE && copyable ? {} : null) });

describe('copyAllowed', () => {
  it('blocks page content and allows typing fields and marked parts', () => {
    expect(copyAllowed(el(false))).toBe(false);
    expect(copyAllowed(el(true))).toBe(true);
  });
  it('asks the parent of a text node, and blocks when there is nothing to ask', () => {
    expect(copyAllowed({ parentElement: el(true) })).toBe(true);
    expect(copyAllowed({ parentElement: el(false) })).toBe(false);
    expect(copyAllowed(null)).toBe(false);
  });
});

describe('copyScreen', () => {
  it('leaves copying on for tickets and connections, sub-pages included', () => {
    for (const p of [
      '/tickets',
      '/tickets/abc',
      '/auto-support/abc',
      '/panel-connections',
      '/connectors',
      '/networks',
    ])
      expect(copyScreen(p)).toBe(true);
  });
  it('keeps the block on data screens and on look-alike addresses', () => {
    for (const p of ['/', '/members', '/members/abc', '/panellists', '/audience/duplicates', '/ticketsx'])
      expect(copyScreen(p)).toBe(false);
  });
});
