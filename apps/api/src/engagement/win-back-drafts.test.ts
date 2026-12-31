import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { WIN_BACK_STEPS } from '@madp/contracts';
import { SUPPORT_MAIL_THEMES } from '../support/support-mail-template.js';
import { lintTemplate, render } from './render.js';
import { LEGAL_SLOT, isPlainWinBack, winBackDraft } from './win-back-drafts.js';

const LOGO: Record<string, string> = {
  t2o: '/mailers/t2o/brand/turn2opinion-logo.png',
  mfr: '/mailers/mfr-system/brand/mfr-logo.png',
  mho: '/mailers/mho-patient/brand/mho-logo.png',
};
const PUBLIC = fileURLToPath(new URL('../../../admin/public', import.meta.url));

describe.each(['t2o', 'mfr', 'mho'])('win-back drafts for %s', (panel) => {
  for (const { atDays: days } of WIN_BACK_STEPS) {
    const d = winBackDraft(days, panel);
    it(`day ${days} passes the template checks and has the panel's own logo, colours and pictures`, () => {
      expect(d.subject.trim()).not.toBe('');
      expect(lintTemplate('reengagement', d)).toEqual([]);
      expect(d.bodyHtml).toContain(`src="${LOGO[panel]}"`);
      expect(d.bodyHtml).toContain(SUPPORT_MAIL_THEMES[panel]!.stage);
      expect(d.bodyHtml).not.toContain('#4f46e5');
      const pictures = [...d.bodyHtml.matchAll(/src="([^"]+)"/g)].map((m) => m[1]!);
      expect(pictures).toHaveLength(2);
      for (const p of pictures) expect(existsSync(`${PUBLIC}${p}`), p).toBe(true);
    });
    it(`day ${days} keeps one place for the legal footer, and the links in both parts`, () => {
      expect(d.bodyHtml.split(LEGAL_SLOT)).toHaveLength(2);
      expect(`${d.subject}${d.bodyHtml}${d.bodyText}`).not.toContain('FREQUENT RESEARCH');
      for (const part of [d.bodyHtml, d.bodyText]) {
        expect(part).toContain('{{unsubscribeUrl}}');
        expect(part).toContain('{{preferencesUrl}}');
      }
    });
    it(`day ${days} promises no points and says nothing about health or a segment`, () => {
      expect(`${d.subject} ${d.bodyText}`).not.toMatch(/point|reward|patient|caregiver|condition|your health/i);
    });
    it(`day ${days} renders with no placeholder left over`, () => {
      const r = render(d, { panelName: 'Panel', unsubscribeUrl: 'u', preferencesUrl: 'p', profileUrl: 'x', accountUrl: 'a' });
      expect(`${r.subject}${r.html}${r.text}`).not.toMatch(/\{\{|\}\}/);
      expect(r.html).toContain('there');
    });
  }
});

describe('the old plain design', () => {
  const now = winBackDraft(30, 't2o');
  const lines = now.bodyText.split('\n').filter(Boolean);
  const plain = {
    ...now,
    bodyHtml: `<td style="background:#4f46e5;color:#ffffff;padding:20px 28px;font-size:20px;font-weight:bold">{{panelName}}</td><h1>${lines[0]}</h1><p>${lines[1]}</p><p>${lines[2]}</p><a>Check my profile</a>`,
  };
  it('is recognised only while its words are unchanged', () => {
    expect(isPlainWinBack(30, plain)).toBe(true);
    expect(isPlainWinBack(30, now)).toBe(false);
    expect(isPlainWinBack(30, { ...plain, subject: 'Our own words' })).toBe(false);
    expect(isPlainWinBack(30, { ...plain, bodyHtml: plain.bodyHtml.replace(lines[1]!, 'Our own words') })).toBe(false);
  });
});

it('a panel added later gets its name in place of a logo', () => {
  const d = winBackDraft(60, 'xyz');
  expect(d.bodyHtml).not.toContain('<img');
  expect(lintTemplate('reengagement', d)).toEqual([]);
});
