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
 * The brand's segments: the panel's segment list together with the categories its profiles use. Both count, because a
 * panel's segment list can miss one its profiles use: MyFrequentRewards serves its teen profiles (teen-music and the
 * other teen-* topics) under "b2c-minor" without listing that segment, so the Teen tab was missing on Profiles (Kunal,
 * 2 Dec 2026). A panel that offers neither (or an admin who may not read them) gets the classic segments of `brand`.
 */
export async function panelSegments(brand?: string): Promise<PanelSegment[]> {
  const read = async <T>(path: string): Promise<T[]> => {
    try {
      return await api<T[]>(path);
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
      return [];
    }
  };
  const [segments, profiles] = await Promise.all([
    read<{ name: string }>('/panel/segments'),
    read<{ category: string }>('/panel/profiles'),
  ]);
  let keys = [...segments.map((s) => s.name), ...profiles.map((p) => p.category)]
    .filter((k): k is string => typeof k === 'string')
    .map((k) => k.trim().toLowerCase());
  if (!keys.some(Boolean))
    keys =
      brand === 'mho'
        ? ['healthcare professional', 'patient', 'care giver', 'minor patient']
        : ['b2c', 'b2b', 'b2c-minor'];
  const out = sort(keys);
  // MyFrequentRewards keeps its older "minor" profiles (switched off) next to the "b2c-minor" teen profiles
  const twoTeens = out.includes('minor') && out.includes('b2c-minor');
  return out.map((key) => ({
    key,
    label: twoTeens && key === 'minor' ? 'Teen (older "minor" profiles)' : segmentLabel(key),
  }));
}
