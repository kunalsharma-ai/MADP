import { z } from 'zod';

/**
 * The device a member last used, as the panel's member area reported it (Panel API Contract 1.24.0). A browser does not
 * say "laptop": a battery in use is the only sign, so a laptop on full charge may count as desktop.
 */
export const DEVICE_KINDS = ['mobile', 'tablet', 'laptop', 'desktop'] as const;
export const DeviceKind = z.enum(DEVICE_KINDS);
export type DeviceKind = z.infer<typeof DeviceKind>;
export const DEVICE_LABELS: Record<DeviceKind | 'unknown', string> = {
  mobile: 'Mobile',
  tablet: 'Tablet',
  laptop: 'Laptop',
  desktop: 'Desktop',
  unknown: 'Not known yet',
};
export const DEVICE_SYSTEMS = ['Android', 'iOS', 'Windows', 'macOS', 'ChromeOS', 'Linux', 'Other'] as const;
export const DeviceOs = z.enum(DEVICE_SYSTEMS);
export type DeviceOs = z.infer<typeof DeviceOs>;
