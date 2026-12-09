/**
 * The Reply-To of every mail MADP sends to a member (Kunal, 9 Dec 2026): when a member presses Reply, the answer goes
 * to the brand's support address (T2O support@turn2opinion.com, MFR support@myfrequentrewards.com, MHO
 * support@myhealthopinions.com), even though the From is the SMTP mailbox that is allowed to send.
 *
 * Order: the panel's own "Reply-to" in Support settings → Each panel, else the brand's support address in Brands &
 * settings, else the From address. One rule for every sender (support mails, Sending control, test mails).
 */

/** The bare address in "Name <a@b>" or "a@b", or null. */
export function bareAddress(v: string | null | undefined): string | null {
  const s = v?.trim();
  if (!s) return null;
  const a = (/<([^>]+)>/.exec(s)?.[1] ?? s).trim();
  return /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(a) ? a : null;
}

export function resolveReplyTo(opts: {
  own?: string | null;
  brandSupportEmail?: string | null;
  mailFrom?: string | null;
}): string | null {
  return bareAddress(opts.own) ?? bareAddress(opts.brandSupportEmail) ?? bareAddress(opts.mailFrom);
}

/**
 * The Reply-To for one mail. A support-ticket mail on a panel that uses the optional "Reply-by-e-mail domain" keeps
 * its support+TICKET@domain address (a different feature: it routes the answer straight onto the ticket). Every
 * other mail gets the panel's reply-to address.
 */
export function memberReplyTo(
  p: { replyTo: string | null; replyDomain: string | null; mailFrom: string | null } | undefined,
  ticketNo?: string | null,
): string | undefined {
  if (!p) return undefined;
  if (p.replyDomain && ticketNo) {
    const fromAddr = bareAddress(p.mailFrom) ?? p.mailFrom ?? '';
    return `${fromAddr.split('@')[0]}+${ticketNo}@${p.replyDomain}`;
  }
  return p.replyTo ?? bareAddress(p.mailFrom) ?? undefined;
}
