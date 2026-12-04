'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { surveyCreateAction } from '@/app/panel-actions';
import { Card, CardHeader, btn, input } from '@/components/ui';

/** `segments` are the brand's own member segments (lib/panel-segments.ts): MHO has no "b2c". */
export function NewSurvey({
  segments,
  minQualityDefault = null,
}: {
  segments: { key: string; label: string }[];
  /** A new survey's minimum quality score from Quality thresholds (none until one is set). */
  minQualityDefault?: number | null;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [f, setF] = useState({
    name: '',
    slug: '',
    category: segments[0]?.key ?? 'b2c',
    source: '',
    points: '100',
    loi: '10',
    link: '',
    minQualityScore: minQualityDefault != null ? String(minQualityDefault) : '',
  });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) =>
    setF({ ...f, [k]: e.target.value });
  const create = () =>
    start(async () => {
      const r = await surveyCreateAction({
        name: f.name,
        slug:
          f.slug ||
          f.name
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, ''),
        category: f.category,
        source: f.source,
        points: Number(f.points),
        loi: Number(f.loi),
        ...(f.link ? { link: f.link } : {}),
        ...(f.minQualityScore ? { minQualityScore: Number(f.minQualityScore) } : {}),
      });
      if (!r.ok) return void toast.error(r.error);
      toast.success('Draft survey created');
      router.push(`/surveys/${r.data.id}`);
    });
  return (
    <Card>
      <CardHeader title="New survey" hint="Starts as a draft. It needs a link before it can go live." />
      <div className="grid gap-3 px-5 py-4 text-[13px] md:grid-cols-4">
        <label className="md:col-span-2">
          Name
          <input className={input} value={f.name} onChange={set('name')} />
        </label>
        <label>
          Slug
          <input className={input} value={f.slug} onChange={set('slug')} placeholder="from the name" />
        </label>
        <label>
          Segment
          <select className={input} value={f.category} onChange={set('category')}>
            {segments.map(({ key, label }) => (
              <option key={key} value={key}>
                {label} ({key})
              </option>
            ))}
          </select>
        </label>
        <label>
          Source (client or supplier)
          <input className={input} value={f.source} onChange={set('source')} />
        </label>
        <label>
          Points
          <input className={input} type="number" value={f.points} onChange={set('points')} />
        </label>
        <label>
          Length (minutes)
          <input className={input} type="number" value={f.loi} onChange={set('loi')} />
        </label>
        <label>
          Minimum quality score
          <input
            className={input}
            type="number"
            value={f.minQualityScore}
            onChange={set('minQualityScore')}
            placeholder="none"
          />
        </label>
        <label className="md:col-span-3">
          Survey link (https)
          <input className={input} value={f.link} onChange={set('link')} />
        </label>
        <div className="flex items-end">
          <button className={btn.primary} disabled={pending || !f.name || !f.source} onClick={create}>
            Create draft
          </button>
        </div>
      </div>
    </Card>
  );
}
