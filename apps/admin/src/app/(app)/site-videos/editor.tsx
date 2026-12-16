'use client';

import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { parseChannelLink, parseYouTubeLink, SiteVideoPage, type SiteVideosView } from '@madp/contracts';
import { Badge, Card, CardHeader, Table, btn, fmtDate, input } from '@/components/ui';
import { siteVideosSaveAction } from './actions';

type Row = { page: string; label: string; builtIn: string; link: string; known: boolean };

const watch = (link: string) => {
  const yt = parseYouTubeLink(link);
  return yt ? `https://www.youtube.com/watch?v=${yt.id}${yt.start ? `&t=${yt.start}s` : ''}` : null;
};
/** Same video (whatever the link's form)? */
const same = (a: string, b: string) => {
  const x = parseYouTubeLink(a);
  const y = parseYouTubeLink(b);
  return x && y ? x.id === y.id && x.start === y.start : a.trim() === b.trim();
};

export function SiteVideosEditor({ brand, view }: { brand: string; view: SiteVideosView }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  // Every box starts with what plays on the site now: MADP's saved link, else the website's built-in video.
  const [rows, setRows] = useState<Row[]>(() => view.rows.map((r) => ({ ...r, link: r.link || r.builtIn })));
  const [channel, setChannel] = useState(view.channel.link || view.channel.builtIn);
  const [reason, setReason] = useState('');
  const [newPage, setNewPage] = useState('');

  const problems = useMemo(() => {
    const out: Record<string, string> = {};
    for (const r of rows)
      if (r.link.trim() && !parseYouTubeLink(r.link)) out[r.page] = 'Not a YouTube video link';
    if (channel.trim() && !parseChannelLink(channel)) out.channel = 'Not a YouTube channel link';
    return out;
  }, [rows, channel]);
  const saved = (r: Row) => view.rows.find((x) => x.page === r.page)?.link ?? '';
  const live = (r: Row) => saved(r) || r.builtIn;
  const changed =
    rows.some((r) => !same(r.link, live(r))) ||
    rows.length !== view.rows.length ||
    channel.trim() !== (view.channel.link || view.channel.builtIn);

  const set = (page: string, link: string) =>
    setRows((rs) => rs.map((r) => (r.page === page ? { ...r, link } : r)));
  const add = () => {
    const p = SiteVideoPage.safeParse(newPage);
    if (!p.success) return void toast.error('Write a page path such as /about-us');
    if (rows.some((r) => r.page === p.data)) return void toast.error('That page is already in the list');
    setRows((rs) => [...rs, { page: p.data, label: p.data, builtIn: '', link: '', known: false }]);
    setNewPage('');
  };
  const save = () =>
    start(async () => {
      if (Object.keys(problems).length) return void toast.error('Fix the links marked in red first');
      const r = await siteVideosSaveAction({
        rows: rows.map((x) => ({ page: x.page, link: x.link.trim() })),
        channel: channel.trim() === view.channel.builtIn ? '' : channel.trim(),
        reason: reason.trim() || undefined,
      });
      if (!r.ok) return void toast.error(r.error);
      toast.success(`Saved and live on ${brand.toUpperCase()}. Visitors see it on their next page load.`);
      setReason('');
      router.refresh();
    });

  return (
    <div className="grid gap-4">
      <Card>
        <CardHeader
          title={`${rows.length} pages on ${brand.toUpperCase()}`}
          hint={
            view.page
              ? `Saved in MADP, version ${view.page.version}${view.page.publishedAt ? ` · ${fmtDate(view.page.publishedAt)}` : ''}.`
              : 'Not saved in MADP yet: the website plays its own videos, shown below. Press Save to keep them here.'
          }
          action={
            <button type="button" className={btn.primary} disabled={pending || !changed} onClick={save}>
              {pending ? 'Saving…' : 'Save'}
            </button>
          }
        />
        <Table head={['Page', 'YouTube link', 'Now on the site']}>
          {rows.map((r) => {
            const url = watch(r.link);
            const bad = problems[r.page];
            const dirty = !same(r.link, live(r));
            return (
              <tr key={r.page}>
                <td className="px-5 py-2.5 align-top">
                  <p className="font-medium">{r.label}</p>
                  <p className="font-mono text-[11px] text-fg-3">
                    {r.page === '*' ? 'every other page' : r.page}
                  </p>
                </td>
                <td className="w-[46%] px-5 py-2.5 align-top">
                  <input
                    className={`${input} ${bad ? 'border-red-500' : ''}`}
                    value={r.link}
                    onChange={(e) => set(r.page, e.target.value)}
                    placeholder={
                      r.builtIn ? r.builtIn : 'https://youtu.be/… (empty = opens the YouTube channel)'
                    }
                    aria-label={`YouTube link for ${r.label}`}
                  />
                  <p className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-fg-3">
                    {bad ? <span className="text-red-600">{bad}</span> : null}
                    {url ? (
                      <a
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-accent hover:underline"
                      >
                        Open on YouTube
                      </a>
                    ) : null}
                    {r.builtIn && !same(r.link, r.builtIn) ? (
                      <button
                        type="button"
                        className="text-accent hover:underline"
                        onClick={() => set(r.page, r.builtIn)}
                      >
                        Website’s video
                      </button>
                    ) : null}
                    {!r.known ? (
                      <button
                        type="button"
                        className="text-red-600 hover:underline"
                        onClick={() => setRows((rs) => rs.filter((x) => x.page !== r.page))}
                      >
                        Remove
                      </button>
                    ) : null}
                  </p>
                </td>
                <td className="px-5 py-2.5 align-top">
                  {dirty ? (
                    <Badge tone="warn">Changed, not saved</Badge>
                  ) : saved(r) ? (
                    <Badge tone="teal">From MADP</Badge>
                  ) : r.builtIn ? (
                    <Badge tone="neutral">Website’s own video</Badge>
                  ) : (
                    <Badge tone="neutral">No video (opens channel)</Badge>
                  )}
                </td>
              </tr>
            );
          })}
        </Table>
        <div className="flex flex-wrap items-end gap-2 border-t border-border px-5 py-3 text-[13px]">
          <label className="min-w-60 flex-1">
            Another page (only if the website has a video spot for it)
            <input
              className={input}
              value={newPage}
              onChange={(e) => setNewPage(e.target.value)}
              placeholder="/about-us"
            />
          </label>
          <button type="button" className={btn.secondary} onClick={add}>
            Add page
          </button>
        </div>
      </Card>
      <Card>
        <CardHeader
          title="YouTube channel"
          hint="Used by the Subscribe and “Watch on YouTube” buttons, and by pages without a video."
        />
        <div className="grid gap-3 px-5 py-4 text-[13px] md:grid-cols-2">
          <label>
            Channel link
            <input
              className={`${input} ${problems.channel ? 'border-red-500' : ''}`}
              value={channel}
              onChange={(e) => setChannel(e.target.value)}
              placeholder={view.channel.builtIn || 'https://www.youtube.com/@Name'}
            />
            {problems.channel ? <span className="text-[11px] text-red-600">{problems.channel}</span> : null}
          </label>
          <label>
            Reason (optional, kept in the audit log)
            <input
              className={input}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="New home page film"
            />
          </label>
        </div>
      </Card>
    </div>
  );
}
