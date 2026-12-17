/**
 * The name members see beside a reply from the support team (17 Dec 2026). Members never see which admin answered,
 * only the panel's team: the panel's support signature from Support settings (default "Team <Brand> Support"). The
 * admin who answered stays in MADP's audit log. A signature on several lines ("Thanks,\nTeam X") gives its last line.
 */
export function supportTeamName(signature: string | null | undefined, brandName: string): string {
  const lines = (signature ?? '')
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  const last = lines[lines.length - 1]?.replace(/^[-–—]+\s*/, '') ?? '';
  const name = last || `Team ${brandName.trim() || 'Support'} Support`;
  return name.length > 80 ? name.slice(0, 80).trim() : name;
}
