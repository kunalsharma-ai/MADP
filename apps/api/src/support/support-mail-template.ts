/**
 * The branded support e-mail a member gets from their own panel (Kunal, 9 Dec 2026): the panel's logo, the support
 * team's words, the ticket number, the signature, the company's legal footer and the panel's privacy link. Used for
 * replies on MADP's own support tickets, for the Ticket desk's reply and "solved" mails on panel tickets, and for the
 * test mail in Support settings.
 *
 * Every value is filled here from fixed text or the brand's settings, never from a template the team can edit, so a
 * mail can't go out with a {placeholder} left in. `assertFilled` checks that once more before a mail is queued.
 */
export interface SupportMailBrand {
  /** T2O, MFR, MHO: the panel's display name. */
  name: string;
  /** Absolute address of the logo, or null (then the name is shown in its place). */
  logoUrl: string | null;
  /** "Team Turn2Opinion Support" or what Support settings say. */
  signature: string;
  legalFooter: string | null;
  privacyUrl: string | null;
  /** Where the member sees their tickets (the panel's site). */
  siteUrl: string | null;
}

export type SupportMailKind = 'reply' | 'resolved';

export interface SupportMailInput {
  kind: SupportMailKind;
  ticketNo: string;
  /** The member's first name, or empty. */
  firstName?: string | null;
  /** The team's words (reply) or an optional closing note (resolved). Plain text. */
  message?: string | null;
  /** The message already holds its own greeting and signature (automatic and ready replies do). */
  messageIsComplete?: boolean;
}

const esc = (x: string) => x.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const paras = (text: string) =>
  text
    .trim()
    .split(/\n{2,}/)
    .map(
      (p) =>
        `<p style="margin:0 0 14px;font:15px/1.6 Arial,Helvetica,sans-serif;color:#1f2937">${esc(p).replace(/\n/g, '<br>')}</p>`,
    )
    .join('');

export function supportMailSubject(brand: SupportMailBrand, m: Pick<SupportMailInput, 'kind' | 'ticketNo'>) {
  return m.kind === 'resolved'
    ? `Your ${brand.name} support ticket is solved [${m.ticketNo}]`
    : `A reply from ${brand.name} support [${m.ticketNo}]`;
}

export function renderSupportMail(brand: SupportMailBrand, m: SupportMailInput) {
  const first = (m.firstName ?? '').trim().split(/\s+/)[0] ?? '';
  const greeting = first ? `Hi ${first},` : 'Hello,';
  const message = (m.message ?? '').trim();
  const intro =
    m.kind === 'resolved'
      ? `Good news: we have marked your support ticket ${m.ticketNo} as solved.`
      : `Our support team has replied to your ticket ${m.ticketNo}.`;
  const after =
    m.kind === 'resolved'
      ? 'If something is still not right, just reply to this e-mail or open the ticket again from the Help page on our site, and we will pick it up.'
      : 'You can reply to this e-mail or answer on the Help page on our site.';
  const textParts = m.messageIsComplete
    ? [message]
    : [greeting, intro, ...(message ? [message] : []), after, `Thank you,\n${brand.signature}`];
  const footer = [
    brand.legalFooter ?? '',
    brand.privacyUrl ? `Privacy policy: ${brand.privacyUrl}` : '',
    `You get this e-mail because you contacted ${brand.name} support (ticket ${m.ticketNo}).`,
  ].filter(Boolean);
  const text = [...textParts, '--', ...footer].join('\n\n');

  const header = brand.logoUrl
    ? `<img src="${esc(brand.logoUrl)}" alt="${esc(brand.name)}" height="44" style="display:block;height:44px;border:0">`
    : `<span style="font:bold 20px Arial,Helvetica,sans-serif;color:#111827">${esc(brand.name)}</span>`;
  const quote =
    !m.messageIsComplete && message
      ? `<div style="margin:0 0 14px;padding:12px 16px;border-left:4px solid #6366f1;background:#f5f7ff;border-radius:6px">${paras(message)}</div>`
      : '';
  const bodyHtml = m.messageIsComplete
    ? paras(message)
    : [paras(greeting), paras(intro), quote, paras(after), paras(`Thank you,\n${brand.signature}`)].join('');
  const button = brand.siteUrl
    ? // A table cell carries the colour and padding: Outlook on Windows ignores padding on a link, which showed the
      // button as a thin highlighted line (Kunal's screenshot, 9 Dec 2026).
      `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 18px"><tr><td bgcolor="#4f46e5" style="background:#4f46e5;border-radius:8px;padding:10px 18px"><a href="${esc(brand.siteUrl)}" style="color:#ffffff;font:bold 14px Arial,Helvetica,sans-serif;text-decoration:none;display:inline-block">Open ${esc(brand.name)}</a></td></tr></table>`
    : '';
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(
    supportMailSubject(brand, m),
  )}</title></head><body style="margin:0;padding:0;background:#f3f4f6">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:12px;overflow:hidden">
<tr><td style="padding:20px 28px;border-bottom:1px solid #e5e7eb">${header}</td></tr>
<tr><td style="padding:24px 28px 8px"><p style="margin:0 0 16px;font:bold 13px Arial,Helvetica,sans-serif;color:#6b7280;letter-spacing:.04em">TICKET ${esc(
    m.ticketNo,
  )}${m.kind === 'resolved' ? ' · SOLVED' : ''}</p>${bodyHtml}${button}</td></tr>
<tr><td style="padding:16px 28px 22px;border-top:1px solid #e5e7eb;font:12px/1.6 Arial,Helvetica,sans-serif;color:#6b7280">${
    brand.legalFooter ? `${esc(brand.legalFooter)}<br>` : ''
  }${brand.privacyUrl ? `<a href="${esc(brand.privacyUrl)}" style="color:#4f46e5">Privacy policy</a><br>` : ''}You get this e-mail because you contacted ${esc(
    brand.name,
  )} support (ticket ${esc(m.ticketNo)}).</td></tr>
</table></td></tr></table></body></html>`;
  const subject = supportMailSubject(brand, m);
  assertFilled(subject, text, html);
  return { subject, text, html };
}

/** Refuses a mail with a {placeholder} or {{ placeholder }} still in it ("Hi {oswald},"). */
export function assertFilled(...parts: string[]) {
  for (const p of parts) {
    const left = /\{\{[^}]*\}\}|\{[A-Za-z_][\w.]*\}/.exec(p);
    if (left) throw new Error(`The support e-mail still has ${left[0]} in it: nothing was sent`);
  }
}
