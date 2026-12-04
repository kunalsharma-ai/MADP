import 'server-only';
import { QUALITY_DEFAULT_MADP, type QualityMadpThresholds } from '@madp/contracts';
import { api, currentBrand } from '@/lib/api';

/**
 * MADP's own quality numbers for the brand picked at the top (Quality thresholds screen): flag limit, the points each
 * rule suggests and a new survey's minimum score. Falls back to the built-in values if they can't be read.
 */
export async function madpQualityNumbers(): Promise<QualityMadpThresholds> {
  const brand = await currentBrand();
  if (!brand || brand === 'all') return QUALITY_DEFAULT_MADP;
  try {
    const r = await api<{ settings: { madp: QualityMadpThresholds } }>(
      `/quality-thresholds/effective?panel=${encodeURIComponent(brand)}`,
    );
    return r.settings.madp;
  } catch {
    return QUALITY_DEFAULT_MADP;
  }
}
