import { BrandLogo } from '@/components/brand-logo';
import { MadpLogo } from '@/components/madp-logo';

/** The dark half of the sign-in, two-factor and invitation pages: the logo drawing itself, and what MADP is. */
export function BrandSide() {
  return (
    <div className="relative hidden overflow-hidden bg-[#0a0b24] p-12 text-[#c7cdf0] lg:flex lg:flex-col lg:justify-between">
      <div
        className="absolute inset-0 bg-[radial-gradient(60%_60%_at_80%_30%,#3b2a9e,transparent_70%),radial-gradient(55%_55%_at_100%_100%,#0b6f7a,transparent_70%)]"
        aria-hidden
      />
      <MadpLogo
        size={420}
        motion="live"
        label=""
        className="pointer-events-none absolute -bottom-20 -right-16 opacity-25"
      />
      <div className="relative flex items-center gap-3">
        <MadpLogo size={52} motion="draw" label="" />
        <span className="text-2xl font-extrabold tracking-tight text-white">MADP</span>
      </div>
      <div className="relative max-w-lg">
        <p className="text-[clamp(28px,2.8vw,42px)] font-bold leading-[1.12] tracking-tight text-white">
          One trusted view of every audience, across three panels.
        </p>
        <ul className="mt-7 flex flex-wrap gap-5">
          {(['t2o', 'mfr', 'mho'] as const).map((p) => (
            <li key={p} className="grid size-20 place-items-center rounded-full bg-white">
              <BrandLogo panel={p} size={62} />
            </li>
          ))}
        </ul>
      </div>
      <p className="relative text-xs text-[#a9b0d8]">
        Frequent Research Fieldwork Solutions Pvt. Ltd. · Authorised staff only. Access is logged.
      </p>
    </div>
  );
}
