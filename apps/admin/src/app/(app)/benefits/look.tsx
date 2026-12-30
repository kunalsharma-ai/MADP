'use client';

import { useId } from 'react';
import {
  BENEFIT_OFFER_LABELS,
  BENEFIT_TAG_LABELS,
  benefitArtSvg,
  offerBig,
  offerSmall,
  wheelSvg,
  type BenefitArt,
  type BenefitOffer,
  type BenefitTag,
  type WheelPart,
} from '@madp/contracts';
import { cn } from '@/lib/cn';

/** Our own drawings and cards, the same ones members see in SampConnect (contracts → benefit-art.ts). */

const useUid = () => `u${useId().replace(/[^a-zA-Z0-9]/g, '')}`;

export function Art({ art, className }: { art: BenefitArt; className?: string }) {
  const uid = useUid();
  return (
    <span
      aria-hidden
      className={cn('block [&>svg]:block [&>svg]:size-full', className)}
      dangerouslySetInnerHTML={{ __html: benefitArtSvg(art, uid) }}
    />
  );
}

export interface CardLook {
  title: string;
  offer: BenefitOffer;
  percent: number | null;
  minSpend: number | null;
  maxOff: number | null;
  currency: string;
  worth: { amount: number; currency: string } | null;
  art: BenefitArt;
  colors: [string, string];
  pictureId: string | null;
  tag: BenefitTag;
  brand: { name: string; color: string; logoId: string | null; logoAllowed: boolean } | null;
}
/** The card as members see it. */
export function OfferCard({ look: v, small }: { look: CardLook; small?: boolean }) {
  const big = offerBig(v, v.worth);
  return (
    <div
      className={cn(
        'relative isolate aspect-[1.586] w-full overflow-hidden text-white shadow-[0_12px_20px_#1c12333d,inset_0_1px_0_#fff8]',
        small ? 'rounded-lg' : 'rounded-[18px]',
      )}
      style={{ background: `linear-gradient(130deg, ${v.colors[0]}, ${v.colors[1]})` }}
    >
      <span
        aria-hidden
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 100% 110%,#ffffff40 0 28%,transparent 28.5%),radial-gradient(circle at 100% 110%,#ffffff24 0 46%,transparent 46.5%)',
        }}
      />
      {v.pictureId ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={`/benefits/picture/${v.pictureId}`}
          alt=""
          className="absolute inset-y-0 right-0 h-full w-[58%] object-cover [mask-image:linear-gradient(90deg,transparent,#000_35%)]"
        />
      ) : (
        <Art
          art={v.art}
          className="absolute -bottom-[13%] -right-[8%] w-[62%] drop-shadow-[0_8px_7px_#0005]"
        />
      )}
      <span
        aria-hidden
        className="absolute inset-0"
        style={{ background: 'linear-gradient(115deg,#ffffff55 0,#fff0 34%,#fff0 62%,#ffffff22 80%,#fff0)' }}
      />
      {small ? (
        <b className="absolute bottom-1 left-1.5 text-[13px] font-black leading-none">{big}</b>
      ) : (
        <>
          <span className="absolute left-3.5 right-3.5 top-3 flex items-center gap-2 text-[14px] font-bold">
            {v.brand ? (
              <>
                <span className="grid size-7 shrink-0 place-items-center overflow-hidden rounded-lg bg-white text-[14px] font-black text-slate-900">
                  {v.brand.logoId && v.brand.logoAllowed ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={`/benefits/picture/${v.brand.logoId}`}
                      alt=""
                      className="size-full object-contain"
                    />
                  ) : (
                    v.brand.name.charAt(0).toUpperCase()
                  )}
                </span>
                <span className="truncate">{v.brand.name}</span>
              </>
            ) : null}
            {BENEFIT_TAG_LABELS[v.tag] ? (
              <span className="ml-auto shrink-0 rounded-full bg-black/35 px-2 py-0.5 text-[11px]">
                {BENEFIT_TAG_LABELS[v.tag]}
              </span>
            ) : null}
          </span>
          <span className="absolute bottom-3 left-3.5 max-w-[62%] leading-none">
            <span className="text-[12px]">{BENEFIT_OFFER_LABELS[v.offer]}</span>
            <b className="mt-1 block text-[30px] font-black leading-[1.02]">
              {big || <span className="line-clamp-2 text-[19px]">{v.title || 'Title'}</span>}
            </b>
          </span>
        </>
      )}
    </div>
  );
}
/** The card in a small list, with what is written under it. */
export function OfferPreview({ look, points }: { look: CardLook; points: number }) {
  const more = offerSmall(look);
  return (
    <div className="rounded-3xl bg-[#2a1259] p-4 text-white">
      <p className="mb-3 text-[13px] font-semibold">Members see this</p>
      <OfferCard look={look} />
      <div className="mt-3 flex items-center justify-between gap-3 text-[13px]">
        <span className="min-w-0">
          <b className="block truncate text-[14px]">{look.title || 'Title'}</b>
          <span className="block text-[#dccff7]">{more || BENEFIT_OFFER_LABELS[look.offer]}</span>
          <b>{points ? `${points.toLocaleString('en-IN')} points` : 'Free'}</b>
        </span>
        <span aria-hidden className="shrink-0 rounded-full bg-[#e5195f] px-3.5 py-2 text-[13px] font-bold">
          {look.offer === 'deal' ? 'View offer' : 'Redeem now'}
        </span>
      </div>
    </div>
  );
}

/** The wheel members see; every result has a slice of the same size, its real chance stands beside it. */
export function Wheel({ parts, size }: { parts: WheelPart[]; size: number }) {
  const uid = useUid();
  const { back, disc, front } = wheelSvg(parts, uid);
  return (
    <span aria-hidden className="relative block shrink-0" style={{ width: size, height: (size * 452) / 400 }}>
      {[back, disc, front].map((html, i) => (
        <span
          key={i}
          className="absolute inset-0 [&>svg]:block [&>svg]:size-full [&>svg]:overflow-visible"
          dangerouslySetInnerHTML={{ __html: html }}
        />
      ))}
    </span>
  );
}
