'use client';

import { useEffect, useState, useTransition } from 'react';
import { Headset, Undo2 } from 'lucide-react';
import { toast } from 'sonner';
import type { ConnectBroadcastReach, ConnectSupportFile } from '@madp/contracts';
import { PlaceholderWarning, unfilled } from '@/components/placeholder-warning';
import { SmallModal } from '@/components/small-modal';
import { Card, CardHeader, btn, fmt, input, pill } from '@/components/ui';
import { panelName } from '@/lib/panel-names';
import { usePanels } from '@/components/panels-context';
import { broadcastReachAction, broadcastSendAction, broadcastTakeBackAction } from '../actions';
import { FilePick } from '../chat';
import { fileSize } from '../files';

const people = (n: number) => `${fmt(n)} ${n === 1 ? 'member' : 'members'}`;

/** The message as it stands in the member's chat. */
function Preview({
  panel,
  text,
  file,
  picture,
  label,
}: {
  panel: string;
  text: string;
  file: ConnectSupportFile | null;
  /** The picture itself, when the file is one. */
  picture: string | null;
  label: string | null;
}) {
  return (
    <div className="rounded-2xl border border-border bg-surface-2 p-4 text-[13.5px]">
      <p className="mb-2 flex items-center gap-2 text-[13px] font-semibold">
        <span className="grid size-8 place-items-center rounded-full bg-teal-soft text-teal">
          <Headset className="size-4" aria-hidden />
        </span>
        {panel.toUpperCase()} Support Team
      </p>
      <div className="max-w-[92%] rounded-2xl rounded-tl-md border border-border bg-surface px-3.5 py-2.5 shadow-soft">
        {picture ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={picture} alt="" className="mb-1.5 max-h-48 w-full rounded-lg object-cover" />
        ) : null}
        {file ? (
          <p className="mb-1.5 truncate rounded-lg bg-surface-2 px-2.5 py-1.5 text-[12.5px]">
            📎 {file.name} ({fileSize(file.size)})
          </p>
        ) : null}
        <p className="whitespace-pre-wrap break-words">
          {text || <span className="text-fg-3">Your message</span>}
        </p>
        {label ? (
          <span className="mt-2 inline-block rounded-xl bg-accent-soft px-3 py-1.5 text-[12.5px] font-semibold text-accent">
            {label}
          </span>
        ) : null}
      </div>
    </div>
  );
}

export function Composer({ panels, all }: { panels: string[]; all: boolean }) {
  const known = usePanels();
  const [picked, setPicked] = useState<string[]>(panels.length === 1 ? panels : []);
  const [text, setText] = useState('');
  const [file, setFile] = useState<ConnectSupportFile | null>(null);
  const [picture, setPicture] = useState<string | null>(null);
  const pickFile = (f: ConnectSupportFile | null, raw?: File) => {
    if (picture) URL.revokeObjectURL(picture);
    setPicture(raw && f?.mimeType.startsWith('image/') ? URL.createObjectURL(raw) : null);
    setFile(f);
  };
  const [url, setUrl] = useState('');
  const [label, setLabel] = useState('');
  const [clientId, setClientId] = useState(() => crypto.randomUUID());
  const [reach, setReach] = useState<ConnectBroadcastReach | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [sure, setSure] = useState(false);
  const [pending, start] = useTransition();
  const left = unfilled(text);
  const link = url.trim();
  const badLink = link !== '' && !(/^https:\/\/\S+\.\S+/.test(link) && URL.canParse(link));
  const ready =
    picked.length > 0 && (text.trim() !== '' || !!file) && !left.length && !badLink && !!reach?.total;
  const key = picked.join();
  useEffect(() => {
    if (!key) return;
    let on = true;
    void broadcastReachAction(key.split(',')).then((r) => {
      if (!on) return;
      setReach(r.ok ? r.reach : null);
      setProblem(r.ok ? null : r.error);
    });
    return () => {
      on = false;
    };
  }, [key]);
  const toggle = (p: string) => {
    setReach(null);
    setProblem(null);
    setPicked((l) =>
      l.includes(p) ? l.filter((x) => x !== p) : panels.filter((x) => x === p || l.includes(x)),
    );
  };
  const send = () =>
    start(async () => {
      const r = await broadcastSendAction({
        clientId,
        panels: picked,
        text: text.trim(),
        ...(file ? { fileId: file.fileId } : {}),
        ...(link ? { link: { url: link, ...(label.trim() ? { label: label.trim() } : {}) } } : {}),
      });
      if (!r.ok) return void toast.error(r.error);
      toast.success(`On its way to ${people(reach!.total)}`);
      setSure(false);
      setText('');
      pickFile(null);
      setUrl('');
      setLabel('');
      setClientId(crypto.randomUUID());
    });
  const preview = (
    <Preview
      panel={picked[0] ?? panels[0] ?? 't2o'}
      text={text.trim()}
      file={file}
      picture={picture}
      label={link ? label.trim() || 'Open' : null}
    />
  );
  return (
    <Card>
      <CardHeader
        title="New message"
        hint="Nothing is sent until you press Send in the last step and see how many members get it."
      />
      <div className="grid gap-5 px-5 py-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <div className="grid content-start gap-3 text-[13px]">
          <fieldset>
            <legend className="mb-1.5 font-medium">Who gets it</legend>
            <div className="flex flex-wrap gap-2">
              {panels.map((p) => (
                <button
                  key={p}
                  type="button"
                  aria-pressed={picked.includes(p)}
                  className={pill(picked.includes(p))}
                  onClick={() => toggle(p)}
                >
                  {panelName(p, known)}
                  {reach?.panels[p] !== undefined && picked.includes(p) ? ` · ${fmt(reach.panels[p])}` : ''}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-[12px] text-fg-2" aria-live="polite">
              {problem ??
                (!picked.length
                  ? 'Pick one or more panels.'
                  : reach
                    ? `${people(reach.total)} would get it now.`
                    : 'Counting…')}
              {all ? '' : ' To write to more panels, pick “All panels” at the top.'}
            </p>
          </fieldset>
          <label className="grid gap-1">
            Message
            <textarea
              className={`${input} min-h-32`}
              value={text}
              maxLength={2000}
              onChange={(e) => setText(e.target.value)}
              placeholder="What should everybody know? Emoji are fine."
            />
          </label>
          {picked.includes('mho') ? (
            <p className="text-[12px] text-fg-2">
              Keep health out of messages to MHO members, also wishes such as “good health”.
            </p>
          ) : null}
          <PlaceholderWarning left={left} />
          <div className="flex flex-wrap items-center gap-2">
            <FilePick chat="everybody" file={file} onFile={pickFile} disabled={pending} />
            <span className="ml-auto text-[11px] text-fg-3">{text.length}/2000</span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid content-start gap-1">
              Link (optional)
              <input
                className={input}
                value={url}
                maxLength={500}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://"
                aria-invalid={badLink}
              />
              {badLink ? (
                <span className="text-[12px] text-danger">The link must start with https://</span>
              ) : null}
            </label>
            <label className="grid content-start gap-1">
              Words on its button
              <input
                className={input}
                value={label}
                maxLength={40}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="Open"
              />
            </label>
          </div>
          <div>
            <button type="button" className={btn.primary} disabled={!ready} onClick={() => setSure(true)}>
              Check and send
            </button>
          </div>
        </div>
        <div className="grid content-start gap-1.5 text-[13px]">
          <span>As the member sees it</span>
          {preview}
        </div>
      </div>
      {sure && reach ? (
        <SmallModal title={`Send to ${people(reach.total)}?`} onClose={() => setSure(false)}>
          <div className="grid gap-3 text-[13px]">
            <p>
              {picked.map((p) => `${panelName(p, known)}: ${fmt(reach.panels[p] ?? 0)}`).join(' · ')}. It
              starts at once. You can take it back later, but somebody may have read it by then.
            </p>
            {preview}
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" className={btn.secondary} onClick={() => setSure(false)}>
                Change it
              </button>
              <button type="button" className={btn.primary} disabled={pending} onClick={send}>
                {pending ? 'Sending…' : `Send to ${people(reach.total)}`}
              </button>
            </div>
          </div>
        </SmallModal>
      ) : null}
    </Card>
  );
}

export function TakeBack({ id, members }: { id: string; members: number }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const go = () =>
    start(async () => {
      const r = await broadcastTakeBackAction(id);
      if (!r.ok) return void toast.error(r.error);
      toast.success('It is being taken out of every chat');
      setOpen(false);
    });
  return (
    <>
      <button type="button" className={btn.secondary} onClick={() => setOpen(true)}>
        <Undo2 className="size-4" aria-hidden /> Take back
      </button>
      {open ? (
        <SmallModal title="Take this message back?" onClose={() => setOpen(false)}>
          <div className="grid gap-3 text-[13px]">
            <p>
              It disappears from the chats of {people(members)}. Who has read it already keeps knowing it.
              This can’t be undone; you can only send a new message.
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" className={btn.secondary} onClick={() => setOpen(false)}>
                Keep it
              </button>
              <button type="button" className={btn.primary} disabled={pending} onClick={go}>
                Take it back
              </button>
            </div>
          </div>
        </SmallModal>
      ) : null}
    </>
  );
}
