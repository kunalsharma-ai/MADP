/** Location reference lists (tens of thousands of options) are not copied into the question registry. */
export const REFERENCE_LISTS: ReadonlySet<string> = new Set([
  'city',
  'state',
  'zipcode',
  'org-city',
  'org-state',
  'org-zipcode',
  'state_of_practice',
  'jobrole',
  'employment-jobrole',
  'patient-jobrole',
]);
