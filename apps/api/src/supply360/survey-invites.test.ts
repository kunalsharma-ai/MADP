import { describe, expect, it } from 'vitest';
import { DEFAULT_SUPPORT_THEME, type SupportMailBrand } from '../support/support-mail-template.js';
import { isBounce, linkAllowed } from './survey-invites.js';
import { renderSurveyMail } from './survey-mail.js';

const brand = (code: string, name: string): SupportMailBrand => ({
  code,
  name,
  logoUrl: `https://madp.example.invalid/${code}.png`,
  assetOrigin: 'https://madp.example.invalid',
  signature: `Team ${name}`,
  legalFooter: 'Example Pvt Ltd',
  privacyUrl: 'https://panel.example.invalid/privacy',
  siteUrl: 'https://panel.example.invalid',
  supportEmail: 'support@panel.example.invalid',
});
const link = 'https://s360.example.invalid/api/v1/i/acme/tok.en_1?a=1&b=2';

describe('survey mail', () => {
  it.each(['t2o', 'mfr', 'mho', 'later'])('%s: its own look, the survey link and an unsubscribe link, and no promise of points', (code) => {
    for (const kind of ['invitation', 'reminder', 'reinvite'] as const) {
      const m = renderSurveyMail(brand(code, code.toUpperCase()), {
        kind,
        firstName: 'Asha K.',
        link,
        minutes: 12.4,
        closesAt: new Date('2027-01-05T10:00:00Z'),
        unsubscribeUrl: 'https://madp.example.invalid/api/v1/mail/unsubscribe?t=x',
      });
      expect(m.subject).toContain(code.toUpperCase());
      expect(m.html).toContain('https://s360.example.invalid/api/v1/i/acme/tok.en_1?a=1&#38;b=2');
      expect(m.text).toContain(link);
      expect(m.html).toContain('Unsubscribe');
      expect(m.text).toContain('Hi Asha,');
      expect(m.text).toContain('About 12 minutes');
      expect(m.text).toContain('5 January 2027');
      expect(m.text).not.toMatch(/point|reward|earn|health/i);
    }
  });
  it('escapes names and leaves out facts it does not have', () => {
    const m = renderSurveyMail(brand('mfr', 'MFR'), { kind: 'invitation', firstName: '<b>x', link, minutes: null, closesAt: null, unsubscribeUrl: 'https://x.invalid' });
    expect(m.html).not.toContain('<b>x');
    expect(m.text).not.toContain('Time needed');
    expect(DEFAULT_SUPPORT_THEME.logo).toBeNull();
  });
});

describe('links and bounces', () => {
  it('takes only links on the same https origin as the delivery reports address', () => {
    const cb = 'https://s360.example.invalid/api/v1/integrations/madp/acme/1/delivery-events';
    expect(linkAllowed(link, cb, true)).toBe(true);
    for (const bad of ['https://evil.example/i/1', 'http://s360.example.invalid/i/1', 'javascript:alert(1)', 'https://u:p@s360.example.invalid/', 'https://s360.example.invalid.evil.example/', 'nope'])
      expect(linkAllowed(bad, cb, true), bad).toBe(false);
  });
  it('tells a dead mailbox from a mail server problem', () => {
    for (const e of ['550 5.1.1 User unknown', '550 mailbox unavailable', '550-5.2.1 disabled']) expect(isBounce(e), e).toBe(true);
    for (const e of ['ETIMEDOUT', '535 Authentication failed', '550 5.7.1 blocked as spam', null]) expect(isBounce(e)).toBe(false);
  });
});
