'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { toast } from 'sonner';
import { copyAllowed, copyScreen } from '@/lib/copy-guard';

/**
 * Outside COPY_SCREENS (tickets and connections) page text can't be selected or copied, so nobody can take a whole list
 * out with Ctrl+A and Ctrl+C (Kunal, 28 Dec 2026). Text boxes work as always, and the console's own Copy buttons still
 * copy: they write to the clipboard directly. This stops ordinary copying only; what keeps personal data safe is that
 * it arrives masked.
 */
export function CopyGuard() {
  const open = copyScreen(usePathname());
  useEffect(() => {
    if (open) return;
    let last = 0;
    const tell = () => {
      if (Date.now() - last < 4000) return;
      last = Date.now();
      toast.info('Copying is switched off on this screen. Use the Copy button beside an e-mail or phone.');
    };
    const stop = (e: Event) => {
      if (copyAllowed(e.target)) return;
      e.preventDefault();
      tell();
    };
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'a' && !copyAllowed(e.target))
        e.preventDefault();
    };
    const onMenu = (e: MouseEvent) => {
      // a link keeps its menu ("Open in new tab"); it offers no way to copy page text
      if (copyAllowed(e.target) || (e.target instanceof Element && e.target.closest('a[href]'))) return;
      e.preventDefault();
    };
    document.documentElement.classList.add('no-copy');
    document.addEventListener('copy', stop);
    document.addEventListener('cut', stop);
    document.addEventListener('keydown', onKey);
    document.addEventListener('contextmenu', onMenu);
    return () => {
      document.documentElement.classList.remove('no-copy');
      document.removeEventListener('copy', stop);
      document.removeEventListener('cut', stop);
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('contextmenu', onMenu);
    };
  }, [open]);
  return null;
}
