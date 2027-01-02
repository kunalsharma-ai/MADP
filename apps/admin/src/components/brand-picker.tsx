'use client';

import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import Link from 'next/link';
import { ArrowRight, Layers } from 'lucide-react';
import { setBrand } from '@/app/super-admin-actions';
import { BrandLogo } from './brand-logo';

/** One big button per brand; a click switches the brand and reloads the screen. */
export function BrandPicker({
  panels,
  allHref,
}: {
  panels: { code: string; name: string; shortName: string }[];
  /** A screen that can show every panel together: where its All panels card leads. */
  allHref?: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <div
      className={`mx-auto mt-5 grid gap-3 ${allHref ? 'grid-cols-2 xl:relative xl:left-1/2 xl:w-[44rem] xl:-translate-x-1/2 xl:grid-cols-4' : 'max-w-2xl sm:grid-cols-3'}`}
    >
      {allHref ? (
        <Link
          href={allHref}
          className="group flex flex-col items-center gap-2 rounded-2xl border border-accent/40 bg-accent-soft/40 p-4 shadow-soft transition hover:-translate-y-1 hover:shadow-lift"
        >
          <span className="grid size-12 place-items-center rounded-full bg-gradient-to-br from-[#4f5bd5] via-[#f97316] to-[#0d9488] text-white">
            <Layers className="size-6" aria-hidden />
          </span>
          <span className="text-[13px] font-semibold text-fg">All panels</span>
          <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-accent">
            Open <ArrowRight className="size-3.5 transition group-hover:translate-x-0.5" aria-hidden />
          </span>
        </Link>
      ) : null}
      {panels.map((p) => (
        <button
          key={p.code}
          disabled={pending}
          onClick={() => start(async () => {
            await setBrand(p.code);
            router.refresh();
          })}
          className="group flex flex-col items-center gap-2 rounded-2xl border border-border bg-surface p-4 shadow-soft transition hover:-translate-y-1 hover:border-accent/40 hover:shadow-lift disabled:opacity-60"
        >
          <BrandLogo panel={p.code} label={p.shortName} size={48} />
          <span className="text-[13px] font-semibold text-fg">{p.name}</span>
          <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-accent">
            Open <ArrowRight className="size-3.5 transition group-hover:translate-x-0.5" aria-hidden />
          </span>
        </button>
      ))}
    </div>
  );
}
