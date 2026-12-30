'use client';

import { useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import {
  ArrowDown,
  ArrowUp,
  Eye,
  Film,
  Heart,
  MessageCircle,
  Pencil,
  Pin,
  Plus,
  Share2,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  CP_COLORS,
  CP_ICONS,
  CP_REACTIONS,
  CP_STATES,
  type CpColor,
  type CpComment,
  type CpCommunity,
  type CpCommunitySave,
  type CpIcon,
  type CpPost,
  type CpPostChange,
  type CpPostsPage,
  type CpSettings,
} from '@madp/contracts';
import {
  changePostAction,
  deleteCommunityAction,
  deletePostsAction,
  orderCommunitiesAction,
  postCommentsAction,
  postSettingsAction,
  removeCommentAction,
  saveCommunityAction,
} from '@/app/connect-actions';
import { SmallModal } from '@/components/small-modal';
import { Toggle, ToggleLabel } from '@/components/toggle';
import { Badge, Card, CardHeader, EmptyState, Pager, btn, fmt, input, pill } from '@/components/ui';
import { Chip, SaveBar, flip, useChange } from './parts';
import { PostComposer } from './post-composer';
import { CP_ICON, CommunityTile, LocalTime, cpGradient, fileUrl } from './post-look';

type Segment = { key: string; label: string };
export interface PostsView {
  state: CpPost['state'] | 'all';
  community: string;
  q: string;
  sort: 'newest' | 'oldest';
  page: number;
}
const TONE = { published: 'teal', scheduled: 'accent', draft: 'neutral', hidden: 'danger' } as const;
const NAME = { published: 'Out', scheduled: 'Scheduled', draft: 'Draft', hidden: 'Hidden' } as const;

export function CommunityPosts({
  page,
  communities,
  settings,
  segments,
  view,
  ro,
}: {
  page: CpPostsPage;
  communities: CpCommunity[];
  settings: CpSettings;
  segments: Segment[];
  view: PostsView;
  ro: boolean;
}) {
  const [open, setOpen] = useState<CpPost | 'new' | null>(null);
  if (open)
    return (
      <PostComposer
        key={open === 'new' ? 'new' : open.postId}
        post={open === 'new' ? null : open}
        communities={communities}
        settings={settings}
        onClose={() => setOpen(null)}
      />
    );
  return (
    <>
      <PostList
        key={JSON.stringify(view)}
        r={page}
        communities={communities}
        view={view}
        ro={ro}
        onOpen={setOpen}
      />
      <Communities list={communities} segments={segments} ro={ro} />
      <PostSettings key={JSON.stringify(settings)} s={settings} ro={ro} />
    </>
  );
}

function PostList({
  r,
  communities,
  view,
  ro,
  onOpen,
}: {
  r: CpPostsPage;
  communities: CpCommunity[];
  view: PostsView;
  ro: boolean;
  onOpen: (p: CpPost | 'new') => void;
}) {
  const router = useRouter();
  const path = usePathname();
  const { pending, run } = useChange();
  const [picked, setPicked] = useState<string[]>([]);
  const [gone, setGone] = useState<string[] | null>(null);
  const [talk, setTalk] = useState<CpPost | null>(null);
  const params = {
    tab: 'posts',
    state: view.state,
    community: view.community || undefined,
    q: view.q || undefined,
    sort: view.sort,
  };
  const go = (p: Partial<Record<keyof PostsView, string>>) => {
    const all = Object.entries({ ...params, ...p }).filter(([, v]) => v) as [string, string][];
    router.push(`${path}?${new URLSearchParams(all)}`);
  };
  const shown = r.items.map((p) => p.postId);
  const sel = picked.filter((id) => shown.includes(id));
  const change = (p: CpPost, b: CpPostChange, done: string) => run(() => changePostAction(p.postId, b), done);
  return (
    <Card>
      <CardHeader
        title="Posts"
        hint="Only MADP writes here. Members like, react, comment, share, save and pin."
        action={
          ro ? undefined : (
            <button type="button" className={btn.primary} onClick={() => onOpen('new')}>
              <Plus className="size-4" aria-hidden /> New post
            </button>
          )
        }
      />
      <div className="flex flex-wrap items-center gap-2 px-5 py-4">
        {(['all', ...Object.keys(CP_STATES)] as PostsView['state'][]).map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={k === view.state}
            className={pill(k === view.state)}
            onClick={() => go({ state: k })}
          >
            {k === 'all' ? 'All' : CP_STATES[k]} <span className="ml-1 opacity-70">{fmt(r.counts[k])}</span>
          </button>
        ))}
        <form
          className="flex w-full flex-wrap gap-2 xl:flex-nowrap"
          onSubmit={(e) => {
            e.preventDefault();
            go({ q: String(new FormData(e.currentTarget).get('q') ?? '').trim() });
          }}
        >
          <select
            className={`${input} max-w-48 py-1.5`}
            aria-label="Community"
            value={view.community}
            onChange={(e) => go({ community: e.target.value })}
          >
            <option value="">All communities</option>
            {communities.map((c) => (
              <option key={c.communityId} value={c.communityId}>
                {c.name}
              </option>
            ))}
          </select>
          <select
            className={`${input} max-w-48 py-1.5`}
            aria-label="Order"
            value={view.sort}
            onChange={(e) => go({ sort: e.target.value })}
          >
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
          </select>
          <input
            name="q"
            defaultValue={view.q}
            className={`${input} max-w-48 py-1.5`}
            placeholder="Words in a post"
            aria-label="Search posts"
          />
          <button className={btn.secondary}>Search</button>
        </form>
      </div>
      {!ro && r.items.length ? (
        <div className="flex flex-wrap items-center gap-3 border-t border-border bg-surface-2 px-5 py-2 text-[13px]">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={sel.length === shown.length}
              onChange={() => setPicked(sel.length === shown.length ? [] : shown)}
            />
            Select all on this page
          </label>
          {sel.length ? (
            <button type="button" className={`${btn.secondary} text-danger`} onClick={() => setGone(sel)}>
              <Trash2 className="size-4" aria-hidden /> Delete {sel.length}
            </button>
          ) : null}
        </div>
      ) : null}
      {r.items.length ? (
        <ul className="divide-y divide-border border-t border-border">
          {r.items.map((p) => {
            const f = p.media[0];
            const thumb = f && (f.kind === 'image' ? f.mediaId : f.posterId);
            const to = communities.filter((c) => p.communityIds.includes(c.communityId));
            const what = p.title || p.text.slice(0, 90) || p.links[0]?.label || p.links[0]?.url;
            const name = what || (p.format === 'reel' ? 'Reel' : f?.kind === 'video' ? 'Video' : 'Picture');
            const isOut = p.state === 'published' || p.state === 'hidden';
            return (
              <li key={p.postId} className="flex flex-wrap items-start gap-3 px-5 py-4 lg:flex-nowrap">
                {ro ? null : (
                  <input
                    type="checkbox"
                    className="mt-1"
                    aria-label={`Select “${name}”`}
                    checked={sel.includes(p.postId)}
                    onChange={() => setPicked(flip(sel, p.postId))}
                  />
                )}
                {thumb ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={fileUrl(thumb)}
                    alt=""
                    loading="lazy"
                    className="size-16 shrink-0 rounded-xl object-cover"
                  />
                ) : (
                  <CommunityTile c={p.everyone ? null : (to[0] ?? null)} size={64} />
                )}
                <div className="min-w-0 flex-1 basis-56">
                  <p className="line-clamp-2 break-words text-[14px] font-semibold">{name}</p>
                  <p className="mt-0.5 text-[12.5px] text-fg-3">
                    {p.everyone ? 'All communities' : to.map((c) => c.name).join(', ') || 'No community yet'}
                    {' · '}
                    {p.state === 'scheduled' && p.publishAt ? (
                      <>
                        goes out <LocalTime at={p.publishAt} />
                      </>
                    ) : (
                      <LocalTime at={p.publishedAt ?? p.createdAt} />
                    )}
                    {p.editedAt ? ' · changed' : ''}
                  </p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <Badge tone={TONE[p.state]}>{NAME[p.state]}</Badge>
                    {p.format === 'reel' ? (
                      <Badge>
                        <Film className="mr-1 inline size-3" aria-hidden />
                        Reel
                      </Badge>
                    ) : null}
                    {p.pinned ? (
                      <Badge>
                        <Pin className="mr-1 inline size-3" aria-hidden />
                        At the top
                      </Badge>
                    ) : null}
                    {p.commentsOn ? null : <Badge>Comments off</Badge>}
                    {p.telling ? <Badge tone="accent">Telling members</Badge> : null}
                  </div>
                  {isOut ? (
                    <p className="num mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-fg-2">
                      <Count icon={Eye} n={p.views} name="views" />
                      <span
                        className="inline-flex items-center gap-1"
                        title={
                          (Object.keys(CP_REACTIONS) as (keyof typeof CP_REACTIONS)[])
                            .filter((k) => p.reactions[k])
                            .map((k) => `${CP_REACTIONS[k]} ${p.reactions[k]}`)
                            .join('  ') || undefined
                        }
                      >
                        <Heart className="size-3.5" aria-hidden />
                        {fmt(Object.values(p.reactions).reduce((a, n) => a + n, 0))} reactions
                      </span>
                      <Count icon={MessageCircle} n={p.comments} name="comments" />
                      <Count icon={Share2} n={p.shares} name="shares" />
                      <span>{fmt(p.saves)} saved</span>
                      <span>{fmt(p.told)} told in the bell</span>
                    </p>
                  ) : null}
                </div>
                {ro ? null : (
                  <div className="flex flex-wrap items-center gap-1 lg:justify-end">
                    <button type="button" className={btn.secondary} onClick={() => onOpen(p)}>
                      <Pencil className="size-4" aria-hidden /> Edit
                    </button>
                    {isOut ? (
                      <>
                        <button
                          type="button"
                          className={btn.ghost}
                          disabled={pending}
                          onClick={() =>
                            change(p, { pinned: !p.pinned }, p.pinned ? 'Off the top' : 'At the top now')
                          }
                        >
                          {p.pinned ? 'Unpin' : 'Pin to top'}
                        </button>
                        <button
                          type="button"
                          className={btn.ghost}
                          disabled={pending}
                          onClick={() =>
                            p.state === 'hidden'
                              ? change(p, { hidden: false }, 'Members see it again')
                              : change(p, { hidden: true }, 'Hidden. No member sees it now.')
                          }
                        >
                          {p.state === 'hidden' ? 'Show again' : 'Hide'}
                        </button>
                        <button type="button" className={btn.ghost} onClick={() => setTalk(p)}>
                          Comments
                        </button>
                      </>
                    ) : null}
                    <button
                      type="button"
                      className={`${btn.ghost} text-danger`}
                      onClick={() => setGone([p.postId])}
                    >
                      Delete
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState title={view.q || view.community ? 'No post found' : 'No posts here'}>
          {ro || view.state !== 'all' ? null : 'Write the first one with “New post”.'}
        </EmptyState>
      )}
      <Pager total={r.total} page={view.page} size={20} path="/connect" params={params} />
      {gone ? (
        <SmallModal
          title={gone.length === 1 ? 'Delete this post?' : `Delete ${gone.length} posts?`}
          onClose={() => setGone(null)}
        >
          <p className="text-[13.5px] text-fg-2">
            The words, pictures, videos, likes and comments go for good. This can’t be undone. To only take it
            out of sight, use Hide.
          </p>
          <div className="mt-4 flex gap-2">
            <button
              type="button"
              className={`${btn.secondary} text-danger`}
              disabled={pending}
              onClick={() =>
                run(
                  () => deletePostsAction(gone),
                  gone.length === 1 ? 'Deleted' : `${gone.length} posts deleted`,
                  () => {
                    setGone(null);
                    setPicked([]);
                  },
                )
              }
            >
              {pending ? 'Working…' : 'Yes, delete'}
            </button>
            <button type="button" className={btn.ghost} onClick={() => setGone(null)}>
              Keep
            </button>
          </div>
        </SmallModal>
      ) : null}
      {talk ? <Comments p={talk} ro={ro} onClose={() => setTalk(null)} /> : null}
    </Card>
  );
}

function Count({ icon: Icon, n, name }: { icon: typeof Eye; n: number; name: string }) {
  return (
    <span className="inline-flex items-center gap-1">
      <Icon className="size-3.5" aria-hidden />
      {fmt(n)} {name}
    </span>
  );
}

function Comments({ p, ro, onClose }: { p: CpPost; ro: boolean; onClose: () => void }) {
  const { pending, run } = useChange();
  const [list, setList] = useState<CpComment[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function load(before?: string) {
    setBusy(true);
    const r = await postCommentsAction(p.postId, before);
    setBusy(false);
    if (!r.ok) return void toast.error(r.error);
    setList((l) => [...(before ? (l ?? []) : []), ...r.items]);
    setNext(r.next);
  }
  return (
    <SmallModal title="Comments" onClose={onClose}>
      <div className="mb-3 flex items-center justify-between gap-3 rounded-xl border border-border px-3 py-2">
        <span className="text-[13px] font-medium">Members may comment on this post</span>
        <Toggle
          on={p.commentsOn}
          label="Members may comment on this post"
          readOnly={ro}
          disabled={pending}
          onClick={() =>
            run(
              () => changePostAction(p.postId, { comments: !p.commentsOn }),
              p.commentsOn ? 'Comments are off for this post' : 'Comments are on for this post',
              onClose,
            )
          }
        />
      </div>
      {list === null ? (
        <div className="grid justify-items-start gap-2 text-[13px] text-fg-2">
          <p>
            {fmt(p.comments)} {p.comments === 1 ? 'comment' : 'comments'}. Opening them is kept in the log,
            because they show members’ names.
          </p>
          <button
            type="button"
            className={btn.secondary}
            disabled={busy || !p.comments}
            onClick={() => void load()}
          >
            {busy ? 'Opening…' : 'Open the comments'}
          </button>
        </div>
      ) : (
        <ul className="grid gap-2">
          {list.map((c) => (
            <li key={c.commentId} className="flex items-start gap-3 rounded-xl bg-surface-2 px-3 py-2">
              <span className="min-w-0 flex-1">
                <span className="text-[12.5px] font-semibold">{c.name}</span>{' '}
                <span className="text-[11.5px] text-fg-3">
                  <LocalTime at={c.at} />
                </span>
                <span className="block whitespace-pre-wrap break-words text-[13px]">{c.text}</span>
              </span>
              <button
                type="button"
                className={`${btn.ghost} text-danger`}
                disabled={pending}
                onClick={() =>
                  run(
                    () => removeCommentAction(c.commentId),
                    'Removed',
                    () => setList((l) => l!.filter((x) => x.commentId !== c.commentId)),
                  )
                }
              >
                Remove
              </button>
            </li>
          ))}
          {list.length ? null : <li className="text-[13px] text-fg-3">No comments</li>}
          {next ? (
            <li>
              <button type="button" className={btn.secondary} disabled={busy} onClick={() => void load(next)}>
                Older comments
              </button>
            </li>
          ) : null}
        </ul>
      )}
    </SmallModal>
  );
}

const EMPTY: Required<CpCommunitySave> = {
  name: '',
  description: '',
  icon: 'users',
  color: 'blue',
  careful: false,
  segments: [],
  on: true,
};
function Communities({ list, segments, ro }: { list: CpCommunity[]; segments: Segment[]; ro: boolean }) {
  const { pending, run } = useChange();
  const [open, setOpen] = useState<CpCommunity | 'new' | null>(null);
  const [gone, setGone] = useState<CpCommunity | null>(null);
  const label = (k: string) => segments.find((s) => s.key === k)?.label ?? k;
  const move = (i: number, by: number) => {
    const ids = list.map((c) => c.communityId);
    const [x] = ids.splice(i, 1);
    ids.splice(i + by, 0, x!);
    run(() => orderCommunitiesAction(ids), 'Order saved');
  };
  return (
    <Card>
      <CardHeader
        title="Communities"
        hint="Every adult member can read all of them. Members follow the ones they like; nobody, not even MADP, sees who follows what."
        action={
          ro ? undefined : (
            <button type="button" className={btn.secondary} onClick={() => setOpen('new')}>
              <Plus className="size-4" aria-hidden /> New community
            </button>
          )
        }
      />
      <ul className="divide-y divide-border">
        {list.map((c, i) => (
          <li key={c.communityId} className="flex flex-wrap items-center gap-3 px-5 py-3">
            <CommunityTile c={c} />
            <span className="min-w-0 flex-1 basis-56">
              <span className="block text-[14px] font-semibold">
                {c.name} {c.on ? null : <Badge>Off</Badge>}
              </span>
              <span className="block text-[12.5px] text-fg-3">{c.description}</span>
              <span className="block text-[12px] text-fg-3">
                {fmt(c.posts)} {c.posts === 1 ? 'post' : 'posts'} ·{' '}
                {c.careful
                  ? 'About health or care: only members who follow it are told'
                  : c.segments.length
                    ? `Told without following: ${c.segments.map(label).join(', ')}`
                    : 'Only members who follow it are told'}
              </span>
            </span>
            {ro ? null : (
              <span className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  className={`${btn.ghost} disabled:opacity-30`}
                  aria-label={`Move ${c.name} up`}
                  disabled={!i || pending}
                  onClick={() => move(i, -1)}
                >
                  <ArrowUp className="size-4" aria-hidden />
                </button>
                <button
                  type="button"
                  className={`${btn.ghost} disabled:opacity-30`}
                  aria-label={`Move ${c.name} down`}
                  disabled={i === list.length - 1 || pending}
                  onClick={() => move(i, 1)}
                >
                  <ArrowDown className="size-4" aria-hidden />
                </button>
                <button type="button" className={btn.secondary} onClick={() => setOpen(c)}>
                  Edit
                </button>
                <button type="button" className={`${btn.ghost} text-danger`} onClick={() => setGone(c)}>
                  Delete
                </button>
              </span>
            )}
          </li>
        ))}
        {list.length ? null : <EmptyState title="No communities yet" />}
      </ul>
      {open ? (
        <CommunityForm c={open === 'new' ? null : open} segments={segments} onClose={() => setOpen(null)} />
      ) : null}
      {gone ? (
        <SmallModal title={`Delete ${gone.name}?`} onClose={() => setGone(null)}>
          <p className="text-[13.5px] text-fg-2">
            {gone.posts
              ? `It has ${fmt(gone.posts)} ${gone.posts === 1 ? 'post' : 'posts'}. Delete or move them first, or switch the community off: members then no longer see it.`
              : 'It goes for good, and members stop following it.'}
          </p>
          <div className="mt-4 flex gap-2">
            {gone.posts ? null : (
              <button
                type="button"
                className={`${btn.secondary} text-danger`}
                disabled={pending}
                onClick={() =>
                  run(
                    () => deleteCommunityAction(gone.communityId),
                    'Deleted',
                    () => setGone(null),
                  )
                }
              >
                Yes, delete
              </button>
            )}
            <button type="button" className={btn.ghost} onClick={() => setGone(null)}>
              Keep
            </button>
          </div>
        </SmallModal>
      ) : null}
    </Card>
  );
}

function CommunityForm({
  c,
  segments,
  onClose,
}: {
  c: CpCommunity | null;
  segments: Segment[];
  onClose: () => void;
}) {
  const { pending, run } = useChange();
  const [v, set] = useState<Required<CpCommunitySave>>(() =>
    c
      ? {
          name: c.name,
          description: c.description,
          icon: c.icon,
          color: c.color,
          careful: c.careful,
          segments: c.segments,
          on: c.on,
        }
      : EMPTY,
  );
  const label = 'mb-1 block text-[12.5px] font-medium text-fg-2';
  const row = 'flex items-center justify-between gap-3 text-[13px]';
  return (
    <SmallModal title={c ? `Change ${c.name}` : 'New community'} onClose={onClose}>
      <div className="grid gap-4">
        <div className="flex items-end gap-3">
          <CommunityTile c={v} size={44} />
          <label className="flex-1">
            <span className={label}>Name</span>
            <input
              className={input}
              value={v.name}
              maxLength={40}
              onChange={(e) => set({ ...v, name: e.target.value })}
            />
          </label>
        </div>
        <label>
          <span className={label}>What it is about</span>
          <textarea
            className={input}
            rows={2}
            value={v.description}
            maxLength={200}
            onChange={(e) => set({ ...v, description: e.target.value })}
          />
        </label>
        <div>
          <span className={label}>Icon</span>
          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(CP_ICONS) as CpIcon[]).map((k) => {
              const Icon = CP_ICON[k];
              return (
                <button
                  key={k}
                  type="button"
                  title={CP_ICONS[k]}
                  aria-label={CP_ICONS[k]}
                  aria-pressed={v.icon === k}
                  onClick={() => set({ ...v, icon: k })}
                  className={`grid size-9 place-items-center rounded-xl border ${v.icon === k ? 'border-accent bg-surface-2 text-accent' : 'border-border text-fg-3'}`}
                >
                  <Icon className="size-4.5" aria-hidden />
                </button>
              );
            })}
          </div>
        </div>
        <div>
          <span className={label}>Colour</span>
          <div className="flex flex-wrap gap-2">
            {(Object.keys(CP_COLORS) as CpColor[]).map((k) => (
              <button
                key={k}
                type="button"
                title={k}
                aria-label={k}
                aria-pressed={v.color === k}
                onClick={() => set({ ...v, color: k })}
                className={`size-8 rounded-full ${v.color === k ? 'outline outline-2 outline-offset-2 outline-accent' : ''}`}
                style={{ background: cpGradient(k) }}
              />
            ))}
          </div>
        </div>
        <div className={row}>
          <span>
            <span className="block font-medium">About health or care</span>
            <span className="text-[12px] text-fg-3">
              Only members who follow it themselves are told. Before a first comment they are reminded that
              their name shows.
            </span>
          </span>
          <Toggle
            on={v.careful!}
            label="About health or care"
            onClick={() => set({ ...v, careful: !v.careful, segments: [] })}
          />
        </div>
        {v.careful ? null : (
          <div>
            <span className={label}>Member types that hear of its posts without following it</span>
            <div className="flex flex-wrap gap-1.5">
              {segments.map((s) => (
                <Chip
                  key={s.key}
                  on={v.segments!.includes(s.key)}
                  onClick={() => set({ ...v, segments: flip(v.segments!, s.key) })}
                >
                  {s.label}
                </Chip>
              ))}
            </div>
          </div>
        )}
        <div className={row}>
          <span className="font-medium">Members see it</span>
          <Toggle on={v.on!} label="Members see it" onClick={() => set({ ...v, on: !v.on })} />
        </div>
        <button
          type="button"
          className={`${btn.primary} justify-self-start`}
          disabled={pending || v.name.trim().length < 2}
          onClick={() => run(() => saveCommunityAction(c?.communityId ?? null, v), 'Saved', onClose)}
        >
          {pending ? 'Working…' : 'Save'}
        </button>
      </div>
    </SmallModal>
  );
}

const SWITCHES = [
  ['enabled', 'Community Posts', 'The whole section, for everybody'],
  ['reactions', 'Likes and reactions', ''],
  ['comments', 'Comments', 'Text only, on every post'],
  ['sharing', 'Share with connections', 'Only inside SampConnect'],
  ['alerts', 'Tell members about new posts', 'In the bell. Members can switch it off for themselves.'],
] as const;
const LIMITS = [
  ['imageMaxMb', 'Size of a picture, in MB', 1, 20],
  ['videoMaxMb', 'Size of a video or reel, in MB', 5, 500],
  ['reelMaxSeconds', 'Length of a reel, in seconds', 10, 180],
  ['commentsPerHour', 'Comments one person may write an hour', 1, 200],
  ['sharesPerDay', 'Shares one person may send a day', 1, 200],
] as const;
function PostSettings({ s, ro }: { s: CpSettings; ro: boolean }) {
  const { pending, run } = useChange();
  const [v, set] = useState(s);
  const bad = LIMITS.find(([k, , min, max]) => !Number.isInteger(v[k]) || v[k] < min || v[k] > max);
  return (
    <Card>
      <CardHeader
        title="Settings"
        hint="Count for the SampConnect app and all panels alike. Teens never see Community Posts."
      />
      <ul className="divide-y divide-border">
        {SWITCHES.map(([k, name, hint]) => (
          <li key={k} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
            <span>
              <span className="block text-[13.5px] font-medium">{name}</span>
              <span className="text-[12.5px] text-fg-3">{hint}</span>
            </span>
            <span className="flex items-center gap-2">
              <Toggle on={v[k]} label={name} readOnly={ro} onClick={() => set({ ...v, [k]: !v[k] })} />
              <ToggleLabel on={v[k]} />
            </span>
          </li>
        ))}
      </ul>
      <div className="grid gap-4 border-t border-border px-5 py-4 sm:grid-cols-2 lg:grid-cols-3">
        {LIMITS.map(([k, name, min, max]) => (
          <label key={k}>
            <span className="mb-1 block text-[12.5px] font-medium text-fg-2">
              {name} ({min} to {max})
            </span>
            <input
              type="number"
              min={min}
              max={max}
              className={input}
              value={v[k] || ''}
              disabled={ro}
              onChange={(e) => set({ ...v, [k]: Number(e.target.value) })}
            />
          </label>
        ))}
      </div>
      {ro ? null : (
        <SaveBar
          pending={pending}
          problem={bad ? `“${bad[1]}” can be ${bad[2]} to ${bad[3]}` : null}
          changed={JSON.stringify(v) !== JSON.stringify(s)}
          onSave={(reason, clear) => run(() => postSettingsAction({ ...v, reason }), 'Saved', clear)}
        />
      )}
    </Card>
  );
}
