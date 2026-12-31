/** A member's link as something safe to click: only http and https, never a script or a login inside the address. */
export function postLink(raw: string): { href: string; text: string } | null {
  try {
    const u = new URL(raw.trim());
    if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password) return null;
    return { href: u.href, text: u.href.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '') };
  } catch {
    return null;
  }
}
