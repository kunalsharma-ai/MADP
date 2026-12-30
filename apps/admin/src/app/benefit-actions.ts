'use server';

import { revalidatePath } from 'next/cache';
import type {
  BenefitAdminOrder,
  BenefitAdminOrders,
  BenefitCodeRow,
  BenefitCodesAdded,
  BenefitDesk,
  BenefitSettings,
  CoinRules,
  CoinRulesView,
  CoinSimPair,
  RankSettings,
  RankSettingsView,
  SaveBenefitBrand,
  SaveBenefitCampaign,
  SaveBenefitCategory,
  SaveBenefitGame,
  SaveBenefitReward,
} from '@madp/contracts';
import { api, ApiError } from '@/lib/api';
import type { Result } from '@/lib/result';

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
/** One call to Rewards & Benefits through MADP's API, which checks the right and the values. */
async function call<T>(method: Method, path: string, json?: unknown, change = true): Promise<Result<T>> {
  try {
    const data = await api<T>(`/benefits${path}`, { method, ...(json === undefined ? {} : { json }) });
    if (change) revalidatePath('/benefits', 'layout');
    return { ok: true, data };
  } catch (e) {
    if (e instanceof ApiError) return { ok: false, error: e.message };
    throw e;
  }
}
const seg = encodeURIComponent;
const at = (kind: string, id: string | null) => `/${kind}${id ? `/${seg(id)}` : ''}`;
const how = (id: string | null) => (id ? 'PUT' : 'POST') as Method;

export const saveBenefitSettingsAction = async (v: Partial<BenefitSettings>) =>
  call<BenefitDesk>('PATCH', '/settings', v);
export const saveCoinRulesAction = async (rules: CoinRules, note: string) =>
  call<CoinRulesView>('PUT', '/rules', { rules, note });
export const simulateCoinsAction = async (rules: CoinRules, members: number) =>
  call<CoinSimPair>('POST', '/rules/simulate', { rules, members }, false);
export const saveRankSettingsAction = async (settings: RankSettings, note: string) =>
  call<RankSettingsView>('PUT', '/ranks', { settings, note });
export const saveBenefitCategoryAction = async (id: string | null, v: SaveBenefitCategory) =>
  call<BenefitDesk>(how(id), at('categories', id), v);
export const saveBenefitBrandAction = async (id: string | null, v: SaveBenefitBrand) =>
  call<BenefitDesk>(how(id), at('brands', id), v);
export const saveBenefitRewardAction = async (id: string | null, v: SaveBenefitReward) =>
  call<BenefitDesk>(how(id), at('rewards', id), v);
export const saveBenefitGameAction = async (id: string | null, v: SaveBenefitGame) =>
  call<BenefitDesk>(how(id), at('games', id), v);
export const saveBenefitCampaignAction = async (id: string | null, v: SaveBenefitCampaign) =>
  call<BenefitDesk>(how(id), at('campaigns', id), v);
export const dropBenefitAction = async (kind: 'categories' | 'brands' | 'campaigns', id: string) =>
  call<BenefitDesk>('DELETE', at(kind, id));
export const orderBenefitsAction = async (kind: 'category' | 'reward', ids: string[]) =>
  call<BenefitDesk>('PUT', `/${kind}-order`, { ids });
export const stepBenefitAction = async (
  kind: 'rewards' | 'games',
  id: string,
  step: 'archive' | 'restore' | 'tell',
) => call<BenefitDesk>('POST', `${at(kind, id)}/${step}`);

export const benefitCodesAction = async (id: string, page: number) =>
  call<{ items: BenefitCodeRow[]; total: number }>(
    'GET',
    `${at('rewards', id)}/codes?page=${page}`,
    undefined,
    false,
  );
export const addBenefitCodesAction = async (
  id: string,
  codes: { code: string; pin: string | null; expiresOn: string | null }[],
  batch: string,
  dry: boolean,
) => call<BenefitCodesAdded>('POST', `${at('rewards', id)}/codes`, { codes, batch, dry }, !dry);
export const dropBenefitCodesAction = async (id: string, q: { codeId?: string; batch?: string }) =>
  call<{ removed: number }>('DELETE', `${at('rewards', id)}/codes?${new URLSearchParams(q)}`);

export const decideBenefitAction = async (
  id: string,
  v: { decision: 'deliver' | 'refuse'; note: string; code?: string },
) => call<{ state: string }>('POST', `/orders/${seg(id)}/decide`, v);
export const answerBenefitAction = async (id: string, answer: string) =>
  call<{ ok: true }>('POST', `/orders/${seg(id)}/help`, { answer });
export const confirmBenefitsAction = async (refs: string[]) =>
  call<{ counted: number }>('POST', '/confirm', { refs });
export const benefitConversionsAction = async (clicks: string[]) =>
  call<{ counted: number }>('POST', '/conversions', { clicks });

/** Every request of a filter, for a download: at most 10,000. */
export async function allBenefitOrdersAction(search: string): Promise<Result<BenefitAdminOrder[]>> {
  const items: BenefitAdminOrder[] = [];
  for (let page = 1; page <= 10; page++) {
    const q = new URLSearchParams(search);
    q.set('page', String(page));
    q.set('limit', '1000');
    const r = await call<BenefitAdminOrders>('GET', `/orders?${q}`, undefined, false);
    if (!r.ok) return r;
    items.push(...r.data.items);
    if (page >= r.data.pages) break;
  }
  return { ok: true, data: items };
}
