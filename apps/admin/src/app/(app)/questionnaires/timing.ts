import { isChoiceType } from '@madp/contracts';

/** Rough seconds a member spends on one question: a pick is quick, typing takes longer. */
export const secondsFor = (type: string | undefined) =>
  !type ? 10 : isChoiceType(type) ? 8 : ['textarea'].includes(type) ? 30 : 15;

/** Minutes for a profile when only the question count is known (about 10 seconds a question), at least 1. */
export const minutesFor = (questions: number) => Math.max(1, Math.round((questions * 10) / 60));

export const fmtMinutes = (seconds: number) => {
  const m = Math.round(seconds / 60);
  return m < 1 ? 'under a minute' : `about ${m} min`;
};
