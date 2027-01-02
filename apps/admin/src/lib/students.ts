import 'server-only';
import type { StudentsSummary } from '@madp/contracts';
import { ApiError, api } from '@/lib/api';

/** How many students there are, for a card on another screen. Null when this admin may not open Students. */
export async function studentsSummary(brand?: 'all'): Promise<StudentsSummary | null> {
  try {
    return await api<StudentsSummary>(
      '/students/summary',
      brand ? { headers: { 'x-madp-brand': brand } } : {},
    );
  } catch (e) {
    if (e instanceof ApiError) return null;
    throw e;
  }
}
