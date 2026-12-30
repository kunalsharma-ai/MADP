import 'server-only';

const CODES =
  'AF AL DZ AD AO AR AM AU AT AZ BD BY BE BT BO BA BR BG KH CM CA CL CN CO CR HR CU CY CZ DK DO EC EG EE ET FI FR GE DE GH GR GT HN HK HU IS IN ID IR IQ IE IL IT JM JP JO KZ KE KR KW KG LA LV LB LT LU MG MY MV ML MT MX MD MN ME MA MM NP NL NZ NI NG MK NO OM PK PS PA PY PE PH PL PT QA RO RU RW SA SN RS SG SK SI ZA ES LK SD SE CH SY TW TJ TZ TH TN TR UG UA AE GB US UY UZ VE VN YE ZM ZW';
/** Countries of origin, by name. */
export function countryList(): [string, string][] {
  const names = new Intl.DisplayNames('en', { type: 'region' });
  return CODES.split(' ')
    .map((c): [string, string] => [c, names.of(c) ?? c])
    .sort((a, b) => a[1].localeCompare(b[1]));
}
