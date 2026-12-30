'use client';

import {
  CONNECT_SUPPORT_FILE_KINDS,
  type ConnectSupportAdmin,
  type ConnectSupportFile,
} from '@madp/contracts';
import { Paperclip, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import { toast } from 'sonner';
import { PlaceholderWarning, unfilled } from '@/components/placeholder-warning';
import { btn, input } from '@/components/ui';
import {
  supportAssignAction,
  supportReactAction,
  supportReplyAction,
  supportStateAction,
  supportVoteAction,
} from './actions';
import { fileSize, sendFile } from './files';

const EVERY_MS = 20_000;

/** New questions and answers without a reload, only while somebody looks at the screen. */
export function KeepFresh() {
  const router = useRouter();
  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') router.refresh();
    }, EVERY_MS);
    return () => clearInterval(id);
  }, [router]);
  return null;
}

/** Keeps the newest message in sight, also when one arrives. */
export function Conversation({ newest, children }: { newest: string; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [newest]);
  return (
    <div
      ref={box}
      tabIndex={0}
      role="log"
      aria-label="Conversation"
      className="flex max-h-[32rem] flex-col gap-2 overflow-y-auto px-5 py-4"
    >
      {children}
    </div>
  );
}

type Side = 'member' | 'team';
const EMOJI = ['👍', '❤️', '😊', '🙏', '🎉', '✅'];

/** What both sides think of a message; the team can add one to what the member wrote. */
export function Reactions({
  chat,
  message,
  from,
  reactions,
}: {
  chat: string;
  message: string;
  from: Side;
  reactions: { member?: string; team?: string };
}) {
  const [pending, start] = useTransition();
  const set = (emoji: string | null) =>
    start(async () => {
      const r = await supportReactAction(chat, message, emoji);
      if (!r.ok) toast.error(r.error);
    });
  return (
    <div className="mt-1 flex flex-wrap items-center gap-1 text-[13px]">
      {reactions.member ? <span title="From the member">{reactions.member}</span> : null}
      {from === 'team'
        ? null
        : EMOJI.map((e) => (
            <button
              key={e}
              type="button"
              disabled={pending}
              aria-pressed={reactions.team === e}
              aria-label={`React with ${e}`}
              onClick={() => set(reactions.team === e ? null : e)}
              className={`rounded-full px-1 transition hover:bg-surface ${
                reactions.team === e ? 'bg-accent-soft ring-1 ring-accent' : 'opacity-40 hover:opacity-100'
              }`}
            >
              {e}
            </button>
          ))}
    </div>
  );
}

/** A question with answers to pick from. The team answers the member's; its own shows what the member picked. */
export function MemberPoll({
  chat,
  message,
  from,
  poll,
}: {
  chat: string;
  message: string;
  from: Side;
  poll: { question: string; options: string[]; multiple: boolean; chosen: number[] };
}) {
  const [pending, start] = useTransition();
  const pick = (i: number) =>
    start(async () => {
      const on = poll.chosen.includes(i);
      const next = poll.multiple
        ? on
          ? poll.chosen.filter((x) => x !== i)
          : [...poll.chosen, i]
        : on
          ? []
          : [i];
      const r = await supportVoteAction(chat, message, next);
      if (!r.ok) toast.error(r.error);
    });
  return (
    <div className="flex flex-col gap-1">
      <p className="font-semibold">📊 {poll.question}</p>
      {poll.options.map((o, i) => (
        <button
          key={o}
          type="button"
          disabled={pending || from === 'team'}
          aria-pressed={poll.chosen.includes(i)}
          onClick={() => pick(i)}
          className={`rounded-lg border px-2.5 py-1 text-left ${
            poll.chosen.includes(i) ? 'border-accent bg-accent-soft' : 'border-border bg-surface'
          }`}
        >
          {poll.chosen.includes(i) ? '✓ ' : ''}
          {o}
        </button>
      ))}
    </div>
  );
}

/** A file that is added to the message being written. */
export function FilePick({
  chat,
  file,
  onFile,
  disabled,
}: {
  chat: string;
  file: ConnectSupportFile | null;
  /** The file as SampConnect keeps it, and as it is on this computer. */
  onFile: (f: ConnectSupportFile | null, raw?: File) => void;
  disabled?: boolean;
}) {
  const box = useRef<HTMLInputElement>(null);
  const [adding, setAdding] = useState(false);
  const add = async (f: File) => {
    setAdding(true);
    try {
      onFile(await sendFile(chat, f), f);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'The file could not be added');
    } finally {
      setAdding(false);
    }
  };
  return (
    <span className="inline-flex min-w-0 items-center gap-2 text-[12.5px]">
      <input
        ref={box}
        type="file"
        hidden
        accept={CONNECT_SUPPORT_FILE_KINDS}
        aria-label="Add a file"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void add(f);
        }}
      />
      {file ? (
        <span className="inline-flex min-w-0 items-center gap-1.5 rounded-full border border-border bg-surface-2 py-0.5 pl-2.5 pr-1">
          <Paperclip className="size-3.5 shrink-0" aria-hidden />
          <span className="truncate">
            {file.name} ({fileSize(file.size)})
          </span>
          <button
            type="button"
            className={btn.ghost}
            aria-label="Remove the file"
            onClick={() => onFile(null)}
          >
            <X className="size-3.5" aria-hidden />
          </button>
        </span>
      ) : (
        <button
          type="button"
          className={btn.ghost}
          disabled={disabled || adding}
          onClick={() => box.current?.click()}
        >
          <Paperclip className="size-4" aria-hidden /> {adding ? 'Adding…' : 'Add a file (up to 1 MB)'}
        </button>
      )}
    </span>
  );
}

export function SupportReply({
  id,
  team,
  state,
  assignedTo,
  admins,
  me,
}: {
  id: string;
  team: string;
  state: 'open' | 'closed';
  assignedTo: ConnectSupportAdmin | null;
  admins: ConnectSupportAdmin[];
  me: string;
}) {
  const [text, setText] = useState('');
  const [file, setFile] = useState<ConnectSupportFile | null>(null);
  const [clientId, setClientId] = useState(() => crypto.randomUUID());
  const [pending, start] = useTransition();
  const left = unfilled(text);
  const ready = (text.trim().length > 0 || !!file) && left.length === 0;
  const send = (close: boolean) =>
    start(async () => {
      const r = await supportReplyAction(id, text.trim(), close, clientId, file?.fileId);
      if (!r.ok) return void toast.error(r.error);
      toast.success(`${close ? 'Sent and resolved' : 'Sent'}: the member sees it from “${team}”`);
      setText('');
      setFile(null);
      setClientId(crypto.randomUUID());
    });
  const set = (to: 'open' | 'closed') =>
    start(async () => {
      const r = await supportStateAction(id, to);
      if (!r.ok) return void toast.error(r.error);
      toast.success(to === 'open' ? 'Open again' : 'Resolved');
    });
  const assign = (to: string | null) =>
    start(async () => {
      const r = await supportAssignAction(id, to);
      if (!r.ok) return void toast.error(r.error);
      const name = admins.find((a) => a.id === to)?.name;
      toast.success(!to ? 'Nobody has this chat now' : to === me ? 'This chat is yours' : `Given to ${name}`);
    });
  return (
    <div className="flex flex-col gap-2 border-t border-border px-5 py-4">
      <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-fg-2">
        <label className="flex items-center gap-2 whitespace-nowrap">
          Assigned to
          <select
            className={`${input} w-auto max-w-56 py-1 text-[12.5px]`}
            value={assignedTo?.id ?? ''}
            disabled={pending}
            onChange={(e) => assign(e.target.value || null)}
          >
            <option value="">Nobody</option>
            {assignedTo && !admins.some((a) => a.id === assignedTo.id) ? (
              <option value={assignedTo.id}>{assignedTo.name} (can’t answer any more)</option>
            ) : null}
            {admins.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
                {a.id === me ? ' (you)' : ''}
              </option>
            ))}
          </select>
        </label>
        {assignedTo?.id !== me && admins.some((a) => a.id === me) ? (
          <button type="button" className={btn.ghost} disabled={pending} onClick={() => assign(me)}>
            Take it
          </button>
        ) : null}
      </div>
      <textarea
        className={`${input} min-h-24`}
        value={text}
        maxLength={2000}
        onChange={(e) => setText(e.target.value)}
        placeholder={`Answer as ${team}. Up to 2,000 characters, emoji too.`}
        aria-label="Answer to the member"
      />
      <PlaceholderWarning left={left} />
      <div className="flex flex-wrap items-center gap-2">
        <FilePick chat={id} file={file} onFile={setFile} disabled={pending} />
        <span className="ml-auto text-[11px] text-fg-3">{text.length}/2000</span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className={btn.primary}
          disabled={pending || !ready}
          onClick={() => send(false)}
        >
          Send
        </button>
        <button
          type="button"
          className={btn.secondary}
          disabled={pending || !ready}
          onClick={() => send(true)}
        >
          Send and resolve
        </button>
        <button
          type="button"
          className={btn.ghost}
          disabled={pending}
          onClick={() => set(state === 'closed' ? 'open' : 'closed')}
        >
          {state === 'closed' ? 'Open again' : 'Resolved, no answer needed'}
        </button>
      </div>
    </div>
  );
}
