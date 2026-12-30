import { CONNECT_SUPPORT_FILE_BYTES, type ConnectSupportFile } from '@madp/contracts';

export const fileSize = (n: number) =>
  n < 1_000_000 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1_048_576).toFixed(1)} MB`;

/** Sends a file for the next answer in `chat`, or for the message to everybody. Throws words for the admin. */
export async function sendFile(chat: string | 'everybody', file: File): Promise<ConnectSupportFile> {
  if (file.size > CONNECT_SUPPORT_FILE_BYTES)
    throw new Error(`Files can be up to 1 MB. This one is ${(file.size / 1_048_576).toFixed(1)} MB.`);
  const r = await fetch(`/connect-support/send?${new URLSearchParams({ chat, name: file.name })}`, {
    method: 'POST',
    headers: { 'x-madp-upload': '1', 'content-type': 'application/octet-stream' },
    body: file,
  });
  const body = (await r.json().catch(() => ({}))) as ConnectSupportFile & { message?: string };
  if (!r.ok) throw new Error(body.message ?? 'The file could not be added. Try again.');
  return body;
}
