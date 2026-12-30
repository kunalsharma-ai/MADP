import { CP_IMAGE_TYPES, CP_PIECE_BYTES, CP_VIDEO_TYPES, type CpMediaStart } from '@madp/contracts';
import { finishPostFileAction, startPostFileAction } from '@/app/connect-actions';

export interface ReadFile {
  kind: 'image' | 'video';
  mimeType: CpMediaStart['mimeType'];
  width: number;
  height: number;
  seconds: number | null;
  /** The still picture a video shows before it plays. */
  poster: { blob: Blob; width: number; height: number } | null;
}

const waitFor = (el: HTMLElement, event: string) =>
  new Promise<void>((ok, no) => {
    const t = setTimeout(() => no(new Error('This video could not be read')), 20_000);
    const end = (f: () => void) => () => {
      clearTimeout(t);
      f();
    };
    el.addEventListener(event, end(ok), { once: true });
    el.addEventListener(
      'error',
      end(() => no(new Error('This video can’t be played in a browser. Save it as MP4 (H.264).'))),
      { once: true },
    );
  });

/** Size, length and a still picture, read in the browser before anything is sent. */
export async function readFile(file: File, url: string): Promise<ReadFile> {
  if ((CP_IMAGE_TYPES as readonly string[]).includes(file.type)) {
    const img = await createImageBitmap(file).catch(() => {
      throw new Error('This picture could not be read');
    });
    const { width, height } = img;
    img.close();
    return {
      kind: 'image',
      mimeType: file.type as ReadFile['mimeType'],
      width,
      height,
      seconds: null,
      poster: null,
    };
  }
  if (!(CP_VIDEO_TYPES as readonly string[]).includes(file.type))
    throw new Error('Use a JPG, PNG, WebP or GIF picture, or an MP4 or WebM video');
  const v = document.createElement('video');
  v.muted = true;
  v.playsInline = true;
  v.preload = 'auto';
  const ready = waitFor(v, 'loadeddata');
  v.src = url;
  await ready;
  const { videoWidth: width, videoHeight: height } = v;
  if (!width || !height) throw new Error('This file has sound but no picture');
  const seconds = Number.isFinite(v.duration) ? v.duration : null;
  if (seconds) {
    const seen = waitFor(v, 'seeked');
    v.currentTime = Math.min(1, seconds / 4);
    await seen;
  }
  const k = Math.min(1, 1080 / Math.max(width, height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(width * k));
  c.height = Math.max(1, Math.round(height * k));
  c.getContext('2d')?.drawImage(v, 0, 0, c.width, c.height);
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.85));
  v.removeAttribute('src');
  v.load();
  return {
    kind: 'video',
    mimeType: file.type as ReadFile['mimeType'],
    width,
    height,
    seconds,
    poster: blob && { blob, width: c.width, height: c.height },
  };
}

/** Sends one file in parts under 1 MB, three at a time; a part that fails is tried again. */
export async function sendFile(
  blob: Blob,
  about: Omit<CpMediaStart, 'size'>,
  signal: AbortSignal,
  progress: (share: number) => void = () => undefined,
): Promise<string> {
  const s = await startPostFileAction({ ...about, size: blob.size });
  if (!s.ok) throw new Error(s.error);
  let next = 0;
  let done = 0;
  const send = async (n: number) => {
    for (let go = 1; ; go++) {
      signal.throwIfAborted();
      const r = await fetch(`/connect/community-posts/send/${s.mediaId}/${n}`, {
        method: 'POST',
        signal,
        headers: { 'x-madp-upload': '1', 'content-type': 'application/octet-stream' },
        body: blob.slice(n * CP_PIECE_BYTES, (n + 1) * CP_PIECE_BYTES),
      }).catch(() => null);
      if (r?.ok) return;
      const busy = !r || r.status >= 500 || r.status === 429;
      if (!busy || go === 4) {
        const b = (await r?.json().catch(() => null)) as { message?: string } | null;
        throw new Error(b?.message ?? 'The connection broke. Try again.');
      }
      await new Promise((w) => setTimeout(w, go * 1500));
    }
  };
  const line = async () => {
    while (next < s.pieces) {
      await send(next++);
      progress(++done / s.pieces);
    }
  };
  await Promise.all(Array.from({ length: Math.min(3, s.pieces) }, line));
  const f = await finishPostFileAction(s.mediaId);
  if (!f.ok) throw new Error(f.error);
  return s.mediaId;
}
