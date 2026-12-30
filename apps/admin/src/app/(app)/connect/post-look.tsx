'use client';

import { useSyncExternalStore } from 'react';
import {
  Briefcase,
  Gift,
  Globe,
  GraduationCap,
  HeartHandshake,
  HeartPulse,
  Link2,
  Megaphone,
  Play,
  ShoppingBag,
  Sparkles,
  Star,
  Stethoscope,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';
import { CP_COLORS, type CpColor, type CpCommunity, type CpIcon } from '@madp/contracts';

export const CP_ICON: Record<CpIcon, LucideIcon> = {
  users: UsersRound,
  'shopping-bag': ShoppingBag,
  briefcase: Briefcase,
  stethoscope: Stethoscope,
  'heart-handshake': HeartHandshake,
  'heart-pulse': HeartPulse,
  megaphone: Megaphone,
  sparkles: Sparkles,
  gift: Gift,
  'graduation-cap': GraduationCap,
  globe: Globe,
  star: Star,
};
export const cpGradient = (c: CpColor) => `linear-gradient(135deg, ${CP_COLORS[c][0]}, ${CP_COLORS[c][1]})`;

export function CommunityTile({
  c,
  size = 40,
}: {
  c: Pick<CpCommunity, 'icon' | 'color'> | null;
  size?: number;
}) {
  const Icon = c ? CP_ICON[c.icon] : Megaphone;
  return (
    <span
      aria-hidden
      className="grid shrink-0 place-items-center rounded-2xl text-white shadow-soft"
      style={{
        width: size,
        height: size,
        background: c ? cpGradient(c.color) : 'linear-gradient(135deg, #E11D48, #7C3AED)',
      }}
    >
      <Icon style={{ width: size * 0.46, height: size * 0.46 }} />
    </span>
  );
}

export const fileUrl = (id: string) => `/connect/community-posts/media/${id}`;

const never = () => () => undefined;
/** A time on the admin's own clock: times are chosen on it as well. */
export function LocalTime({ at }: { at: string }) {
  const text = useSyncExternalStore(
    never,
    () => new Date(at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }),
    () => '',
  );
  return <time dateTime={at}>{text}</time>;
}

export interface LookFile {
  kind: 'image' | 'video';
  url: string;
  posterUrl: string | null;
  alt: string;
}
/** How a member sees it: the same parts in the same order as in SampConnect. */
export function PostLook({
  name,
  tile,
  reel,
  title,
  text,
  files,
  links,
}: {
  name: string;
  tile: Pick<CpCommunity, 'icon' | 'color'> | null;
  reel: boolean;
  title: string;
  text: string;
  files: LookFile[];
  links: { label: string; url: string }[];
}) {
  const f = files[0];
  return (
    <div className="mx-auto w-full max-w-[340px] overflow-hidden rounded-[28px] border border-border bg-surface shadow-soft">
      <div className="flex items-center gap-2.5 px-4 pt-4">
        <CommunityTile c={tile} size={36} />
        <span className="min-w-0">
          <span className="block truncate text-[13px] font-semibold">{name}</span>
          <span className="text-[11.5px] text-fg-3">SampConnect · just now</span>
        </span>
      </div>
      {title || text ? (
        <div className="grid gap-1 px-4 pt-3">
          {title ? <p className="break-words text-[15px] font-bold leading-snug">{title}</p> : null}
          {text ? (
            <p className="line-clamp-[9] whitespace-pre-wrap break-words text-[13px] text-fg-2">{text}</p>
          ) : null}
        </div>
      ) : null}
      {f ? (
        <div
          className={`mt-3 bg-slate-900 ${reel ? 'mx-auto aspect-[9/16] max-h-[420px] overflow-hidden rounded-2xl' : ''}`}
        >
          {f.kind === 'video' ? (
            <video
              key={f.url}
              src={f.url}
              poster={f.posterUrl ?? undefined}
              controls
              playsInline
              preload="none"
              aria-label={f.alt || 'Video'}
              className={`w-full ${reel ? 'h-full object-cover' : 'max-h-80'}`}
            />
          ) : (
            <div className={files.length > 1 ? 'grid grid-cols-2 gap-0.5' : ''}>
              {files.slice(0, 4).map((x, i) => (
                <span key={x.url} className="relative block">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={x.url}
                    alt={x.alt}
                    className={`w-full ${files.length > 1 ? 'aspect-square object-cover' : 'max-h-80 object-contain'}`}
                  />
                  {i === 3 && files.length > 4 ? (
                    <span className="absolute inset-0 grid place-items-center bg-black/50 text-xl font-bold text-white">
                      +{files.length - 4}
                    </span>
                  ) : null}
                </span>
              ))}
            </div>
          )}
        </div>
      ) : reel ? (
        <div className="mx-auto mt-3 grid aspect-[9/16] max-h-[300px] place-items-center rounded-2xl bg-surface-2 text-fg-3">
          <Play className="size-8" aria-hidden />
        </div>
      ) : null}
      {links.length ? (
        <div className="grid gap-1.5 px-4 pt-3">
          {links.map((l, i) => (
            <span
              key={i}
              className="flex items-center gap-2 truncate rounded-xl border border-border px-3 py-2 text-[12.5px] font-semibold text-accent"
            >
              <Link2 className="size-4 shrink-0" aria-hidden />
              <span className="truncate">{l.label || l.url}</span>
            </span>
          ))}
        </div>
      ) : null}
      <p className="mt-3 border-t border-border px-4 py-3 text-[12px] text-fg-3">
        Like · Comment · Share in SampConnect · Save · Pin
      </p>
    </div>
  );
}
