import { describe, expect, it } from 'vitest';
import { WIN_BACK_STEPS } from '@madp/contracts';
import { lintTemplate, render } from './render.js';
import { winBackDraft } from './win-back-drafts.js';

describe('win-back drafts', () => {
  for (const { atDays: days } of WIN_BACK_STEPS) {
    const d = winBackDraft(days);
    it(`day ${days} passes the template checks`, () => {
      expect(d.subject.trim()).not.toBe('');
      expect(lintTemplate('reengagement', d)).toEqual([]);
    });
    it(`day ${days} names no panel and leaves the legal footer to the brand wrapper`, () => {
      const all = `${d.subject}\n${d.bodyHtml}\n${d.bodyText}`;
      expect(all).not.toMatch(/turn2opinion|frequent ?rewards|health ?opinions|FREQUENT RESEARCH/i);
      for (const part of [d.bodyHtml, d.bodyText]) {
        expect(part).toContain('{{unsubscribeUrl}}');
        expect(part).toContain('{{preferencesUrl}}');
      }
    });
    it(`day ${days} renders with no placeholder left over`, () => {
      const r = render(d, { panelName: 'Turn2Opinion', unsubscribeUrl: 'u', preferencesUrl: 'p', profileUrl: 'x', accountUrl: 'a' });
      expect(`${r.subject}${r.html}${r.text}`).not.toMatch(/\{\{|\}\}/);
      expect(r.html).toContain('there');
    });
  }
});
