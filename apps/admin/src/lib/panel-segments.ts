import 'server-only';
import { api, ApiError } from '@/lib/api';

/**
 * Member segments (the panel's own `category` values) as each panel stores them. Turn2Opinion and MyFrequentRewards
 * use consumer, professional and teen keys; MyHealthOpinions uses healthcare professional, patient, care giver and
 * minor patient, so a screen must never assume "b2c" exists (MADP issue #132: MHO's Profiles screen showed nothing).
 */
const LABELS: Record<string, string> = {
  b2c: 'Consumer',
  b2b: 'Business Professional',
  'b2c-minor': 'Teen',
  minor: 'Teen',
  'healthcare professional': 'Healthcare Professional',
  patient: 'Patient',
  'care giver': 'Caregiver',
  'minor patient': 'Teen patient',
};
const ORDER = Object.keys(LABELS);

export function segmentLabel(key: string): string {
  return LABELS[key] ?? key.replace(/(^|[\s-])\w/g, (m) => m.toUpperCase());
}

export interface PanelSegment {
  key: string;
  label: string;
}

const sort = (keys: string[]) =>
  [...new Set(keys.filter(Boolean))].sort(
    (a, b) => (ORDER.indexOf(a) + 1 || 99) - (ORDER.indexOf(b) + 1 || 99) || a.localeCompare(b),
  );

/**
 * The brand's segments: the panel's segment list when it offers one, else the categories its profiles use. A panel
 * that offers neither keeps the three classic segments.
 */
export async function panelSegments(): Promise<PanelSegment[]> {
  let keys: string[] = [];
  try {
    keys = (await api<{ name: string }[]>('/panel/segments')).map((s) => s.name);
  } catch (e) {
    if (!(e instanceof ApiError)) throw e;
  }
  if (!keys.length) {
    try {
      keys = (await api<{ category: string }[]>('/panel/profiles')).map((p) => p.category);
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
    }
  }
  if (!keys.length) keys = ['b2c', 'b2b', 'b2c-minor'];
  return sort(keys).map((key) => ({ key, label: segmentLabel(key) }));
}
