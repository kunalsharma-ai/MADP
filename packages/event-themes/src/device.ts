/** Two choices that belong to the device and not to the member: they are kept in the browser. */
const KEYS = { still: 'evt-paused', light: 'evt-light' } as const;
export type DeviceChoice = keyof typeof KEYS;
const CHANGED = 'evt-device';
const memory: Partial<Record<string, string>> = {};

export const kept = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(key) ?? memory[key] ?? null;
    } catch {
      return memory[key] ?? null;
    }
  },
  set(key: string, value: string) {
    // In a private window the choice lasts until the page closes.
    memory[key] = value;
    try {
      localStorage.setItem(key, value);
    } catch {
      /* see above */
    }
  },
};
/** `still`: backgrounds, colours and icons stay, nothing moves. `light`: no evening colours on nights. */
export const deviceChoice = (name: DeviceChoice) => kept.get(KEYS[name]) === '1';
export function setDeviceChoice(name: DeviceChoice, on: boolean) {
  kept.set(KEYS[name], on ? '1' : '0');
  window.dispatchEvent(new Event(CHANGED));
}
export function onDeviceChoice(f: () => void): () => void {
  window.addEventListener(CHANGED, f);
  return () => window.removeEventListener(CHANGED, f);
}
