import { maskEmail } from '../crypto/field-crypto.js';

const HIDDEN = '[hidden]';
/** Team addresses in a mail's footer stay readable; everybody else's are masked. */
const TEAM = /^(support|info|privacy|help|contact|no-?reply|hello|grievance|legal)@/i;

/**
 * A sent mail for an admin to look at: as it looked, without what it could do. Links, buttons, scripts, tracking
 * pictures, codes and long tokens go, so nobody can answer, confirm or stop anything in the member's name, and opening
 * the preview never counts as the member opening the mail. The panels do the same before they save theirs.
 */
export function mailPreview(html: string): string {
  return html
    .replace(/<(script|noscript|iframe|object|form)\b[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<img\b[^>]*\b(?:width|height)\s*=\s*["']?[01](?:px)?["'\s/>][^>]*>/gi, '')
    .replace(/\s(href|action|formaction|ping|on[a-z]+)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, (_m, a: string) =>
      a.toLowerCase() === 'href' ? ' href="#"' : '',
    )
    .replace(/(\bsrc\s*=\s*["'])([^"'?]+)\?[^"']*/gi, '$1$2')
    .replace(/>([^<]+)</g, (_m, text: string) => `>${previewText(text)}<`);
}

export function previewText(text: string): string {
  return text
    .replace(/\bhttps?:\/\/[^\s"'<>]+/gi, (u) =>
      /[?#]/.test(u) || /[\w-]{16,}/.test(u.replace(/^https?:\/\/[^/]+/, '')) ? HIDDEN : u,
    )
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, (a) => (TEAM.test(a) ? a : (maskEmail(a) ?? HIDDEN)))
    .replace(/\b(?=[\w-]*\d)(?=[\w-]*[a-z])[\w-]{20,}\b/gi, HIDDEN)
    .replace(
      /\b(code|otp|pin|password|passcode)\b([^<]{0,40}?)\b([A-Z0-9]{4,10})\b/g,
      (m, w: string, gap: string, v: string) => (/\d/.test(v) ? `${w}${gap}${HIDDEN}` : m),
    );
}
