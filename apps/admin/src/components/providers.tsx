'use client';
import { ThemeProvider } from 'next-themes';
import { Toaster } from 'sonner';
import type { ReactNode } from 'react';
import { LostAnswerNote } from './lost-answer-note';

export function Providers({ children, nonce }: { children: ReactNode; nonce?: string }) {
  return (
    <ThemeProvider
      nonce={nonce}
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
    >
      {children}
      <LostAnswerNote />
      <Toaster position="bottom-right" richColors closeButton />
    </ThemeProvider>
  );
}
