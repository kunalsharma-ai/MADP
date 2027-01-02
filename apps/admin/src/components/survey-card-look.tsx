import { ArrowRight, Clock, Coins, FileText, Star } from 'lucide-react';

export interface SurveyCardLook {
  panel: string;
  name: string | null;
  minutes: number | null;
  points: number | null;
}

/** A Supply360 survey drawn the way each panel's Surveys page draws it. A likeness, not a photo of the member's screen. */
export function SurveyCardLook({ panel, name, minutes, points }: SurveyCardLook) {
  const title = name ?? 'Survey';
  const time = minutes ? `~${minutes} min` : null;
  const pts = points ? points.toLocaleString('en-US') : null;
  if (panel === 't2o')
    return (
      <div
        className="relative max-w-sm overflow-hidden rounded-2xl p-4 text-white shadow-lg"
        style={{ background: 'linear-gradient(145deg,#1f4bb8 0%,#3d5fb4 40%,#6f7183 72%,#2f93b5 120%)' }}
      >
        <span className="absolute top-3 -right-8 rotate-45 bg-amber-300 px-9 py-0.5 text-[10px] font-bold tracking-wide text-slate-800">
          NEW
        </span>
        <div className="flex gap-3">
          <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-white/25">
            <Star className="size-8 fill-amber-300 text-amber-300" aria-hidden />
          </span>
          <div className="min-w-0 pr-8">
            <p className="text-[16px] leading-snug font-bold break-words">{title}</p>
            {time ? (
              <p className="mt-1 flex items-center gap-1 text-[12px] text-white/90">
                <Clock className="size-3.5" aria-hidden /> {time}
              </p>
            ) : null}
            {pts ? (
              <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-black/25 px-2.5 py-0.5 text-[13px] font-bold text-amber-200">
                <Coins className="size-3.5" aria-hidden /> +{pts}
              </span>
            ) : null}
          </div>
        </div>
        <div className="mt-4 flex items-center justify-between border-t border-white/30 pt-3 text-[13px]">
          <span>Paid survey</span>
          <span className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 font-bold text-blue-800">
            Start survey <ArrowRight className="size-4" aria-hidden />
          </span>
        </div>
      </div>
    );
  if (panel === 'mfr')
    return (
      <div className="max-w-xs rounded-3xl border border-fuchsia-200 bg-white p-2.5 text-slate-900 shadow-lg">
        <div
          className="relative grid h-28 place-items-center rounded-2xl"
          style={{ background: 'linear-gradient(135deg,#e2508f,#a63fc0 55%,#7a35ea)' }}
        >
          <span className="absolute top-2 left-2 rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-pink-700">
            New
          </span>
          {pts ? (
            <span className="absolute top-2 right-2 inline-flex items-center gap-1 rounded-lg bg-white px-2 py-0.5 text-[12px] font-bold">
              <Coins className="size-3.5 text-amber-500" aria-hidden /> +{pts}
            </span>
          ) : null}
          <span className="grid size-16 place-items-center rounded-full bg-white/30">
            <FileText className="size-8 text-white" aria-hidden />
          </span>
        </div>
        <div className="px-1.5 pt-3">
          <p className="text-[15px] leading-snug font-bold break-words">{title}</p>
          {time ? (
            <span className="mt-2 inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-0.5 text-[12px] font-medium text-slate-600">
              <Clock className="size-3.5" aria-hidden /> {time}
            </span>
          ) : null}
        </div>
        <div className="mt-3 flex items-center justify-between border-t border-dashed border-slate-200 px-1.5 pt-2.5 pb-1 text-[12px]">
          <span className="text-slate-500">Paid survey</span>
          <span
            className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 font-bold text-white"
            style={{ background: 'linear-gradient(90deg,#c3287f,#7a2fe0)' }}
          >
            Start survey <ArrowRight className="size-3.5" aria-hidden />
          </span>
        </div>
      </div>
    );
  return (
    <div className="relative max-w-md overflow-hidden rounded-3xl border border-sky-100 bg-white p-5 text-slate-900 shadow-lg">
      <span
        className="absolute -top-10 -right-10 size-32 rounded-full bg-indigo-300/50 blur-2xl"
        aria-hidden
      />
      <p className="flex items-center gap-2 text-[11px] font-semibold tracking-[0.14em] text-slate-600">
        <span className="size-2 rounded-full bg-orange-500 ring-4 ring-orange-100" aria-hidden />
        PARTNER SURVEY
      </p>
      <p className="mt-3 text-[18px] leading-snug font-semibold break-words">{title}</p>
      <div className="mt-3 flex flex-wrap gap-2 text-[13px] font-semibold">
        {pts ? (
          <span
            className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-amber-950"
            style={{ background: 'linear-gradient(90deg,#ffd15c,#ffb02e)' }}
          >
            <Coins className="size-3.5" aria-hidden /> {pts} pts
          </span>
        ) : null}
        {time ? (
          <span
            className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-cyan-950"
            style={{ background: 'linear-gradient(90deg,#6ff0df,#35c3f5)' }}
          >
            <Clock className="size-3.5" aria-hidden /> {time}
          </span>
        ) : null}
      </div>
      <span
        className="mt-4 inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-[14px] font-semibold text-white"
        style={{ background: 'linear-gradient(90deg,#e0213a,#fb7a1c)' }}
      >
        Start survey <ArrowRight className="size-4" aria-hidden />
      </span>
    </div>
  );
}
