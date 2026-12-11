import { describe, expect, it } from 'vitest';
import { GuardianReminderRules } from '@madp/contracts';
import { planReminders, summarise, usableEmail, type PanelRegistration } from './guardian-reminders.js';
import { renderGuardianMail, teenFirst } from './guardian-reminder-mail.js';

const DAY = 86_400_000;
const now = new Date('2026-12-11T06:00:00Z');
const rules = GuardianReminderRules.parse({
  guardianPageUrl: 'https://www.turn2opinion.com/parent-consent/?user={id}',
});
const reg = (id: string, days: number, extra: Partial<PanelRegistration> = {}): PanelRegistration => ({
  id,
  reference: `T2O-TN-${id}`,
  status: 'pending_guardian_approval',
  teen: 'Kuldip S.',
  guardian: { relation: 'father', email: `parent.${id}@example.invalid` },
  daysWaiting: days,
  actions: [],
  ...extra,
});
const plan = (items: PanelRegistration[], o: Partial<Parameters<typeof planReminders>[0]> = {}) =>
  planReminders({ items, rules, sent: new Map(), stopped: () => false, now, manual: false, ...o });

describe('guardian reminder rules', () => {
  it('first reminder after 3 days, never before, never after the waiting limit', () => {
    const [a, b, c] = plan([reg('a', 2), reg('b', 3), reg('c', 61)]);
    expect(a!.skip).toBe('too_soon');
    expect(b).toMatchObject({ step: 1, via: 'mail', skip: null, teen: 'Kuldip' });
    expect(c!.skip).toBe('too_old');
  });

  it('second reminder 4 days after the first (day 7), then stop', () => {
    const sent = new Map([
      ['a', { step1At: new Date(now.getTime() - 3 * DAY) }],
      ['b', { step1At: new Date(now.getTime() - 4 * DAY) }],
      ['c', { step1At: new Date(now.getTime() - 9 * DAY), step2At: new Date(now.getTime() - 5 * DAY) }],
    ]);
    const [a, b, c] = plan([reg('a', 6), reg('b', 7), reg('c', 12)], { sent });
    expect(a!.skip).toBe('too_soon');
    expect(b).toMatchObject({ step: 2 });
    expect(c!.skip).toBe('done');
  });

  it('only the steps in the rules; masked or missing e-mails, stopped guardians and siblings are left out', () => {
    const rows = plan(
      [
        reg('a', 5, { status: 'pending_consent' }),
        reg('b', 5, { status: 'active' }),
        reg('c', 5, { guardian: { relation: 'mother', email: 'pa•••@gmail.com' } }),
        reg('d', 5, { guardian: { relation: 'mother', email: 'stop@example.invalid' } }),
        reg('e', 5, { guardian: { relation: 'mother', email: 'same@example.invalid' } }),
        reg('f', 5, { guardian: { relation: 'mother', email: 'SAME@example.invalid' } }),
      ],
      { stopped: (e) => e === 'stop@example.invalid' },
    );
    expect(rows.map((r) => r.skip)).toEqual([
      'stage_off',
      'not_waiting',
      'no_email',
      'stopped',
      null,
      'same_guardian',
    ]);
  });

  it('one guardian with several registrations is reminded as one person, across runs', () => {
    const g = { relation: 'mother', email: 'twice@example.invalid' };
    const items = [reg('new', 4, { guardian: g }), reg('old', 5, { guardian: g })];
    // run 1: one mail for the guardian
    expect(plan(items).map((r) => r.step ?? r.skip)).toEqual([1, 'same_guardian']);
    // the next hourly run: "old" got nothing yet, but its guardian did, so no second mail
    const sent = new Map([['new', { step1At: new Date(now.getTime() - 1 * 3_600_000) }]]);
    expect(plan(items, { sent }).map((r) => r.skip)).toEqual(['too_soon', 'too_soon']);
    // also when the earlier registration is no longer in the list (known by address only)
    const byAddress = () => ({ step1At: new Date(now.getTime() - 3_600_000) });
    expect(plan([reg('old', 5, { guardian: g })], { guardianSent: byAddress })[0]!.skip).toBe('too_soon');
    // 4 days later: one second reminder for the guardian, then done for every registration
    const later = new Map([['new', { step1At: new Date(now.getTime() - 4 * DAY) }]]);
    expect(plan(items, { sent: later }).map((r) => r.step ?? r.skip)).toEqual([2, 'same_guardian']);
    const done = new Map([
      ['new', { step1At: new Date(now.getTime() - 8 * DAY), step2At: new Date(now.getTime() - DAY) }],
    ]);
    expect(plan(items, { sent: done }).map((r) => r.skip)).toEqual(['done', 'done']);
  });

  it('uses the panel remind action where the panel offers it, and needs a guardian page otherwise', () => {
    const noPage = GuardianReminderRules.parse({});
    const [a, b] = planReminders({
      items: [reg('a', 4, { actions: ['remind', 'cancel'] }), reg('b', 4)],
      rules: noPage,
      sent: new Map(),
      stopped: () => false,
      now,
      manual: false,
    });
    expect(a).toMatchObject({ step: 1, via: 'panel' });
    expect(b!.skip).toBe('no_way');
  });

  it('caps one run, and "Remind guardian now" ignores the day rules but keeps a 2-day gap', () => {
    const many = Array.from({ length: 60 }, (_, i) => reg(`r${i}`, 10));
    const s = summarise(plan(many), true, false);
    expect(s.send.step1).toBe(50);
    expect(s.skipped.limit).toBe(10);
    const sent = new Map([['b', { step1At: new Date(now.getTime() - 1 * DAY) }]]);
    const [a, b] = plan([reg('a', 0), reg('b', 1)], { manual: true, sent });
    expect(a).toMatchObject({ step: 1 });
    expect(b!.skip).toBe('gap');
  });

  it('the summary never carries the full address', () => {
    const s = summarise(plan([reg('a', 5)]), true, false);
    expect(JSON.stringify(s)).not.toContain('parent.a@example.invalid');
    expect(s.rows[0]!.guardianMasked).toMatch(/\*/);
  });

  it('rules: the second reminder comes at least 2 days after the first; the page link needs {id}', () => {
    expect(GuardianReminderRules.safeParse({ firstAfterDays: 5, secondAfterDays: 6 }).success).toBe(false);
    expect(GuardianReminderRules.safeParse({ guardianPageUrl: 'https://x.example/a' }).success).toBe(false);
    expect(GuardianReminderRules.safeParse({ guardianPageUrl: 'http://x.example/{id}' }).success).toBe(false);
    expect(usableEmail(' Mum@Example.com ')).toBe('mum@example.com');
    expect(teenFirst('Kuldip S.')).toBe('Kuldip');
    expect(teenFirst('<b>')).toBe('');
  });
});

describe('guardian reminder mail', () => {
  const brand = {
    code: 't2o',
    name: 'Turn2Opinion',
    logoUrl: 'https://madp.example/mailers/t2o/brand/turn2opinion-logo.png',
    assetOrigin: 'https://madp.example',
    signature: 'Team Turn2Opinion Support',
    legalFooter: 'FREQUENT RESEARCH FIELDWORK SOLUTIONS PRIVATE LIMITED',
    privacyUrl: 'https://www.turn2opinion.com/privacy/',
    siteUrl: 'https://www.turn2opinion.com',
    supportEmail: 'support@turn2opinion.com',
  };
  it('is branded, polite, links the panel page and the stop link, and names the teen by first name only', () => {
    for (const step of [1, 2] as const) {
      const m = renderGuardianMail(brand, {
        step,
        teenFirstName: 'Kuldip',
        relation: 'father',
        pageUrl: 'https://www.turn2opinion.com/parent-consent/?user=abc',
        stopUrl: 'https://madp.example/api/v1/mail/guardian-stop?t=x',
        reference: 'T2O-TN-E5FFF6',
      });
      expect(m.subject).toContain('Kuldip');
      expect(m.html).toContain('/mailers/t2o/heroes/07-parent-consent.png');
      expect(m.html).toContain('https://www.turn2opinion.com/parent-consent/?user=abc');
      expect(m.html).toContain('guardian-stop?t=x');
      expect(m.text).toContain('Email me a new link');
      expect(m.text).toContain(step === 2 ? 'last reminder' : 'at most one more reminder');
      expect(m.html).toContain('FREQUENT RESEARCH');
    }
  });
});
