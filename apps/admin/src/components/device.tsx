import { Laptop, Monitor, Smartphone, Tablet } from 'lucide-react';
import { DEVICE_LABELS, type DeviceKind } from '@madp/contracts';

const ICON = { mobile: Smartphone, tablet: Tablet, laptop: Laptop, desktop: Monitor } as const;
const TINT: Record<DeviceKind, string> = {
  mobile: '#6366f1',
  tablet: '#ec4899',
  laptop: '#0ea5e9',
  desktop: '#10b981',
};

/** The device a member last used, with its picture; a dash until their next visit to the panel. */
export function DeviceName({
  kind,
  seenAt,
}: {
  kind: string | null | undefined;
  seenAt?: string | null | undefined;
}) {
  const Icon = ICON[kind as DeviceKind];
  if (!Icon)
    return (
      <span className="text-fg-3" title="Known after the member's next visit">
        —
      </span>
    );
  return (
    <span
      className="inline-flex items-center gap-1.5 font-medium"
      title={seenAt ? `Last seen on ${new Date(seenAt).toISOString().slice(0, 10)}` : undefined}
    >
      <Icon className="size-4" style={{ color: TINT[kind as DeviceKind] }} aria-hidden />
      {DEVICE_LABELS[kind as DeviceKind]}
    </span>
  );
}
