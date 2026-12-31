'use client';

import { Copy, ExternalLink } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/cn';
import { postLink } from '@/lib/post-link';

/** The link a member sent: opens in a new tab, with Copy beside it. An address that is not a web link is only text. */
export function PostLink({ url, full = false }: { url: string; full?: boolean }) {
  const link = postLink(url);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link?.href ?? url);
      toast.success('Link copied');
    } catch {
      toast.error('The browser did not allow copying. Open the link and copy it from there.');
    }
  };
  const text = full ? 'break-all' : 'max-w-[220px] truncate';
  return (
    <span className="inline-flex max-w-full items-center gap-1">
      {link ? (
        <a
          className="inline-flex min-w-0 items-center gap-1 font-medium text-accent hover:underline"
          href={link.href}
          target="_blank"
          rel="noopener noreferrer nofollow"
          title={link.href}
        >
          <span className={cn('min-w-0', text)}>{full ? link.href : link.text}</span>
          <ExternalLink className="size-3.5 shrink-0" aria-label="opens in a new tab" />
        </a>
      ) : (
        <span
          className={cn('min-w-0 text-fg-3', text)}
          title="Not a web link, so it can’t be opened from here"
        >
          {url}
        </span>
      )}
      <button
        type="button"
        aria-label="Copy link"
        title="Copy link"
        className="grid size-6 shrink-0 place-items-center rounded-md text-fg-3 transition hover:bg-surface-2 hover:text-accent"
        onClick={copy}
      >
        <Copy className="size-3.5" />
      </button>
    </span>
  );
}
