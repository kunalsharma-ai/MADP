'use client';

import { useEffect } from 'react';
import { toast } from 'sonner';
import { LOST_ANSWER, takeLostAnswer } from '@/lib/lost-answer';

/** After a page was reloaded because a click got no answer, says so on the fresh page. */
export function LostAnswerNote() {
  useEffect(() => {
    // the toaster mounts in the same commit; a tick later it is listening
    const id = setTimeout(() => takeLostAnswer() && toast.warning(LOST_ANSWER, { duration: 20_000 }), 300);
    return () => clearTimeout(id);
  }, []);
  return null;
}
