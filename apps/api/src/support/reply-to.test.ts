import { describe, expect, it } from 'vitest';
import { bareAddress, memberReplyTo, resolveReplyTo } from './reply-to.js';

describe('Reply-To of member mails', () => {
  it("defaults to the brand's support address, not the SMTP mailbox in From", () => {
    for (const [code, support] of [
      ['t2o', 'support@turn2opinion.com'],
      ['mfr', 'support@myfrequentrewards.com'],
      ['mho', 'support@myhealthopinions.com'],
    ] as const) {
      const replyTo = resolveReplyTo({
        brandSupportEmail: support,
        mailFrom: `Team ${code} Support <${code}@mail.sampledge.com>`,
      });
      expect(replyTo).toBe(support);
      expect(memberReplyTo({ replyTo, replyDomain: null, mailFrom: `<${code}@mail.sampledge.com>` })).toBe(
        support,
      );
    }
  });

  it('an own Reply-to wins; a bad one is ignored; From is the last fallback', () => {
    expect(
      resolveReplyTo({ own: 'help@turn2opinion.com', brandSupportEmail: 'support@turn2opinion.com' }),
    ).toBe('help@turn2opinion.com');
    expect(resolveReplyTo({ own: 'not an address', brandSupportEmail: 'support@turn2opinion.com' })).toBe(
      'support@turn2opinion.com',
    );
    expect(
      resolveReplyTo({ own: '', brandSupportEmail: null, mailFrom: 'Team X <t2o@mail.sampledge.com>' }),
    ).toBe('t2o@mail.sampledge.com');
    expect(resolveReplyTo({})).toBeNull();
    expect(bareAddress('Team T2O <support@turn2opinion.com>')).toBe('support@turn2opinion.com');
  });

  it('a ticket mail on a panel with a Reply-by-e-mail domain keeps its support+TICKET address', () => {
    const p = {
      replyTo: 'support@turn2opinion.com',
      replyDomain: 'reply.turn2opinion.com',
      mailFrom: 'Team T2O <support@turn2opinion.com>',
    };
    expect(memberReplyTo(p, 'T2O-2026-00001')).toBe('support+T2O-2026-00001@reply.turn2opinion.com');
    // Not a ticket mail: the plain reply-to address.
    expect(memberReplyTo(p)).toBe('support@turn2opinion.com');
    expect(memberReplyTo(undefined)).toBeUndefined();
  });
});
