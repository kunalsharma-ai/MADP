const NAMES: Record<string, string> = {
  b2c: 'Consumer',
  b2b: 'Business Professional',
  b2cminor: 'Teen',
  minor: 'Teen',
  healthcareprofessional: 'Healthcare Professional',
  patient: 'Patient',
  caregiver: 'Caregiver',
  minorpatient: 'Teen patient',
};

/** A panel's segment in words. Panels spell one segment in several ways ("care giver", "Caregiver"). */
export const segmentName = (category: string) =>
  NAMES[category.toLowerCase().replace(/[^a-z0-9]/g, '')] ?? category;
