import { describe, expect, it } from 'vitest';
import { wantedState, type CardFacts } from './survey-cards.js';

const now = new Date('2026-12-24T12:00:00Z');
const base: CardFacts = {
  live: true,
  audience: 'all',
  chosen: false,
  event: 'authorized',
  points: 100,
  decision: null,
  panelState: null,
  hasLink: true,
  stopped: false,
  until: new Date('2026-12-30T12:00:00Z'),
};
const want = (x: Partial<CardFacts>) => wantedState({ ...base, ...x }, now);

describe('what the panel shows for a Supply360 survey', () => {
  it('shows nothing while the project is off, or the member is not chosen', () => {
    expect(want({ live: false })).toBeNull();
    expect(want({ audience: 'chosen' })).toBeNull();
    expect(want({ audience: 'chosen', chosen: true })).toBe('open');
    expect(want({ hasLink: false })).toBeNull();
    expect(want({ live: false, event: 'complete' })).toBeNull();
  });
  it('on hold or closed: open cards go, finished members keep theirs and their points', () => {
    expect(want({ stopped: true })).toBeNull();
    expect(want({ stopped: true, panelState: 'open' })).toBe('withdrawn');
    expect(want({ stopped: true, panelState: 'withdrawn' })).toBeNull();
    expect(want({ panelState: 'withdrawn', event: 'click' })).toBe('started');
    expect(want({ stopped: true, event: 'complete', panelState: 'withdrawn' })).toBe('review');
    expect(want({ stopped: true, event: 'complete', decision: 'approved', panelState: 'review' })).toBe('complete');
  });
  it('follows the member: open, started, and gone once closed, released or switched off', () => {
    expect(want({})).toBe('open');
    for (const event of ['click', 'start', 'partial', 'technical_error']) expect(want({ event })).toBe('started');
    expect(want({ until: now, panelState: 'open' })).toBe('withdrawn');
    expect(want({ until: null, panelState: 'started' })).toBe('withdrawn');
    expect(want({ live: false, panelState: 'open' })).toBe('withdrawn');
    expect(want({ live: false, panelState: 'withdrawn' })).toBeNull();
  });
  it('a complete waits for the points decision; the other outcomes end at once', () => {
    expect(want({ event: 'complete' })).toBe('review');
    expect(want({ event: 'complete', points: 0 })).toBe('complete');
    expect(want({ event: 'complete', decision: 'approved' })).toBe('complete');
    expect(want({ event: 'complete', decision: 'approved', live: false })).toBe('complete');
    expect(want({ event: 'complete', decision: 'rejected', panelState: 'review' })).toBe('rejected');
    expect(want({ event: 'quota_full' })).toBe('overquota');
    for (const event of ['terminate', 'quality_fail', 'duplicate', 'security_reject']) expect(want({ event })).toBe('terminate');
    // Switched off after the card was shown: how it ended still reaches the panel.
    expect(want({ event: 'complete', live: false, panelState: 'started' })).toBe('review');
  });
});
