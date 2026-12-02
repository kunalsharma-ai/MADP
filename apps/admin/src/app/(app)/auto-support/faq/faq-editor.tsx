'use client';

import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Badge, Card, CardHeader, Table, btn, fmt, input } from '@/components/ui';
import { useSupportCall } from '../use-call';
import { PANEL_LABEL } from '../shared';

export interface Faq {
  id: string;
  panel: string;
  language: 'en' | 'hi';
  topic: string;
  title: string;
  body: string;
  keywords: string[];
  active: boolean;
  views: number;
  helpfulYes: number;
  helpfulNo: number;
}
const TOPICS = ['points', 'rewards', 'surveys', 'profile', 'account', 'other'];

export function FaqEditor({ rows }: { rows: Faq[] }) {
  const { pending, run } = useSupportCall();
  const [panel, setPanel] = useState('t2o');
  const [edit, setEdit] = useState<
    (Omit<Faq, 'id' | 'views' | 'helpfulYes' | 'helpfulNo'> & { id?: string; kw: string }) | null
  >(null);
  const list = rows.filter((r) => r.panel === panel);
  const save = () => {
    if (!edit) return;
    const body = {
      panel: edit.panel,
      language: edit.language,
      topic: edit.topic,
      title: edit.title,
      body: edit.body,
      keywords: edit.kw
        .split(',')
        .map((k) => k.trim().toLowerCase())
        .filter((k) => k.length >= 2),
      active: edit.active,
    };
    run(edit.id ? 'PUT' : 'POST', edit.id ? `/support/config/faq/${edit.id}` : '/support/config/faq', body, {
      ok: 'Article saved',
      then: () => setEdit(null),
    });
  };
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
      <Card>
        <div className="flex flex-wrap items-center gap-2 px-5 py-4">
          <select
            className={`${input} w-52`}
            value={panel}
            onChange={(e) => setPanel(e.target.value)}
            aria-label="Panel"
          >
            {Object.entries(PANEL_LABEL).map(([c, n]) => (
              <option key={c} value={c}>
                {n}
              </option>
            ))}
          </select>
          <button
            className={`${btn.secondary} ml-auto`}
            onClick={() =>
              setEdit({
                panel,
                language: 'en',
                topic: 'points',
                title: '',
                body: '',
                keywords: [],
                kw: '',
                active: true,
              })
            }
          >
            <Plus className="size-4" aria-hidden /> New article
          </button>
        </div>
        <Table head={['Article', 'Topic', 'Views', 'Helped', 'State']}>
          {list.map((r) => (
            <tr
              key={r.id}
              className="cursor-pointer"
              onClick={() => setEdit({ ...r, kw: r.keywords.join(', ') })}
            >
              <td className="px-5 py-2.5 font-medium">
                {r.title} {r.language === 'hi' ? <Badge>HI</Badge> : null}
              </td>
              <td className="px-5 py-2.5 capitalize text-fg-2">{r.topic}</td>
              <td className="num px-5 py-2.5">{fmt(r.views)}</td>
              <td className="num px-5 py-2.5">
                {fmt(r.helpfulYes)} / {fmt(r.helpfulYes + r.helpfulNo)}
              </td>
              <td className="px-5 py-2.5">
                {r.active ? <Badge tone="teal">Shown</Badge> : <Badge tone="warn">Hidden</Badge>}
              </td>
            </tr>
          ))}
        </Table>
      </Card>
      {edit ? (
        <Card>
          <CardHeader
            title={edit.id ? 'Edit article' : 'New article'}
            hint="Plain text. Never name a health condition or survey topic for MyHealthOpinions."
          />
          <div className="grid gap-3 px-5 py-4 text-[13px]">
            <div className="grid grid-cols-2 gap-2">
              <label className="text-[12px] text-fg-3">
                Topic
                <select
                  className={input}
                  value={edit.topic}
                  onChange={(e) => setEdit({ ...edit, topic: e.target.value })}
                >
                  {TOPICS.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </label>
              <label className="text-[12px] text-fg-3">
                Language
                <select
                  className={input}
                  value={edit.language}
                  onChange={(e) => setEdit({ ...edit, language: e.target.value as 'en' | 'hi' })}
                >
                  <option value="en">English</option>
                  <option value="hi">Hindi</option>
                </select>
              </label>
            </div>
            <label className="text-[12px] text-fg-3">
              Question
              <input
                className={input}
                value={edit.title}
                onChange={(e) => setEdit({ ...edit, title: e.target.value })}
                maxLength={200}
              />
            </label>
            <label className="text-[12px] text-fg-3">
              Answer
              <textarea
                className={`${input} min-h-48`}
                value={edit.body}
                onChange={(e) => setEdit({ ...edit, body: e.target.value })}
                maxLength={8000}
              />
            </label>
            <label className="text-[12px] text-fg-3">
              Search words (comma separated)
              <input
                className={input}
                value={edit.kw}
                onChange={(e) => setEdit({ ...edit, kw: e.target.value })}
              />
            </label>
            <label className="flex items-center gap-2 text-[12px]">
              <input
                type="checkbox"
                checked={edit.active}
                onChange={(e) => setEdit({ ...edit, active: e.target.checked })}
              />{' '}
              Show on the Help page
            </label>
            <div className="flex gap-2">
              <button
                className={btn.primary}
                disabled={pending || edit.title.length < 5 || edit.body.length < 10}
                onClick={save}
              >
                Save
              </button>
              <button className={btn.ghost} onClick={() => setEdit(null)}>
                Close
              </button>
            </div>
          </div>
        </Card>
      ) : null}
    </div>
  );
}
