import { CN_PICTURE_BYTES, CONNECT_COUNTRIES } from '@madp/contracts';
import { countryName } from '@/components/country';

const languages = new Intl.DisplayNames(['en'], { type: 'language' });
export const langName = (id: string) => {
  try {
    return languages.of(id) ?? id;
  } catch {
    return id;
  }
};
export const COUNTRIES: [string, string][] = CONNECT_COUNTRIES.map((c): [string, string] => [
  c,
  countryName(c),
]).sort((a, b) => a[1].localeCompare(b[1]));
export const pictureUrl = (id: string) => `/connect/news/picture/${id}`;
export const httpsOf = (v: string) => {
  const u = v.trim();
  return !u || /^[a-z][a-z\d+.-]*:/i.test(u) ? u : `https://${u}`;
};

const LONGEST = 1600;
/**
 * Any picture a browser can read becomes a JPEG small enough to send in one go. Drawing it again also leaves out what
 * cameras write into a file, such as the place it was taken.
 */
export async function readyPicture(file: File): Promise<{ blob: Blob; w: number; h: number }> {
  if (!/^image\/(jpeg|png|webp|avif)$/.test(file.type)) throw new Error('Use a JPG, PNG or WebP picture');
  const img = await createImageBitmap(file).catch(() => {
    throw new Error('This picture could not be read');
  });
  try {
    let k = Math.min(1, LONGEST / Math.max(img.width, img.height));
    for (const quality of [0.86, 0.78, 0.7, 0.6]) {
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.width * k));
      c.height = Math.max(1, Math.round(img.height * k));
      const g = c.getContext('2d')!;
      g.fillStyle = '#fff';
      g.fillRect(0, 0, c.width, c.height);
      g.drawImage(img, 0, 0, c.width, c.height);
      const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', quality));
      if (blob && blob.size <= CN_PICTURE_BYTES) return { blob, w: c.width, h: c.height };
      k *= 0.85;
    }
  } finally {
    img.close();
  }
  throw new Error('This picture is too large. Use a smaller one.');
}
export async function sendPicture(p: { blob: Blob; w: number; h: number }): Promise<string> {
  const r = await fetch(`/connect/news/picture?w=${p.w}&h=${p.h}`, {
    method: 'POST',
    headers: { 'x-madp-upload': '1', 'content-type': 'application/octet-stream' },
    body: p.blob,
  }).catch(() => null);
  const b = (await r?.json().catch(() => null)) as { id?: string; message?: string } | null;
  if (!r?.ok || !b?.id) throw new Error(b?.message ?? 'The connection broke. Try again.');
  return b.id;
}
