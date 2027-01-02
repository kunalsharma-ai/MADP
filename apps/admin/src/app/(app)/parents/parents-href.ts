import type { ParentAnswer } from '@madp/contracts';

export interface ParentFilter {
  panel?: string;
  countries: string[];
  answer?: ParentAnswer;
}
/** The address of the Parents page with these filters. */
export const parentsHref = (f: ParentFilter) => {
  const q = new URLSearchParams({
    ...(f.answer ? { answer: f.answer } : {}),
    ...(f.panel ? { panel: f.panel } : {}),
    ...(f.countries.length ? { country: f.countries.join(',') } : {}),
  }).toString();
  return q ? `/parents?${q}` : '/parents';
};
