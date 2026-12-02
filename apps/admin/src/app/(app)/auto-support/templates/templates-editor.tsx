'use client';

import { useMemo, useRef, useState } from 'react';
import { Eye, Plus } from 'lucide-react';
import { Badge, Card, CardHeader, btn, input } from '@/components/ui';
import { useSupportCall } from '../use-call';
import { PANEL_LABEL } from '../shared';

export interface Template {
  id: string;
  templateKey: string;
  panel: string;
  language: string;
  variantNo: number;
  subject: string;
  body: string;
  active: boolean;
  version: number;
}

export function TemplatesEditor({ templates, fields }: { templates: Template[]; fields: string[] }) {
  const { pending, run } = useSupportCall();
  const [panel, setPanel] = useState('t2o');
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState<
    (Omit<Template, 'id' | 'version'> & { id?: string; version?: number }) | null
  >(null);
  const [reason, setReason] = useState('');
  const [preview, setPreview] = useState<{
    ok: boolean;
    subject?: string;
    body?: string;
    error?: string;
  } | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const keys = useMemo(() => {
    const m = new Map<string, Template[]>();
    for (const t of templates.filter((t) => t.panel === panel))
      m.set(t.templateKey, [...(m.get(t.templateKey) ?? []), t]);
    return [...m.entries()]
      .filter(
        ([k, v]) =>
          !q ||
          k.toLowerCase().includes(q.toLowerCase()) ||
          v.some((t) => t.body.toLowerCase().includes(q.toLowerCase())),
      )
      .sort((a, b) => a[0].localeCompare(b[0]));
  }, [templates, panel, q]);
  const insert = (f: string) => {
    if (!edit) return;
    const el = area.current;
    const at = el?.selectionStart ?? edit.body.length;
    setEdit({ ...edit, body: `${edit.body.slice(0, at)}{{${f}}}${edit.body.slice(at)}` });
  };
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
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
          <input
            className={`${input} w-52`}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Find a template"
            aria-label="Find"
          />
          <button
            className={`${btn.secondary} ml-auto`}
            onClick={() => {
              setEdit({
                templateKey: 'TPL-',
                panel,
                language: 'en',
                variantNo: 1,
                subject: '',
                body: '',
                active: true,
              });
              setPreview(null);
            }}
          >
            <Plus className="size-4" aria-hidden /> New
          </button>
        </div>
        <ul className="max-h-[70vh] divide-y divide-border overflow-y-auto">
          {keys.map(([k, list]) => (
            <li key={k} className="px-5 py-3 text-[13px]">
              <p className="font-mono text-[12.5px] font-semibold">{k}</p>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {list
                  .sort((a, b) => a.language.localeCompare(b.language) || a.variantNo - b.variantNo)
                  .map((t) => (
                    <button
                      key={t.id}
                      className={`rounded-full border px-2 py-0.5 text-[11.5px] transition hover:border-accent ${edit?.id === t.id ? 'border-accent bg-accent-soft' : 'border-border'}`}
                      onClick={() => {
                        setEdit({ ...t });
                        setPreview(null);
                      }}
                    >
                      {t.language.toUpperCase()} v{t.variantNo} {t.active ? '' : '(off)'}
                    </button>
                  ))}
                {!list.some((t) => t.language === 'hi') ? <Badge tone="warn">No Hindi yet</Badge> : null}
                {list.filter((t) => t.language === 'en').length < 2 ? (
                  <Badge tone="warn">1 version</Badge>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      </Card>
      {edit ? (
        <Card>
          <CardHeader
            title={
              edit.id
                ? `${edit.templateKey} · ${edit.language.toUpperCase()} v${edit.variantNo}`
                : 'New template'
            }
            hint="Click a field to insert it where the cursor is."
          />
          <div className="grid gap-3 px-5 py-4 text-[13px]">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <label className="col-span-2 text-[12px] text-fg-3">
                Key
                <input
                  className={input}
                  value={edit.templateKey}
                  disabled={!!edit.id}
                  onChange={(e) => setEdit({ ...edit, templateKey: e.target.value.toUpperCase() })}
                />
              </label>
              <label className="text-[12px] text-fg-3">
                Language
                <select
                  className={input}
                  value={edit.language}
                  disabled={!!edit.id}
                  onChange={(e) => setEdit({ ...edit, language: e.target.value })}
                >
                  <option value="en">English</option>
                  <option value="hi">Hindi</option>
                </select>
              </label>
              <label className="text-[12px] text-fg-3">
                Version
                <input
                  className={input}
                  type="number"
                  min={1}
                  max={9}
                  value={edit.variantNo}
                  disabled={!!edit.id}
                  onChange={(e) => setEdit({ ...edit, variantNo: Number(e.target.value) })}
                />
              </label>
            </div>
            <label className="text-[12px] text-fg-3">
              Subject
              <input
                className={input}
                value={edit.subject}
                onChange={(e) => setEdit({ ...edit, subject: e.target.value })}
                maxLength={150}
              />
            </label>
            <label className="text-[12px] text-fg-3">
              Body
              <textarea
                ref={area}
                className={`${input} min-h-64 font-[inherit]`}
                value={edit.body}
                onChange={(e) => setEdit({ ...edit, body: e.target.value })}
                maxLength={5000}
              />
            </label>
            <details className="text-[12px]">
              <summary className="cursor-pointer font-semibold">Fields you can use ({fields.length})</summary>
              <div className="mt-2 flex max-h-40 flex-wrap gap-1 overflow-y-auto">
                {fields.map((f) => (
                  <button
                    key={f}
                    className="rounded border border-border px-1.5 py-0.5 font-mono text-[11px] hover:border-accent"
                    onClick={() => insert(f)}
                  >
                    {f}
                  </button>
                ))}
              </div>
              <p className="mt-1 text-fg-3">Optional parts: {'{{#if field}} … {{else}} … {{/if}}'}.</p>
            </details>
            <label className="flex items-center gap-2 text-[12px]">
              <input
                type="checkbox"
                checked={edit.active}
                onChange={(e) => setEdit({ ...edit, active: e.target.checked })}
              />{' '}
              In use
            </label>
            <label className="text-[12px] text-fg-3">
              Why this change
              <input
                className={input}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                maxLength={255}
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <button
                className={btn.secondary}
                disabled={pending}
                onClick={() =>
                  run(
                    'POST',
                    '/support/config/templates/preview',
                    { panel: edit.panel, subject: edit.subject, body: edit.body },
                    { then: setPreview as never, refresh: false },
                  )
                }
              >
                <Eye className="size-4" aria-hidden /> Preview
              </button>
              <button
                className={btn.primary}
                disabled={pending || edit.subject.length < 2 || edit.body.length < 10}
                onClick={() =>
                  run(
                    'PUT',
                    '/support/config/templates',
                    {
                      templateKey: edit.templateKey,
                      panel: edit.panel,
                      language: edit.language,
                      variantNo: edit.variantNo,
                      subject: edit.subject,
                      body: edit.body,
                      active: edit.active,
                      reason: reason || undefined,
                    },
                    { ok: 'Template saved' },
                  )
                }
              >
                Save
              </button>
              <button className={btn.ghost} onClick={() => setEdit(null)}>
                Close
              </button>
            </div>
            {preview ? (
              preview.ok ? (
                <div className="rounded-xl border border-teal/30 bg-teal-soft p-3">
                  <p className="font-semibold">{preview.subject}</p>
                  <p className="mt-1 whitespace-pre-wrap text-[12.5px]">{preview.body}</p>
                </div>
              ) : (
                <p className="rounded-xl bg-danger-soft p-3 text-[12.5px] text-danger">{preview.error}</p>
              )
            ) : null}
          </div>
        </Card>
      ) : (
        <Card>
          <CardHeader
            title="Pick a template"
            hint="Or add a new one. Each key needs a version for every panel."
          />
        </Card>
      )}
    </div>
  );
}
