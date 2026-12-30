'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ImagePlus, Link2, Plus, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import {
  CP_IMAGES_MAX,
  CP_IMAGE_TYPES,
  CP_LINKS_MAX,
  CP_VIDEO_TYPES,
  type CpCommunity,
  type CpPost,
  type CpPostSave,
  type CpSettings,
} from '@madp/contracts';
import { postReachAction, savePostAction } from '@/app/connect-actions';
import { SmallModal } from '@/components/small-modal';
import { Toggle } from '@/components/toggle';
import { Card, CardHeader, btn, fmt, input } from '@/components/ui';
import { Chip, flip, useChange } from './parts';
import { readFile, sendFile } from './post-files';
import { PostLook, fileUrl } from './post-look';

interface Item {
  key: string;
  kind: 'image' | 'video';
  url: string;
  posterUrl: string | null;
  /** Null while it is on its way. */
  mediaId: string | null;
  posterId: string | null;
  alt: string;
  upright: boolean;
  seconds: number | null;
  share: number;
  error: string | null;
}
const MB = 1024 * 1024;
/** The value a date-time field wants, on the admin's own clock. */
const local = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
const label = 'mb-1 block text-[12.5px] font-medium text-fg-2';

export function PostComposer({
  post,
  communities,
  settings,
  onClose,
}: {
  post: CpPost | null;
  communities: CpCommunity[];
  settings: CpSettings;
  onClose: () => void;
}) {
  const { pending, run } = useChange();
  const out = post?.state === 'published' || post?.state === 'hidden';
  const [reel, setReel] = useState(post?.format === 'reel');
  const [everyone, setEveryone] = useState(post?.everyone ?? false);
  const [to, setTo] = useState<string[]>(post?.communityIds ?? []);
  const [title, setTitle] = useState(post?.title ?? '');
  const [text, setText] = useState(post?.text ?? '');
  const [links, setLinks] = useState(post?.links ?? []);
  const [pinned, setPinned] = useState(post?.pinned ?? false);
  const [comments, setComments] = useState(post?.commentsOn ?? true);
  const [alert, setAlert] = useState(post?.alert ?? true);
  const [later, setLater] = useState(post?.state === 'scheduled');
  const [at, setAt] = useState(() =>
    post?.publishAt ? local(new Date(post.publishAt)) : local(new Date(Date.now() + 3_600_000)),
  );
  const [items, setItems] = useState<Item[]>(
    () =>
      post?.media.map((m) => ({
        key: m.mediaId,
        kind: m.kind,
        url: fileUrl(m.mediaId),
        posterUrl: m.posterId && fileUrl(m.posterId),
        mediaId: m.mediaId,
        posterId: m.posterId,
        alt: m.alt,
        upright: m.height > m.width,
        seconds: m.seconds,
        share: 1,
        error: null,
      })) ?? [],
  );
  const [ask, setAsk] = useState<{ members: number | null } | null>(null);
  const [leave, setLeave] = useState(false);
  const [actionId] = useState(() => crypto.randomUUID());
  const pick = useRef<HTMLInputElement>(null);
  const jobs = useRef(new Map<string, AbortController>());
  const urls = useRef<string[]>([]);
  const state = JSON.stringify([
    reel,
    everyone,
    to,
    title,
    text,
    links,
    pinned,
    comments,
    alert,
    later && at,
    items.map((x) => [x.key, x.alt]),
  ]);
  const [first] = useState(state);
  const dirty = state !== first;

  useEffect(() => {
    const [running, made] = [jobs.current, urls.current];
    return () => {
      for (const j of running.values()) j.abort();
      for (const u of made) URL.revokeObjectURL(u);
    };
  }, []);
  useEffect(() => {
    if (!dirty) return;
    const stay = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', stay);
    return () => window.removeEventListener('beforeunload', stay);
  }, [dirty]);

  const patch = (key: string, p: Partial<Item>) =>
    setItems((l) => l.map((x) => (x.key === key ? { ...x, ...p } : x)));
  const blobUrl = (b: Blob) => {
    const u = URL.createObjectURL(b);
    urls.current.push(u);
    return u;
  };

  async function add(files: File[]) {
    let left = (reel ? 1 : CP_IMAGES_MAX) - items.length;
    let video = items.some((x) => x.kind === 'video');
    for (const file of files) {
      const isVideo = file.type.startsWith('video/');
      const max = isVideo ? settings.videoMaxMb : settings.imageMaxMb;
      if (left <= 0) {
        toast.error(reel ? 'A reel is one video' : `Up to ${CP_IMAGES_MAX} files in one post`);
        break;
      }
      if (reel && !isVideo) {
        toast.error('A reel is one upright video');
        continue;
      }
      if (isVideo && video) {
        toast.error('A post has one video at most');
        continue;
      }
      if (file.size > max * MB) {
        toast.error(`${file.name} is over ${max} MB. The limit is in the settings below.`);
        continue;
      }
      left--;
      video ||= isVideo;
      void upload(file);
    }
  }
  async function upload(file: File) {
    const key = crypto.randomUUID();
    const stop = new AbortController();
    jobs.current.set(key, stop);
    const url = blobUrl(file);
    try {
      const r = await readFile(file, url);
      if (reel && r.height <= r.width)
        throw new Error('A reel is an upright video. Choose “Post” for this one.');
      if (reel && r.seconds && r.seconds > settings.reelMaxSeconds + 1)
        throw new Error(`A reel can be up to ${settings.reelMaxSeconds} seconds long`);
      setItems((l) => [
        ...l,
        {
          key,
          kind: r.kind,
          url,
          posterUrl: r.poster && blobUrl(r.poster.blob),
          mediaId: null,
          posterId: null,
          alt: '',
          upright: r.height > r.width,
          seconds: r.seconds,
          share: 0,
          error: null,
        },
      ]);
      const { kind, mimeType, width, height, seconds, poster } = r;
      const posterId = poster
        ? await sendFile(
            poster.blob,
            { kind: 'poster', mimeType: 'image/jpeg', width: poster.width, height: poster.height },
            stop.signal,
          )
        : null;
      const mediaId = await sendFile(file, { kind, mimeType, width, height, seconds }, stop.signal, (share) =>
        patch(key, { share }),
      );
      patch(key, { mediaId, posterId, share: 1 });
    } catch (e) {
      if (stop.signal.aborted) return;
      const error = e instanceof Error ? e.message : 'This file could not be sent';
      toast.error(`${file.name}: ${error}`);
      patch(key, { error });
    } finally {
      jobs.current.delete(key);
    }
  }
  const drop = (key: string) => {
    jobs.current.get(key)?.abort();
    setItems((l) => l.filter((x) => x.key !== key));
  };
  const move = (i: number, by: number) =>
    setItems((l) => {
      const n = [...l];
      const [x] = n.splice(i, 1);
      n.splice(i + by, 0, x!);
      return n;
    });

  const sending = items.some((x) => !x.mediaId && !x.error);
  const failed = items.some((x) => x.error);
  const problem = sending
    ? 'Files are still on their way'
    : failed
      ? 'Remove the file that did not work, or add it again'
      : links.some((l) => !l.url.trim())
        ? 'Fill in the web address, or remove the link'
        : null;
  const noGo =
    problem ??
    (!everyone && !to.length
      ? 'Choose who it is for'
      : reel && (items.length !== 1 || items[0]!.kind !== 'video' || !items[0]!.upright)
        ? 'Add one upright video for a reel'
        : !title.trim() && !text.trim() && !items.length && !links.length
          ? 'Write something, or add a picture, a video or a link'
          : later && !(new Date(at).getTime() > Date.now())
            ? 'Choose a time that is still to come'
            : null);

  const body = (when: CpPostSave['when']): CpPostSave => ({
    format: reel ? 'reel' : 'post',
    everyone,
    communityIds: everyone ? [] : to,
    title,
    text,
    links: links.map((l) => ({
      label: l.label,
      url: /^[a-z][a-z\d+.-]*:/i.test(l.url.trim()) ? l.url.trim() : `https://${l.url.trim()}`,
    })),
    media: items.map((x) => ({ mediaId: x.mediaId!, posterId: x.posterId, alt: x.alt })),
    pinned,
    comments,
    alert,
    when,
    clientActionId: actionId,
  });
  const save = (when: CpPostSave['when'], done: string) =>
    run(() => savePostAction(post?.postId ?? null, body(when)), done, onClose);
  async function review() {
    setAsk({ members: null });
    if (!alert || !settings.alerts) return setAsk({ members: 0 });
    const r = await postReachAction({ everyone, communityIds: everyone ? [] : to });
    if (r.ok) return setAsk((a) => a && { members: r.members });
    setAsk(null);
    toast.error(r.error);
  }

  const one = everyone ? null : (communities.find((c) => c.communityId === to[0]) ?? null);
  return (
    <Card>
      <CardHeader
        title={post ? 'Change the post' : 'New post'}
        hint="Text, pictures, a video, a reel or links, alone or together. Members see it in the SampConnect app and in every panel."
      />
      <div className="grid gap-6 px-5 py-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="grid min-w-0 content-start gap-5">
          <div>
            <span className={label}>What is it?</span>
            <div className="flex flex-wrap gap-2">
              <Chip on={!reel} onClick={() => setReel(false)}>
                Post
              </Chip>
              <Chip
                on={reel}
                disabled={items.length > 1 || items.some((x) => x.kind === 'image')}
                onClick={() => setReel(true)}
              >
                Reel (short upright video)
              </Chip>
            </div>
          </div>
          <div>
            <span className={label}>Who is it for?</span>
            <div className="flex flex-wrap gap-2">
              <Chip on={everyone} onClick={() => setEveryone(!everyone)}>
                All communities
              </Chip>
              {communities.map((c) => (
                <Chip
                  key={c.communityId}
                  on={!everyone && to.includes(c.communityId)}
                  onClick={() => {
                    setEveryone(false);
                    setTo(flip(everyone ? [] : to, c.communityId));
                  }}
                >
                  {c.name}
                  {c.on ? '' : ' (off)'}
                </Chip>
              ))}
            </div>
            <p className="mt-1.5 text-[12px] text-fg-3">
              Every adult member can read it, whichever you choose.
            </p>
          </div>
          <label>
            <span className={label}>Title (optional)</span>
            <input
              className={input}
              value={title}
              maxLength={140}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          <label>
            <span className={label}>Text (optional)</span>
            <textarea
              className={`${input} min-h-36`}
              value={text}
              maxLength={5000}
              onChange={(e) => setText(e.target.value)}
            />
            <span className="num text-[11.5px] text-fg-3">{text.length} / 5000</span>
          </label>

          <div>
            <span className={label}>{reel ? 'The video' : 'Pictures and video (optional)'}</span>
            <div
              className="rounded-2xl border-2 border-dashed border-border p-3"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                void add([...e.dataTransfer.files]);
              }}
            >
              {items.length ? (
                <ul className="mb-3 grid gap-2">
                  {items.map((x, i) => (
                    <li key={x.key} className="flex items-center gap-3 rounded-xl bg-surface-2 p-2">
                      {x.kind === 'image' || x.posterUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={x.kind === 'image' ? x.url : x.posterUrl!}
                          alt=""
                          className="size-14 shrink-0 rounded-lg object-cover"
                        />
                      ) : (
                        <span className="size-14 shrink-0 rounded-lg bg-slate-800" />
                      )}
                      <span className="min-w-0 flex-1">
                        <input
                          className={`${input} py-1 text-[12.5px]`}
                          value={x.alt}
                          maxLength={300}
                          placeholder="What it shows, for people who can’t see it"
                          aria-label={`What file ${i + 1} shows`}
                          onChange={(e) => patch(x.key, { alt: e.target.value })}
                        />
                        <span
                          role="status"
                          className={`text-[11.5px] ${x.error ? 'text-danger' : 'text-fg-3'}`}
                        >
                          {x.error ??
                            (x.mediaId
                              ? `${x.kind === 'video' ? 'Video' : 'Picture'}${x.seconds ? `, ${Math.round(x.seconds)} s` : ''}`
                              : x.share < 1
                                ? `Sending ${Math.round(x.share * 100)}%`
                                : 'Checking…')}
                        </span>
                      </span>
                      {items.length > 1 ? (
                        <span className="flex">
                          <button
                            type="button"
                            className={`${btn.ghost} disabled:opacity-30`}
                            aria-label={`Move file ${i + 1} up`}
                            disabled={!i}
                            onClick={() => move(i, -1)}
                          >
                            <ArrowUp className="size-4" aria-hidden />
                          </button>
                          <button
                            type="button"
                            className={`${btn.ghost} disabled:opacity-30`}
                            aria-label={`Move file ${i + 1} down`}
                            disabled={i === items.length - 1}
                            onClick={() => move(i, 1)}
                          >
                            <ArrowDown className="size-4" aria-hidden />
                          </button>
                        </span>
                      ) : null}
                      <button
                        type="button"
                        className={btn.ghost}
                        aria-label={`Remove file ${i + 1}`}
                        onClick={() => drop(x.key)}
                      >
                        <Trash2 className="size-4" aria-hidden />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
              <div className="flex flex-wrap items-center gap-3">
                <button type="button" className={btn.secondary} onClick={() => pick.current?.click()}>
                  <ImagePlus className="size-4" aria-hidden />
                  {reel ? 'Choose a video' : 'Add pictures or a video'}
                </button>
                <span className="text-[12px] text-fg-3">
                  {reel
                    ? `Upright MP4 or WebM, up to ${settings.reelMaxSeconds} seconds and ${settings.videoMaxMb} MB`
                    : `Up to ${CP_IMAGES_MAX} pictures (${settings.imageMaxMb} MB each), one video (${settings.videoMaxMb} MB)`}
                </span>
              </div>
              <input
                ref={pick}
                type="file"
                hidden
                multiple={!reel}
                data-testid="post-files"
                accept={[...(reel ? [] : CP_IMAGE_TYPES), ...CP_VIDEO_TYPES].join(',')}
                onChange={(e) => {
                  void add([...(e.target.files ?? [])]);
                  e.target.value = '';
                }}
              />
            </div>
          </div>

          <div>
            <span className={label}>Links (optional)</span>
            <div className="grid gap-2">
              {links.map((l, i) => {
                const set = (p: Partial<typeof l>) =>
                  setLinks(links.map((x, n) => (n === i ? { ...x, ...p } : x)));
                return (
                  <div key={i} className="flex flex-wrap items-center gap-2">
                    <Link2 className="size-4 text-fg-3" aria-hidden />
                    <input
                      className={`${input} min-w-40 flex-1`}
                      value={l.url}
                      maxLength={2000}
                      placeholder="Web address"
                      aria-label={`Web address ${i + 1}`}
                      onChange={(e) => set({ url: e.target.value })}
                    />
                    <input
                      className={`${input} max-w-44`}
                      value={l.label}
                      maxLength={60}
                      placeholder="Words on the button"
                      aria-label={`Words on button ${i + 1}`}
                      onChange={(e) => set({ label: e.target.value })}
                    />
                    <button
                      type="button"
                      className={btn.ghost}
                      aria-label={`Remove link ${i + 1}`}
                      onClick={() => setLinks(links.filter((_, n) => n !== i))}
                    >
                      <X className="size-4" aria-hidden />
                    </button>
                  </div>
                );
              })}
              {links.length < CP_LINKS_MAX ? (
                <button
                  type="button"
                  className={`${btn.ghost} justify-self-start`}
                  onClick={() => setLinks([...links, { label: '', url: '' }])}
                >
                  <Plus className="size-4" aria-hidden /> Add a link
                </button>
              ) : null}
            </div>
          </div>

          <ul className="divide-y divide-border rounded-2xl border border-border">
            {(
              [
                [
                  'Tell members in the bell',
                  alert,
                  setAlert,
                  out
                    ? 'It is out already: nobody is told twice'
                    : settings.alerts
                      ? 'Members can switch these off'
                      : 'Switched off for all posts in the settings below',
                ],
                ['Keep at the top', pinned, setPinned, 'Above the other posts, for everybody'],
                ['Comments', comments, setComments, 'Text only'],
              ] as const
            ).map(([name, on, set, hint]) => (
              <li key={name} className="flex items-center justify-between gap-3 px-4 py-2.5">
                <span>
                  <span className="block text-[13px] font-medium">{name}</span>
                  <span className="text-[12px] text-fg-3">{hint}</span>
                </span>
                <Toggle
                  on={on}
                  label={name}
                  disabled={name.startsWith('Tell') && out}
                  onClick={() => set(!on)}
                />
              </li>
            ))}
          </ul>

          {out ? null : (
            <div>
              <span className={label}>When?</span>
              <div className="flex flex-wrap items-center gap-2">
                <Chip on={!later} onClick={() => setLater(false)}>
                  Now
                </Chip>
                <Chip on={later} onClick={() => setLater(true)}>
                  Later
                </Chip>
                {later ? (
                  <input
                    type="datetime-local"
                    className={`${input} max-w-56`}
                    value={at}
                    aria-label="Date and time"
                    onChange={(e) => setAt(e.target.value)}
                  />
                ) : null}
              </div>
            </div>
          )}
        </div>
        <div>
          <span className={label}>How members see it</span>
          <PostLook
            name={
              everyone || !to.length
                ? 'SampConnect'
                : `${one?.name ?? ''}${to.length > 1 ? ` +${to.length - 1}` : ''}`
            }
            tile={one}
            reel={reel}
            title={title}
            text={text}
            links={links}
            files={items}
          />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3 border-t border-border px-5 py-4">
        {out ? (
          <button
            type="button"
            className={btn.primary}
            disabled={pending || !dirty || Boolean(noGo)}
            onClick={() => save('now', 'Changed')}
          >
            {pending ? 'Working…' : 'Save changes'}
          </button>
        ) : (
          <>
            <button
              type="button"
              className={btn.primary}
              disabled={pending || Boolean(noGo)}
              onClick={() => void review()}
            >
              {later ? 'Schedule…' : 'Publish…'}
            </button>
            <button
              type="button"
              className={btn.secondary}
              disabled={pending || Boolean(problem)}
              onClick={() => save('draft', 'Saved as a draft. Nobody sees it yet.')}
            >
              Save as draft
            </button>
          </>
        )}
        {leave ? (
          <span className="flex items-center gap-2 text-[13px]">
            Leave without saving?
            <button type="button" className={`${btn.secondary} text-danger`} onClick={onClose}>
              Leave
            </button>
            <button type="button" className={btn.ghost} onClick={() => setLeave(false)}>
              Stay
            </button>
          </span>
        ) : (
          <button type="button" className={btn.ghost} onClick={() => (dirty ? setLeave(true) : onClose())}>
            Cancel
          </button>
        )}
        {noGo ? <p className="text-[12.5px] text-fg-3">{noGo}</p> : null}
      </div>
      {ask ? (
        <SmallModal title={later ? 'Schedule this post?' : 'Publish this post?'} onClose={() => setAsk(null)}>
          <div className="grid gap-3 text-[13.5px] text-fg-2">
            <p>
              For{' '}
              <b className="text-fg">
                {everyone
                  ? 'all communities'
                  : communities
                      .filter((c) => to.includes(c.communityId))
                      .map((c) => c.name)
                      .join(', ')}
              </b>
              .{' '}
              {later
                ? `It goes out on ${new Date(at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}, your time.`
                : 'Every adult member can read it at once.'}
            </p>
            <p role="status">
              {ask.members === null
                ? 'Counting members…'
                : ask.members
                  ? `${fmt(ask.members)} ${ask.members === 1 ? 'member hears' : 'members hear'} of it in the bell, fewer if some have switched it off.`
                  : alert && settings.alerts
                    ? 'Nobody hears of it in the bell yet: no member follows it. Choose member types under Communities to reach them.'
                    : 'Nobody gets a notification.'}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={btn.primary}
                disabled={pending || ask.members === null}
                onClick={() =>
                  later ? save(new Date(at).toISOString(), 'Scheduled') : save('now', 'Published')
                }
              >
                {pending ? 'Working…' : later ? 'Yes, schedule it' : 'Yes, publish it'}
              </button>
              <button type="button" className={btn.secondary} onClick={() => setAsk(null)}>
                Back
              </button>
            </div>
          </div>
        </SmallModal>
      ) : null}
    </Card>
  );
}
