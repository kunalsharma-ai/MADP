import type { StudentState } from '@madp/contracts';
import { countryName } from '@/components/country';

export const STUDENT_TABS = ['list', 'questions', 'typed'] as const;
export type StudentTab = (typeof STUDENT_TABS)[number];
export interface StudentFilter {
  panel?: string;
  country?: string;
  level?: string;
  field?: string;
  career?: string;
  state?: StudentState;
}
/** The address of the Students page with these filters. */
export const studentsHref = (f: StudentFilter) => {
  const q = new URLSearchParams(
    Object.entries(f).filter((x): x is [string, string] => Boolean(x[1])),
  ).toString();
  return q ? `/students?${q}` : '/students';
};

/** The list an answer belongs to, in words: a country, or the answer above it. */
export const scopeName = (scope: string) =>
  !scope ? 'Everybody' : /^[A-Z]{2}$/.test(scope) ? countryName(scope) : scope;
