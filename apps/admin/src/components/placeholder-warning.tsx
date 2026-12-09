'use client';

import { TriangleAlert } from 'lucide-react';
import { unfilledPlaceholders } from '@madp/contracts';

/**
 * Placeholders still in a reply, such as "{name}" or "{oswald}" (MHO-2612-00003 went out as "Hi {oswald},"). With
 * `templateTags`, well-formed `{{field}}` tags are allowed because MADP fills them when the reply is sent (Support
 * inbox); the server checks the filled text again.
 */
export function unfilled(text: string, templateTags = false): string[] {
  const left = unfilledPlaceholders(text);
  return templateTags ? left.filter((x) => !/^\{\{\s*[#/]?[\w. ]+\s*\}\}$/.test(x)) : left;
}

/** A red line under the reply box while it has placeholders; the Send buttons stay off until they are gone. */
export function PlaceholderWarning({ left }: { left: string[] }) {
  if (!left.length) return null;
  return (
    <p
      role="alert"
      className="flex items-start gap-2 rounded-lg border border-danger/40 bg-[color-mix(in_oklab,var(--danger)_8%,transparent)] px-3 py-2 text-[12px] text-danger"
    >
      <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>
        Not sent yet: the reply still has <strong>{left.slice(0, 3).join(', ')}</strong>
        {left.length > 3 ? ' and more' : ''}. Write the real words (for example the member&apos;s name) or
        remove the brackets.
      </span>
    </p>
  );
}
