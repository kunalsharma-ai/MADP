import { countryName } from '@/components/country';
import type { CountryOption } from './country-picks';

const nameOf = (c: string) => (c === 'none' ? 'No country given' : countryName(c));
export const named = (xs: { code: string; n?: number }[]): CountryOption[] =>
  xs.map((x) => ({ ...x, name: nameOf(x.code) })).sort((a, b) => a.name.localeCompare(b.name));

/** Every country, for a list to pick from. Call it on the server only. */
export const everyCountry = () => {
  const az = [...'abcdefghijklmnopqrstuvwxyz'];
  const codes = az
    .flatMap((a) => az.map((b) => a + b))
    .filter(
      (c) => countryName(c) !== c.toUpperCase() && !['eu', 'ez', 'un', 'zz', 'xa', 'xb', 'qo'].includes(c),
    );
  return [...named(codes.map((code) => ({ code }))), { code: 'none', name: nameOf('none') }];
};
