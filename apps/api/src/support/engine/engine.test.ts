import { describe, expect, it } from 'vitest';
import { normalise, levenshtein, sortSynonyms } from './normalise.js';
import { categoryKey, detectIntent, type Bank } from './detect-intent.js';
import { evaluateRules, type EngineRule } from './evaluate-rules.js';
import { placeholders, renderTemplate, TemplateError, parseTemplate } from './template.js';
import {
  automationAllowed,
  automationBlocker,
  indexSwitches,
  approvalRequired,
  activeIncident,
  type SwitchRow,
} from './automation.js';
import { buildContext, knownFields, ruleContext, SAMPLE_SNAPSHOT, RULE_FIELDS } from './context.js';
import { maskText } from './mask.js';
import { addWorkingHours, ticketNumber } from './hours.js';
import {
  BANK_INTENTS,
  BANK_KEYWORDS,
  BANK_RULES,
  BANK_SENSITIVE,
  BANK_SYNONYMS,
  BANK_TEMPLATES,
  templateBody,
} from '../bank/default-bank.js';
import fixtures from './rules.fixtures.json' with { type: 'json' };

const synonyms = sortSynonyms(BANK_SYNONYMS.map(([word, mapsTo]) => ({ word, mapsTo })));
function bankFor(panel: string): Bank {
  const intents = BANK_INTENTS.filter((i) => i.panelScope.includes(panel));
  const codes = new Set(intents.map((i) => i.code));
  const keywordsByIntent = new Map<string, { keyword: string; weight: number }[]>();
  for (const [code, keyword, weight] of BANK_KEYWORDS) {
    if (!codes.has(code)) continue;
    keywordsByIntent.set(code, [...(keywordsByIntent.get(code) ?? []), { keyword, weight }]);
  }
  return {
    synonyms,
    sensitiveWords: BANK_SENSITIVE.map(([w]) => w),
    categoryMap: new Map(intents.map((i) => [categoryKey(i.category, i.subCategory), i.code])),
    keywordsByIntent,
    topIntents: ['R2', 'R1', 'S3', 'A1', 'S4'],
  };
}

describe('normalise', () => {
  it('lower-cases, drops punctuation, keeps Hindi letters and maps synonyms longest first', () => {
    expect(normalise('Mera Amazon Card NAHI MILA!!', synonyms)).toBe('mera voucher not received');
    expect(normalise('पॉइंट्स नहीं मिले', [])).toBe('पॉइंट्स नहीं मिले');
    expect(normalise("I didn't get my pionts", synonyms)).toBe('i not received my points');
  });
  it('levenshtein', () => {
    expect(levenshtein('pionts', 'points')).toBe(2);
    expect(levenshtein('voucher', 'voucher')).toBe(0);
    expect(levenshtein('abc', 'xyzxyz', 2)).toBe(3);
  });
});

describe('detectIntent', () => {
  const bank = bankFor('t2o');
  it('maps category and sub-category straight to an intent', () => {
    const d = detectIntent(
      { category: 'Rewards', subCategory: 'I redeemed but didn’t get my reward', message: '' },
      bank,
    );
    expect(d).toMatchObject({ result: 'MATCH', intent: 'R1', via: 'category' });
  });
  it('scores keywords for Other, with misspellings and Hinglish', () => {
    expect(
      detectIntent(
        { category: 'Something else', message: 'my amazon gift card nahi mila after redeem' },
        bank,
      ),
    ).toMatchObject({ result: 'MATCH', intent: 'R1' });
    expect(
      detectIntent({ category: 'Other', message: 'pionts not creditted for completed survey' }, bank),
    ).toMatchObject({ result: 'MATCH', intent: 'R2' });
  });
  it('asks the member when unsure, and logs nothing-matched as NONE', () => {
    const d = detectIntent({ category: 'Other', message: 'the link shows an error' }, bank);
    expect(d.result).toBe('CLARIFY');
    expect(detectIntent({ category: 'Other', message: 'hello there' }, bank).result).toBe('NONE');
  });
  it('sensitive words override everything, before synonyms', () => {
    expect(
      detectIntent(
        {
          category: 'Rewards',
          subCategory: 'I redeemed but didn’t get my reward',
          message: 'I will go to consumer court',
        },
        bank,
      ).result,
    ).toBe('SENSITIVE');
    expect(
      detectIntent({ category: 'Points', message: 'I had a side effect after the survey' }, bank).result,
    ).toBe('SENSITIVE');
  });
  it('only uses intents of the panel (H1 is MHO only)', () => {
    expect(bankFor('t2o').keywordsByIntent.has('H1')).toBe(false);
    expect(bankFor('mho').keywordsByIntent.has('H1')).toBe(true);
  });
});

describe('evaluateRules', () => {
  const rules: EngineRule[] = [
    {
      id: 'X-1',
      priority: 1,
      conditions: [{ field: 'a', op: 'bogus' as never, value: 1 }],
      actionCode: null,
      templateKey: 'T',
      failTemplateKey: 'F',
      nextStatus: 'AUTO_REPLIED',
    },
    {
      id: 'X-2',
      priority: 2,
      conditions: [{ field: 'n', op: '>', value: '$m' }],
      actionCode: null,
      templateKey: 'T2',
      failTemplateKey: 'F',
      nextStatus: 'AUTO_REPLIED',
    },
    {
      id: 'X-3',
      priority: 3,
      conditions: [],
      actionCode: null,
      templateKey: 'T3',
      failTemplateKey: 'F',
      nextStatus: 'AUTO_REPLIED',
    },
  ];
  it('skips a broken rule, compares with another field, keeps a trace', () => {
    const r = evaluateRules(rules, { n: 1, m: 2 });
    expect(r.rule?.id).toBe('X-3');
    expect(r.trace[0]?.error).toMatch(/Unknown operator/);
    expect(r.trace[1]?.failed).toMatchObject({ field: 'n', actual: 1 });
  });
  it('days_since', () => {
    const now = Date.parse('2026-12-02T00:00:00Z');
    const r = evaluateRules(
      [
        {
          id: 'D-1',
          priority: 1,
          conditions: [{ field: 'd', op: 'days_since >', value: 5 }],
          actionCode: null,
          templateKey: 'T',
          failTemplateKey: 'F',
          nextStatus: 'AUTO_REPLIED',
        },
      ],
      { d: '2026-11-20' },
      now,
    );
    expect(r.rule?.id).toBe('D-1');
  });
});

describe('rule fixtures (3 or more cases per rule, spec 17.3)', () => {
  const now = Date.parse('2026-12-02T12:00:00Z');
  const byIntent = new Map<string, EngineRule[]>();
  for (const r of BANK_RULES) {
    const list = byIntent.get(r.intentCode) ?? [];
    list.push({
      ...r,
      failTemplateKey: r.failTemplateKey ?? 'TPL-ESCALATED',
      nextStatus: r.nextStatus ?? 'AUTO_REPLIED',
    });
    byIntent.set(r.intentCode, list);
  }
  for (const l of byIntent.values()) l.sort((a, b) => a.priority - b.priority);
  for (const f of fixtures as {
    name: string;
    intent: string;
    snapshot: Record<string, unknown>;
    text?: string;
    expectRule: string;
    expectTemplate: string;
  }[]) {
    it(`${f.intent}: ${f.name}`, () => {
      const snap = { ...SAMPLE_SNAPSHOT, ...f.snapshot } as typeof SAMPLE_SNAPSHOT;
      const ctx = ruleContext(snap, {
        category: 'x',
        subCategory: null,
        surveyRef: null,
        redemptionRef: null,
        reopenedCount: 0,
        notSolvedCount: 0,
        tags: [],
        text: f.text ?? '',
      });
      const { rule } = evaluateRules(byIntent.get(f.intent)!, ctx, now);
      expect(rule?.id).toBe(f.expectRule);
      expect(rule?.templateKey).toBe(f.expectTemplate);
    });
  }
  it('every bank rule is covered by at least one fixture', () => {
    const covered = new Set((fixtures as { expectRule: string }[]).map((f) => f.expectRule));
    const missing = BANK_RULES.map((r) => r.id).filter((id) => !covered.has(id));
    expect(missing).toEqual([]);
  });
});

describe('templates', () => {
  const ctx = buildContext(SAMPLE_SNAPSHOT, {
    ticketNo: 'T2O-2612-00001',
    firstName: 'Priya',
    panelName: 'Turn2Opinion',
    signature: 'Team Turn2Opinion Support',
    supportHours: 'Mon–Sat, 10:00–19:00 IST',
    slaHours: 24,
    redeemLink: 'https://www.example.invalid/redeem',
    profileLink: 'https://www.example.invalid/profile',
    privacyLink: 'https://www.example.invalid/privacy',
    creditedPoints: 150,
    incidentMessage: 'We know some vouchers are running late today.',
  });
  it('strict mode refuses missing or blank fields', () => {
    expect(() => renderTemplate({ subject: 'x', body: 'Hi {{nope}}' }, ctx)).toThrow(TemplateError);
    expect(() => renderTemplate({ subject: 'x', body: 'Hi {{survey}}' }, ctx)).toThrow(TemplateError);
    const blank = buildContext(null, {
      ticketNo: 'x',
      firstName: null,
      panelName: 'P',
      signature: 's',
      supportHours: 'h',
      slaHours: 1,
      redeemLink: null,
      profileLink: null,
      privacyLink: null,
    });
    expect(() => renderTemplate({ subject: 'x', body: '{{redemption.method}}' }, blank)).toThrow(/no value/);
    expect(() => parseTemplate('{{#if x}} open')).toThrow(/not closed/);
  });
  it('every bank template parses, uses known fields only, and renders for the sample member in both versions', () => {
    const known = new Set(knownFields());
    for (const key of Object.keys(BANK_TEMPLATES)) {
      for (const v of [1, 2] as const) {
        const t = templateBody(key, v);
        for (const p of [...placeholders(t.subject), ...placeholders(t.body)])
          expect(known, `${key} uses ${p}`).toContain(p);
        const out = renderTemplate(t, ctx);
        expect(out.body).toMatch(/^Hi Priya,/);
        expect(out.body).toContain('Team Turn2Opinion Support');
        expect(out.body).not.toMatch(/\{\{|\}\}|undefined|null|system|automated|bot\b|ticket generated/i);
      }
    }
  });
  it('the two versions differ', () => {
    expect(templateBody('TPL-R1-SENT-RESENT', 1).body).not.toBe(templateBody('TPL-R1-SENT-RESENT', 2).body);
  });
  it('#if / #unless / else', () => {
    expect(
      renderTemplate(
        { subject: 's', body: '{{#if consolation}}yes{{else}}no{{/if}}-{{#unless fraud}}ok{{/unless}}' },
        { consolation: false, fraud: false },
      ).body,
    ).toBe('no-ok');
  });
  it('every rule field the bank uses is a known rule field, every template key exists', () => {
    const fields = new Set<string>(RULE_FIELDS);
    for (const r of BANK_RULES) {
      for (const c of r.conditions) expect(fields, `${r.id} ${c.field}`).toContain(c.field);
      expect(BANK_TEMPLATES[r.templateKey], r.templateKey).toBeDefined();
    }
  });
});

describe('masking', () => {
  it('masks e-mails and phone numbers but not dates, ids or ticket numbers', () => {
    expect(maskText('mail kunal.test@example.com or +91 98765 43210')).toBe(
      'mail k****@example.com or ******10',
    );
    expect(maskText('survey S-55120 on 2026-11-28, ticket T2O-2612-00451')).toBe(
      'survey S-55120 on 2026-11-28, ticket T2O-2612-00451',
    );
    expect(maskText('k****@gmail.com')).toBe('k****@gmail.com');
  });
});

describe('automation switches (spec 15)', () => {
  const row = (o: Partial<SwitchRow>): SwitchRow => ({
    scope: 'global',
    panel: '',
    intentCode: '',
    enabled: true,
    pausedUntil: null,
    ackWhenOff: true,
    requireApproval: false,
    incidentMessage: null,
    incidentUntil: null,
    ...o,
  });
  const t = { panel: 't2o', intentCode: 'R1', automationMode: 'AUTO', lockedUntil: null };
  it('all ON by default, each switch stops exactly its tickets', () => {
    expect(automationAllowed(t, indexSwitches([]))).toBe(true);
    expect(automationBlocker(t, indexSwitches([row({ enabled: false })]))).toBe('global');
    const panelOff = indexSwitches([row({ scope: 'panel', panel: 'mfr', enabled: false })]);
    expect(automationAllowed(t, panelOff)).toBe(true);
    expect(automationAllowed({ ...t, panel: 'mfr' }, panelOff)).toBe(false);
    const intentOff = indexSwitches([row({ scope: 'intent', intentCode: 'R1', enabled: false })]);
    expect(automationBlocker(t, intentOff)).toBe('intent');
    expect(automationAllowed({ ...t, intentCode: 'R2' }, intentOff)).toBe(true);
    expect(automationBlocker({ ...t, automationMode: 'HUMAN' }, indexSwitches([]))).toBe('ticket');
    expect(automationBlocker({ ...t, lockedUntil: new Date(Date.now() + 60_000) }, indexSwitches([]))).toBe(
      'locked',
    );
  });
  it('a timed pause switches itself back on', () => {
    const past = indexSwitches([row({ enabled: false, pausedUntil: new Date(Date.now() - 1000) })]);
    const future = indexSwitches([row({ enabled: false, pausedUntil: new Date(Date.now() + 60_000) })]);
    expect(automationAllowed(t, past)).toBe(true);
    expect(automationAllowed(t, future)).toBe(false);
  });
  it('approval mode and incident messages', () => {
    const s = indexSwitches([
      row({
        scope: 'intent',
        panel: 't2o',
        intentCode: 'R1',
        requireApproval: true,
        incidentMessage: 'Vouchers late',
        incidentUntil: new Date(Date.now() + 60_000),
      }),
    ]);
    expect(approvalRequired(t, s)).toBe(true);
    expect(approvalRequired({ ...t, intentCode: 'R2' }, s)).toBe(false);
    expect(activeIncident('t2o', 'R1', s)).toBe('Vouchers late');
    expect(activeIncident('mfr', 'R1', s)).toBeNull();
  });
});

describe('working hours and ticket numbers', () => {
  it('skips nights, Sundays and holidays (IST)', () => {
    // Saturday 2026-12-05 18:00 IST = 12:30 UTC; 2 working hours -> 1 h Saturday, then Monday 10:00 + 1 h = 11:00 IST.
    const due = addWorkingHours(new Date('2026-12-05T12:30:00Z'), 2);
    expect(due.toISOString()).toBe('2026-12-07T05:30:00.000Z');
    const dueHoliday = addWorkingHours(new Date('2026-12-05T12:30:00Z'), 2, undefined, ['2026-12-07']);
    expect(dueHoliday.toISOString()).toBe('2026-12-08T05:30:00.000Z');
  });
  it('ticket number', () => {
    expect(ticketNumber('t2o', 451, new Date('2026-12-02T10:00:00Z'))).toBe('T2O-2612-00451');
  });
});
