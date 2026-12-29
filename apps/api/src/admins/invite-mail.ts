/**
 * The invitation a new MADP user gets (Kunal, 29 Dec 2026): the MADP logo, who invited them, their role and panels,
 * and one button to set their own password. No password is ever written in it.
 *
 * Made for every mail app: tables only, inline styles, a solid colour under every gradient, a VML button for Outlook on
 * Windows, and all the words complete when pictures are blocked.
 */
export interface InviteMail {
  name: string;
  email: string;
  invitedBy: string;
  role: string;
  /** Panels with their logo addresses. */
  panels: { name: string; logo: string | null }[];
  /** Areas of MADP they can open, as in the menu. */
  areas: string[];
  url: string;
  /** Where the pictures are served from (MADP's own address). */
  origin: string;
  hours: number;
}

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const FONT = "font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;";

export function renderInvite(m: InviteMail): { subject: string; text: string; html: string } {
  const first = m.name.trim().split(/\s+/)[0]!;
  const panels = m.panels.map((p) => p.name).join(', ');
  const subject = `${m.invitedBy} invited you to MADP`;
  const text = `Hello ${first},

${m.invitedBy} invited you to MADP, the Master Audience Data Platform.

Your role: ${m.role}
Your panels: ${panels}
You sign in with: ${m.email}
${m.areas.length ? `You can open: ${m.areas.join(', ')}\n` : ''}
Set your password here. The link works once and for ${m.hours} hours:
${m.url}

After that you connect an authenticator app on your phone, and you are in.

If you did not expect this, ignore this e-mail. Nobody can use the account without this link. MADP never asks for your password by e-mail.
`;
  const letters = [
    ['M', 'aster', '#7db0ff'],
    ['A', 'udience', '#ffb45e'],
    ['D', 'ata', '#5eead4'],
    ['P', 'latform', '#c4a6ff'],
  ]
    .map(([a, b, c]) => `<span style="color:${c};font-weight:800;">${a}</span>${b}`)
    .join(' ');
  const row = (label: string, value: string) => `
          <tr>
            <td width="120" valign="top" style="${FONT}padding:9px 0;font-size:14px;line-height:20px;color:#5b6080;">${label}</td>
            <td valign="top" style="${FONT}padding:9px 0;font-size:15px;line-height:20px;color:#14163a;font-weight:600;word-break:break-word;">${value}</td>
          </tr>`;
  const step = (n: number, words: string, c: string) => `
            <tr>
              <td width="40" valign="top" style="padding:7px 0;"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td align="center" width="26" height="26" bgcolor="${c}" style="${FONT}width:26px;height:26px;border-radius:13px;font-size:13px;line-height:26px;font-weight:700;color:#ffffff;">${n}</td></tr></table></td>
              <td valign="top" style="${FONT}padding:9px 0;font-size:15px;line-height:22px;color:#33375c;">${words}</td>
            </tr>`;
  const logos = m.panels
    .filter((p) => p.logo)
    .map(
      (p) =>
        `<td style="padding:0 6px;"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td align="center" valign="middle" width="64" height="64" bgcolor="#ffffff" style="width:64px;height:64px;border-radius:32px;"><img src="${esc(p.logo!)}" width="46" alt="${esc(p.name)}" style="display:block;width:46px;height:auto;border:0;${FONT}font-size:10px;color:#14163a;"></td></tr></table></td>`,
    )
    .join('');
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only">
<meta name="supported-color-schemes" content="light only">
<title>${esc(subject)}</title>
<style>@media (max-width:480px){.pad{padding-left:22px!important;padding-right:22px!important}.big{font-size:27px!important;line-height:33px!important}}</style>
</head>
<body style="margin:0;padding:0;background:#eceefa;">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">Set your password to open MADP. The link works for ${m.hours} hours.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#eceefa"><tr><td align="center" style="padding:28px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;">
  <tr><td class="pad" align="center" bgcolor="#14134a" style="background:#14134a;background-image:linear-gradient(135deg,#0a0b24 0%,#3b2a9e 60%,#0b6f7a 100%);border-radius:22px 22px 0 0;padding:38px 40px 34px;">
    <img src="${esc(m.origin)}/brands/madp.png" width="84" height="84" alt="MADP" style="display:block;border:0;margin:0 auto;${FONT}font-size:26px;font-weight:800;color:#ffffff;">
    <p style="${FONT}margin:14px 0 0;font-size:17px;line-height:26px;color:#ffffff;font-weight:600;">${letters}</p>
    <h1 class="big" style="${FONT}margin:22px 0 0;font-size:34px;line-height:41px;color:#ffffff;font-weight:800;letter-spacing:-0.5px;">Welcome to the team, ${esc(first)}</h1>
    <p style="${FONT}margin:12px 0 0;font-size:16px;line-height:25px;color:#d5d8f6;">${esc(m.invitedBy)} invited you to MADP.</p>
    ${logos ? `<table role="presentation" cellpadding="0" cellspacing="0" align="center" style="margin:24px auto 0;"><tr>${logos}</tr></table>` : ''}
  </td></tr>
  <tr><td height="5" bgcolor="#8b5cf6" style="height:5px;font-size:0;line-height:0;background:#8b5cf6;background-image:linear-gradient(90deg,#2f7bff,#8b5cf6,#ff8a00,#14c8b0);">&nbsp;</td></tr>
  <tr><td class="pad" bgcolor="#ffffff" style="background:#ffffff;padding:30px 40px 6px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${row('Your role', esc(m.role))}${row('Your panels', esc(panels))}${row('Sign in with', esc(m.email))}${m.areas.length ? row('You can open', esc(m.areas.join(', '))) : ''}
    </table>
  </td></tr>
  <tr><td class="pad" align="center" bgcolor="#ffffff" style="background:#ffffff;padding:22px 40px 10px;">
    <!--[if mso]><v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="${esc(m.url)}" style="height:54px;v-text-anchor:middle;width:280px;" arcsize="50%" stroke="f" fillcolor="#5b3df0"><w:anchorlock/><center style="color:#ffffff;font-family:Segoe UI,Arial,sans-serif;font-size:17px;font-weight:bold;">Set my password</center></v:roundrect><![endif]-->
    <!--[if !mso]><!--><a href="${esc(m.url)}" style="${FONT}display:inline-block;background:#5b3df0;background-image:linear-gradient(90deg,#4f46e5,#8b3df0);color:#ffffff;font-size:17px;line-height:22px;font-weight:700;text-decoration:none;padding:16px 46px;border-radius:30px;">Set my password</a><!--<![endif]-->
    <p style="${FONT}margin:14px 0 0;font-size:14px;line-height:21px;color:#5b6080;">The link works once, for ${m.hours} hours.</p>
  </td></tr>
  <tr><td class="pad" bgcolor="#ffffff" style="background:#ffffff;padding:18px 40px 26px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${step(1, 'Choose a password that only you know.', '#2563eb')}${step(2, 'Connect an authenticator app on your phone.', '#c25a00')}${step(3, 'Open MADP and start.', '#0b7a70')}
    </table>
    <p style="${FONT}margin:20px 0 0;font-size:13px;line-height:20px;color:#5b6080;">Button not working? Copy this address into your browser:<br><a href="${esc(m.url)}" style="color:#4338ca;word-break:break-all;">${esc(m.url)}</a></p>
  </td></tr>
  <tr><td class="pad" bgcolor="#f6f7fd" style="background:#f6f7fd;border-radius:0 0 22px 22px;padding:20px 40px 24px;">
    <p style="${FONT}margin:0;font-size:13px;line-height:20px;color:#5b6080;">Did not expect this? Ignore this e-mail. Nobody can use the account without this link, and MADP never asks for your password by e-mail.</p>
  </td></tr>
</table>
</td></tr></table>
</body>
</html>`;
  return { subject, text, html };
}
