/**
 * Where a member's quality score comes from on each panel, as read from the panels' code on 2026-12-04
 * (turn2opinion Main f129bbe, MFR main bb0a819, MHO Main 320e4c8). Shown on the Quality thresholds page so the team
 * can see what MADP manages and what still needs the panel to accept MADP's numbers.
 */
export interface QualitySource {
  key: string;
  label: string;
  detail: string;
  t2o: string;
  mfr: string;
  mho: string;
  /** yes = MADP changes it and it works now; panel = saved in MADP, the panel must accept it (contract 1.7.0); no = nothing to set. */
  madp: 'yes' | 'panel' | 'no';
  where: string;
}

export const SOURCES: QualitySource[] = [
  {
    key: 'manual',
    label: 'Score change by an admin',
    detail:
      'A rule (speeding, straightlining, open-end quality, attention check, client rejection, duplicate account, manual review, restore) and any number, with a note.',
    t2o: 'Yes, logged as a QualityEvent',
    mfr: 'Yes, logged as a QualityEvent',
    mho: 'Yes, logged as a QualityEvent',
    madp: 'yes',
    where: 'Member page. The points each rule suggests are set here.',
  },
  {
    key: 'profile',
    label: 'Finished profile',
    detail: 'Points added once for every profile a member completes.',
    t2o: '+1 (server, fixed in code)',
    mfr: '+1 (server, fixed in code)',
    mho: '+1 from the member area in the browser (+5 in the HCP section)',
    madp: 'panel',
    where: '“Per finished profile” below. On MHO this also moves the credit to the server.',
  },
  {
    key: 'survey',
    label: 'Completed survey',
    detail: 'Points added once for every survey a member completes.',
    t2o: 'Nothing added',
    mfr: '+1 (server, fixed in code)',
    mho: 'Nothing added',
    madp: 'panel',
    where: '“Per completed survey” below.',
  },
  {
    key: 'scale',
    label: 'Scale and starting score',
    detail: 'The highest score and the score a new member starts with.',
    t2o: '0-200, starts at 100 (segment scale in the database, no admin route)',
    mfr: '0-200, starts at 100 (fixed in code)',
    mho: '0-200, starts at 100 (fixed in code)',
    madp: 'panel',
    where: '“Scale” and “Starting score” below.',
  },
  {
    key: 'tiers',
    label: 'Tiers',
    detail: 'Bronze, Silver, Gold, Platinum: the band a score falls in.',
    t2o: '0 / 90 / 120 / 160 (fixed in code)',
    mfr: '0 / 90 / 120 / 160 (server config file)',
    mho: '0 / 90 / 120 / 160 (fixed in code)',
    madp: 'panel',
    where: '“Tiers” below. MADP reads the panel’s current tiers.',
  },
  {
    key: 'survey-min',
    label: 'Minimum score for a survey',
    detail: 'Members below it are not invited to that survey.',
    t2o: 'Per survey, set from MADP',
    mfr: 'Per survey, set from MADP',
    mho: 'Per survey, set from MADP',
    madp: 'yes',
    where: 'Each survey’s form. A new survey starts with the minimum set here.',
  },
  {
    key: 'flag',
    label: 'Flag limit (review list)',
    detail:
      'Members at or below it are listed on Quality & referrals and counted as flagged in the quality report.',
    t2o: 'Asked by MADP (60 before)',
    mfr: 'Asked by MADP (60 before)',
    mho: 'Asked by MADP (60 before)',
    madp: 'yes',
    where: '“Flag members at or below” below.',
  },
  {
    key: 'trust',
    label: 'Data checks (trust score)',
    detail:
      'MADP’s own 0-100 trust score: points off for a missing country, a rejected e-mail, a shared e-mail and so on.',
    t2o: 'MADP only',
    mfr: 'MADP only',
    mho: 'MADP only',
    madp: 'yes',
    where: 'Verification & quality → Rules (also four eyes).',
  },
  {
    key: 'referral',
    label: 'Referrals',
    detail:
      'Referrals earn points, never quality score, on all three panels. Suspicious patterns are listed on Quality & referrals.',
    t2o: 'No quality effect',
    mfr: 'No quality effect (tier bonuses 3/10/25 pay points)',
    mho: 'No quality effect (100 points per friend)',
    madp: 'no',
    where: 'Nothing to set for the quality score.',
  },
  {
    key: 'auto',
    label: 'Automatic penalties (speeding, straightlining…)',
    detail: 'None of the panels lowers a score by itself when a survey is rejected or answered too fast.',
    t2o: 'Not automatic',
    mfr: 'Not automatic',
    mho: 'Not automatic',
    madp: 'no',
    where: 'An admin applies them on the member page, with the suggested points set here.',
  },
];
