'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { LU_AUDIO_BYTES, LU_VOICES, type LuAudioRow } from '@madp/contracts';
import { checkVoiceAction, dropVoiceAction } from '@/app/language-actions';
import { Badge, Card, CardHeader, btn, input } from '@/components/ui';
import { Choose, Drop, Field, useDo } from '../../library/lib';

const NEW = { kind: 'native' as LuAudioRow['kind'], speaker: '', licence: '', source: '' };

/** Recordings of one word or sentence. Members hear one only after somebody listened to it and approved it. */
export function Voices({ id, rows, add, check, drop }: { id: string; rows: LuAudioRow[]; add: boolean; check: boolean; drop: boolean }) {
  const [file, setFile] = useState<File | null>(null);
  const [a, setA] = useState(NEW);
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const { pending, run } = useDo();
  const send = async () => {
    if (!file) return;
    if (file.size > LU_AUDIO_BYTES) return void toast.error('Use a recording under 900 KB');
    setBusy(true);
    try {
      const r = await fetch(`/languages/voice?${new URLSearchParams({ entry: id, ...a })}`, {
        method: 'POST',
        headers: { 'x-madp-upload': '1', 'content-type': 'application/octet-stream' },
        body: file,
      });
      if (!r.ok) {
        const b = (await r.json().catch(() => ({}))) as { message?: string };
        return void toast.error(b.message ?? 'The recording was not kept');
      }
      toast.success('Recording added. Listen to it and approve it.');
      setFile(null);
      router.refresh();
    } catch {
      toast.error('The recording was not sent. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };
  const text = (k: 'speaker' | 'licence' | 'source', label: string) => (
    <Field label={label} must>
      <input className={input} required value={a[k]} onChange={(e) => setA({ ...a, [k]: e.target.value })} />
    </Field>
  );
  return (
    <Card>
      <CardHeader title="Voices" hint="Without one, members hear the voice of their device, and it says so" />
      <div className="grid gap-4 px-5 py-4 text-[13px]">
        {rows.map((v) => (
          <div key={v.id} className="grid gap-2 rounded-xl border border-border p-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={v.kind === 'native' ? 'teal' : 'neutral'}>{LU_VOICES[v.kind]}</Badge>
              <Badge tone={v.ok ? 'teal' : 'warn'}>{v.ok ? 'Approved' : 'Not approved yet'}</Badge>
            </div>
            <audio controls preload="none" src={`/languages/voice/${v.id}`} className="h-9 w-full" />
            <p className="text-[12px] text-fg-3">
              {v.speaker} · {v.licence} · {v.source}
            </p>
            <div className="flex gap-2">
              {check ? (
                <button type="button" className={btn.secondary} disabled={pending} onClick={() => run(() => checkVoiceAction(v.id, !v.ok), v.ok ? 'Members don’t hear it any more' : 'Members hear it now')}>
                  {v.ok ? 'Stop' : 'Approve'}
                </button>
              ) : null}
              {drop ? (
                <button type="button" className={btn.ghost} disabled={pending} onClick={() => run(() => dropVoiceAction(v.id), 'Recording deleted')}>
                  Delete
                </button>
              ) : null}
            </div>
          </div>
        ))}
        {add ? (
          <form
            className="grid gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            <Drop label="Add a recording" hint="MP3, M4A, OGG, WebM or WAV, up to 900 KB" accept="audio/*" files={file ? [file] : []} onFiles={(f) => setFile(f[0] ?? null)} />
            {file ? (
              <>
                <Field label="Whose voice" must hint="Never call a computer voice a native speaker: members rely on it.">
                  <Choose value={a.kind} onChange={(v) => setA({ ...a, kind: v as LuAudioRow['kind'] })}>
                    {Object.entries(LU_VOICES).map(([k, n]) => (
                      <option key={k} value={k}>
                        {n}
                      </option>
                    ))}
                  </Choose>
                </Field>
                {text('speaker', 'Speaker, or name of the voice')}
                {text('licence', 'Licence')}
                {text('source', 'Where it comes from')}
                <button className={btn.primary} disabled={busy}>
                  {busy ? 'Sending…' : 'Add the recording'}
                </button>
              </>
            ) : null}
          </form>
        ) : null}
      </div>
    </Card>
  );
} // prettier-ignore
