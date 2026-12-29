'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { CONNECT_MAX_FILE_BYTES, type ConnectCommunityView, type ConnectPostView } from '@madp/contracts';
import {
  addMediaAction,
  createPostAction,
  saveCommunityAction,
  updatePostAction,
  type ConnectResult,
} from '@/app/connect-actions';
import { Badge, Card, CardHeader, btn, fmt, fmtDate, input } from '@/components/ui';
import { Chip, flip, useChange } from './parts';

type Place = 'publish' | 'vibe' | 'community';
type Segment = { key: string; label: string };
/** The media address at SampConnect, as the console may load it. */
const shown = (url: string) => `/connect/media/${url.split('/').at(-1)}`;
/** What <input type="datetime-local"> takes, in the admin's own time zone. */
const local = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

function Audience({
  adults,
  teens,
  segments,
  all,
  onChange,
}: {
  adults: boolean;
  teens: boolean;
  segments: string[];
  all: Segment[];
  onChange: (v: { adults: boolean; teens: boolean; segments: string[] }) => void;
}) {
  const v = { adults, teens, segments };
  return (
    <fieldset>
      <legend className="mb-2 text-[13px] font-medium">Who sees it</legend>
      <div className="flex flex-wrap gap-2">
        <Chip on={adults} onClick={() => onChange({ ...v, adults: !adults })}>
          Adults
        </Chip>
        <Chip on={teens} onClick={() => onChange({ ...v, teens: !teens })}>
          Teens
        </Chip>
        <span className="mx-1 self-center text-xs text-fg-3">only these member types:</span>
        {all.map((s) => (
          <Chip
            key={s.key}
            on={segments.includes(s.key)}
            onClick={() => onChange({ ...v, segments: flip(segments, s.key) })}
          >
            {s.label}
          </Chip>
        ))}
      </div>
      <p className="mt-1.5 text-xs text-fg-3">
        No member type picked means everyone. Members never see who else it was for.
      </p>
    </fieldset>
  );
}

export function PostEditor({
  place,
  communities,
  segments,
  post,
  onDone,
}: {
  place: Place;
  communities: ConnectCommunityView[];
  segments: Segment[];
  post?: ConnectPostView;
  onDone?: () => void;
}) {
  const router = useRouter();
  const { pending, run } = useChange();
  const blank = {
    communityId: communities[0]?.communityId ?? '',
    title: '',
    body: '',
    media: [] as ConnectPostView['media'],
    options: [] as string[],
    audience: { adults: true, teens: false, segments: [] as string[] },
    publishAt: '',
    pinned: false,
  };
  const [d, setD] = useState(
    post
      ? {
          communityId: post.communityId ?? '',
          title: post.title,
          body: post.body,
          media: post.media,
          options: post.options.map((o) => o.text),
          audience: post.audience,
          publishAt: local(post.publishAt),
          pinned: post.pinned,
        }
      : blank,
  );
  const [uploading, setUploading] = useState(false);
  const set = (v: Partial<typeof d>) => setD((x) => ({ ...x, ...v }));
  const voted = Boolean(post?.options.some((o) => o.votes));

  const add = async (files: FileList | null) => {
    setUploading(true);
    try {
      for (const f of [...(files ?? [])].slice(0, 6 - d.media.length)) {
        if (f.size > CONNECT_MAX_FILE_BYTES) {
          toast.error(`${f.name} is over 1 MB. Files are never made smaller for you.`);
          continue;
        }
        const bytes = new Uint8Array(await f.arrayBuffer());
        let bin = '';
        for (let i = 0; i < bytes.length; i += 32_768)
          bin += String.fromCharCode(...bytes.subarray(i, i + 32_768));
        const r = await addMediaAction(btoa(bin));
        if (!r.ok) {
          toast.error(`${f.name}: ${r.error}`);
          continue;
        }
        const kind = f.type.startsWith('video/') ? ('video' as const) : ('image' as const);
        setD((x) => ({ ...x, media: [...x.media, { mediaId: r.mediaId, url: r.url, kind }] }));
      }
    } finally {
      setUploading(false);
    }
  };

  const options = d.options.map((o) => o.trim()).filter(Boolean);
  const problem =
    place === 'community' && !d.communityId
      ? 'Make a community first.'
      : !d.audience.adults && !d.audience.teens
        ? 'Choose adults, teens or both.'
        : options.length === 1
          ? 'A vote needs at least two answers.'
          : !d.title.trim() && !d.body.trim() && !d.media.length
            ? 'Write something or add a picture.'
            : null;
  const save = (status: 'draft' | 'published') => {
    const body = {
      title: d.title.trim(),
      body: d.body.trim(),
      mediaIds: d.media.map((m) => m.mediaId),
      audience: d.audience,
      publishAt: d.publishAt ? new Date(d.publishAt).toISOString() : null,
      pinned: d.pinned,
      status,
    };
    const work: () => Promise<ConnectResult> = post
      ? () => updatePostAction(post.postId, { ...body, ...(voted ? {} : { options }) })
      : () =>
          createPostAction({
            ...body,
            options,
            place,
            communityId: place === 'community' ? d.communityId : null,
          });
    const later = body.publishAt && new Date(body.publishAt) > new Date();
    run(
      work,
      status === 'draft' ? 'Kept as a draft' : later ? 'It appears by itself at that time' : 'Published',
      () => {
        if (!post) setD({ ...blank, communityId: d.communityId });
        onDone?.();
        router.refresh();
      },
    );
  };

  return (
    <div className="grid gap-4 px-5 py-4">
      {place === 'community' && !post ? (
        <label className="block max-w-sm text-[13px] font-medium">
          Community
          <select
            className={`${input} mt-1`}
            value={d.communityId}
            onChange={(e) => set({ communityId: e.target.value })}
          >
            {communities.map((c) => (
              <option key={c.communityId} value={c.communityId}>
                {c.emoji} {c.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <label className="block text-[13px] font-medium">
        {place === 'vibe' ? 'Question' : 'Title'}
        <input
          className={`${input} mt-1`}
          maxLength={120}
          value={d.title}
          onChange={(e) => set({ title: e.target.value })}
        />
      </label>
      <label className="block text-[13px] font-medium">
        Text
        <textarea
          rows={4}
          className={`${input} mt-1`}
          maxLength={4000}
          value={d.body}
          onChange={(e) => set({ body: e.target.value })}
        />
      </label>
      <div>
        <p className="mb-2 text-[13px] font-medium">Pictures and videos</p>
        <div className="flex flex-wrap items-center gap-2">
          {d.media.map((m) => (
            <span
              key={m.mediaId}
              className="relative block size-20 overflow-hidden rounded-xl border border-border"
            >
              {m.kind === 'video' ? (
                <video src={shown(m.url)} className="size-full object-cover" muted />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element -- served by our own route, already small
                <img src={shown(m.url)} alt="" className="size-full object-cover" />
              )}
              <button
                type="button"
                aria-label="Take this file out"
                className="absolute right-1 top-1 rounded-full bg-black/60 px-1.5 text-xs text-white"
                onClick={() => set({ media: d.media.filter((x) => x !== m) })}
              >
                ×
              </button>
            </span>
          ))}
          {d.media.length < 6 ? (
            <label className={`${btn.secondary} cursor-pointer`}>
              {uploading ? 'Uploading…' : 'Add'}
              <input
                type="file"
                multiple
                className="sr-only"
                accept="image/png,image/jpeg,image/webp,video/mp4"
                disabled={uploading}
                onChange={(e) => {
                  void add(e.target.files);
                  e.target.value = '';
                }}
              />
            </label>
          ) : null}
          <span className="text-xs text-fg-3">PNG, JPEG, WEBP or MP4, up to 1 MB each, six at most.</span>
        </div>
      </div>
      <fieldset disabled={voted}>
        <legend className="mb-2 text-[13px] font-medium">Vote (optional)</legend>
        <div className="grid max-w-md gap-2">
          {d.options.map((o, i) => (
            <span key={i} className="flex gap-2">
              <input
                className={`${input} py-1.5`}
                maxLength={80}
                aria-label={`Answer ${i + 1}`}
                value={o}
                onChange={(e) => set({ options: d.options.map((x, j) => (j === i ? e.target.value : x)) })}
              />
              <button
                type="button"
                className={btn.ghost}
                onClick={() => set({ options: d.options.filter((_, j) => j !== i) })}
              >
                Remove
              </button>
            </span>
          ))}
          {d.options.length < 6 && !voted ? (
            <button
              type="button"
              className={`${btn.ghost} justify-self-start`}
              onClick={() => set({ options: [...d.options, ''] })}
            >
              + Answer
            </button>
          ) : null}
        </div>
        {voted ? <p className="mt-1 text-xs text-fg-3">People voted already, so the answers stay.</p> : null}
      </fieldset>
      <Audience {...d.audience} all={segments} onChange={(audience) => set({ audience })} />
      <div className="flex flex-wrap items-end gap-5">
        <label className="block text-[13px] font-medium">
          Appears on (empty: now)
          <input
            type="datetime-local"
            className={`${input} mt-1`}
            value={d.publishAt}
            onChange={(e) => set({ publishAt: e.target.value })}
          />
        </label>
        <label className="inline-flex items-center gap-2 pb-2 text-[13px]">
          <input
            type="checkbox"
            className="accent-accent"
            checked={d.pinned}
            onChange={() => set({ pinned: !d.pinned })}
          />
          Keep at the top
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className={btn.primary}
          disabled={pending || uploading || Boolean(problem)}
          onClick={() => save('published')}
        >
          {d.publishAt ? 'Schedule' : 'Publish'}
        </button>
        {post && post.status !== 'draft' ? null : (
          <button
            type="button"
            className={btn.secondary}
            disabled={pending || uploading || Boolean(problem)}
            onClick={() => save('draft')}
          >
            Keep as a draft
          </button>
        )}
        {onDone ? (
          <button type="button" className={btn.ghost} onClick={onDone}>
            Cancel
          </button>
        ) : null}
        {problem ? <span className="text-[12.5px] text-fg-3">{problem}</span> : null}
      </div>
    </div>
  );
}

const TONE = { draft: 'neutral', scheduled: 'accent', published: 'teal', removed: 'danger' } as const;

export function PostRow({
  post,
  communities,
  segments,
  canEdit,
}: {
  post: ConnectPostView;
  communities: ConnectCommunityView[];
  segments: Segment[];
  canEdit: boolean;
}) {
  const { pending, run } = useChange();
  const [edit, setEdit] = useState(false);
  const reactions = Object.entries(post.reactions).filter(([, n]) => n);
  const names = post.audience.segments.map((k) => segments.find((s) => s.key === k)?.label ?? k);
  const community = communities.find((c) => c.communityId === post.communityId);
  const who = [
    ...(post.audience.adults ? ['Adults'] : []),
    ...(post.audience.teens ? ['Teens'] : []),
    ...(names.length ? [`only ${names.join(', ')}`] : []),
  ].join(' · ');
  if (edit)
    return (
      <li>
        <PostEditor
          place={post.place}
          communities={communities}
          segments={segments}
          post={post}
          onDone={() => setEdit(false)}
        />
      </li>
    );
  return (
    <li className="flex flex-wrap items-start gap-4 px-5 py-4">
      {post.media[0] ? (
        <span className="block size-16 shrink-0 overflow-hidden rounded-xl border border-border">
          {post.media[0].kind === 'video' ? (
            <video src={shown(post.media[0].url)} className="size-full object-cover" muted />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element -- served by our own route, already small
            <img src={shown(post.media[0].url)} alt="" className="size-full object-cover" />
          )}
        </span>
      ) : null}
      <div className="min-w-60 flex-1">
        <p className="flex flex-wrap items-center gap-2 text-[13.5px] font-medium">
          {post.title || post.body.slice(0, 80) || 'Picture'}
          <Badge tone={TONE[post.status]}>{post.status}</Badge>
          {post.pinned ? <Badge tone="accent">at the top</Badge> : null}
        </p>
        {post.title && post.body ? (
          <p className="mt-0.5 line-clamp-2 text-[12.5px] text-fg-2">{post.body}</p>
        ) : null}
        <p className="mt-1 text-xs text-fg-3">
          {community ? `${community.emoji} ${community.name} · ` : ''}
          {who} · {fmtDate(post.publishAt ?? post.publishedAt)}
        </p>
        <p className="mt-1 text-xs text-fg-3">
          {reactions.length ? reactions.map(([e, n]) => `${e} ${fmt(n)}`).join('  ') : 'No reactions yet'}
          {post.saves ? ` · saved ${fmt(post.saves)}×` : ''}
          {post.options.length
            ? ` · ${post.options.map((o) => `${o.text}: ${fmt(o.votes ?? 0)}`).join(', ')}`
            : ''}
        </p>
      </div>
      {canEdit ? (
        <span className="flex gap-1.5">
          <button type="button" className={btn.secondary} onClick={() => setEdit(true)}>
            Edit
          </button>
          <button
            type="button"
            className={`${btn.ghost} ${post.status === 'removed' ? '' : 'text-danger'}`}
            disabled={pending}
            onClick={() =>
              run(
                () =>
                  updatePostAction(post.postId, {
                    status: post.status === 'removed' ? 'published' : 'removed',
                  }),
                post.status === 'removed' ? 'Back again' : 'Taken down',
              )
            }
          >
            {post.status === 'removed' ? 'Bring back' : 'Take down'}
          </button>
        </span>
      ) : null}
    </li>
  );
}

export function CommunityEditor({
  c,
  segments,
  onDone,
}: {
  c?: ConnectCommunityView;
  segments: Segment[];
  onDone?: () => void;
}) {
  const { pending, run } = useChange();
  const blank = { name: '', description: '', emoji: '💬', segments: [] as string[], open: true };
  const [d, setD] = useState(
    c
      ? { name: c.name, description: c.description, emoji: c.emoji, segments: c.segments, open: c.open }
      : blank,
  );
  const set = (v: Partial<typeof d>) => setD((x) => ({ ...x, ...v }));
  return (
    <div className="grid gap-4 px-5 py-4">
      <div className="grid gap-4 md:grid-cols-[6rem_1fr]">
        <label className="block text-[13px] font-medium">
          Emoji
          <input
            className={`${input} mt-1 text-center`}
            maxLength={8}
            value={d.emoji}
            onChange={(e) => set({ emoji: e.target.value })}
          />
        </label>
        <label className="block text-[13px] font-medium">
          Name
          <input
            className={`${input} mt-1`}
            maxLength={60}
            value={d.name}
            onChange={(e) => set({ name: e.target.value })}
          />
        </label>
      </div>
      <label className="block text-[13px] font-medium">
        What it is about
        <textarea
          rows={2}
          maxLength={500}
          className={`${input} mt-1`}
          value={d.description}
          onChange={(e) => set({ description: e.target.value })}
        />
      </label>
      <fieldset>
        <legend className="mb-2 text-[13px] font-medium">
          Only for these member types (none: every adult)
        </legend>
        <div className="flex flex-wrap gap-2">
          {segments.map((s) => (
            <Chip
              key={s.key}
              on={d.segments.includes(s.key)}
              onClick={() => set({ segments: flip(d.segments, s.key) })}
            >
              {s.label}
            </Chip>
          ))}
        </div>
      </fieldset>
      <label className="inline-flex items-center gap-2 text-[13px]">
        <input
          type="checkbox"
          className="accent-accent"
          checked={d.open}
          onChange={() => set({ open: !d.open })}
        />
        Open: members see it and can join
      </label>
      <div className="flex gap-2">
        <button
          type="button"
          className={btn.primary}
          disabled={pending || d.name.trim().length < 2 || !d.emoji.trim()}
          onClick={() =>
            run(
              () => saveCommunityAction(c?.communityId ?? null, d),
              'Saved',
              () => {
                if (!c) setD(blank);
                onDone?.();
              },
            )
          }
        >
          {c ? 'Save' : 'Make the community'}
        </button>
        {onDone ? (
          <button type="button" className={btn.ghost} onClick={onDone}>
            Cancel
          </button>
        ) : null}
      </div>
    </div>
  );
}

export function CommunityRow({
  c,
  segments,
  canEdit,
}: {
  c: ConnectCommunityView;
  segments: Segment[];
  canEdit: boolean;
}) {
  const [edit, setEdit] = useState(false);
  if (edit)
    return (
      <li>
        <CommunityEditor c={c} segments={segments} onDone={() => setEdit(false)} />
      </li>
    );
  return (
    <li className="flex flex-wrap items-center gap-4 px-5 py-3.5">
      <span className="text-2xl" aria-hidden>
        {c.emoji}
      </span>
      <div className="min-w-48 flex-1">
        <p className="text-[13.5px] font-medium">
          {c.name} {c.open ? null : <Badge tone="neutral">closed</Badge>}
        </p>
        <p className="text-xs text-fg-3">
          {fmt(c.members)} members
          {c.segments.length
            ? ` · only ${c.segments.map((k) => segments.find((s) => s.key === k)?.label ?? k).join(', ')}`
            : ''}
          {c.description ? ` · ${c.description}` : ''}
        </p>
      </div>
      {canEdit ? (
        <button type="button" className={btn.secondary} onClick={() => setEdit(true)}>
          Edit
        </button>
      ) : null}
    </li>
  );
}

/** The write box, folded away until it is needed. */
export function NewBox({
  title,
  hint,
  children,
}: {
  title: string;
  hint: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Card>
      <CardHeader
        title={title}
        hint={hint}
        action={
          <button
            type="button"
            className={open ? btn.ghost : btn.primary}
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            {open ? 'Close' : 'New'}
          </button>
        }
      />
      {open ? children : null}
    </Card>
  );
}
