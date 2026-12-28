import type { MessageStyle } from '@madp/contracts';

/** The looks a portal message can have, in words (contract 1.17.0). */
export const STYLE_LABEL: Record<MessageStyle, string> = {
  normal: 'Normal',
  new_year: 'New Year',
  festival: 'Festival',
  thank_you: 'Thank you',
};
