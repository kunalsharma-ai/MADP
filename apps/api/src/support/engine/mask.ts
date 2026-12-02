/** E-mail and phone numbers in replies are always masked (spec 7.5, 12). */
const EMAIL = /([A-Za-z0-9._%+-])([A-Za-z0-9._%+-]*)@([A-Za-z0-9.-]+\.[A-Za-z]{2,})/g;
/** 10 to 15 digits, optionally with +, spaces or dashes between: a phone number. Dates and short ids are left alone. */
const PHONE = /(?<![\w-])\+?\d(?:[ -]?\d){9,14}(?![\w-])/g;

export function maskEmail(email: string): string {
  const [local = '', domain = ''] = email.split('@');
  if (!domain) return '****';
  return `${local.slice(0, 1)}****@${domain}`;
}

export function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  return `******${digits.slice(-2)}`;
}

export function maskText(text: string): string {
  return text
    .replace(EMAIL, (_m, first: string, _rest: string, domain: string) => `${first}****@${domain}`)
    .replace(PHONE, (m) => maskPhone(m));
}
