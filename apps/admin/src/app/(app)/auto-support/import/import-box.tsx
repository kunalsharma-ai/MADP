'use client';

import { useState } from 'react';
import { FileUp, Play } from 'lucide-react';
import { Badge, Card, CardHeader, btn, input } from '@/components/ui';
import { useSupportCall } from '../use-call';

const KINDS: { kind: string; label: string; header: string }[] = [
  {
    kind: 'intents',
    label: 'Intents',
    header: 'intent_code,name,category,sub_category,panel_scope,member_label_en,member_label_hi',
  },
  { kind: 'keywords', label: 'Keywords', header: 'intent_code,keyword,language,weight' },
  { kind: 'synonyms', label: 'Synonyms', header: 'word,maps_to' },
  {
    kind: 'rules',
    label: 'Rules',
    header:
      'rule_id,intent_code,panel_scope,priority,conditions_json,action_code,action_value,template_key,fail_template_key,next_status',
  },
  {
    kind: 'templates',
    label: 'Templates',
    header: 'template_key,panel_code,language,variant_no,subject,body',
  },
  { kind: 'faq', label: 'FAQ', header: 'panel_code,language,topic,title,body,keywords' },
  { kind: 'sensitive', label: 'Sensitive words', header: 'word,language' },
];

interface ImportResult {
  ok: boolean;
  saved: boolean;
  total: number;
  errors: number;
  results: { row: number; ok: boolean; key: string; errors: string[] }[];
}
interface Replay {
  total: number;
  right: number;
  accuracy: number | null;
  target: number;
  clarify: number;
  none: number;
  byIntent: { intent: string; total: number; right: number; accuracy: number }[];
  wrong: { row: number; expected: string; got: string; message: string }[];
  error?: string;
}

async function readFile(f: File | undefined): Promise<string | null> {
  if (!f) return null;
  if (f.size > 10 * 1024 * 1024) return null;
  return f.text();
}

export function ImportBox() {
  const { pending, run } = useSupportCall();
  const [kind, setKind] = useState('keywords');
  const [csv, setCsv] = useState('');
  const [res, setRes] = useState<ImportResult | null>(null);
  const [replayCsv, setReplayCsv] = useState('');
  const [replay, setReplay] = useState<Replay | null>(null);
  const k = KINDS.find((x) => x.kind === kind)!;
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <Card>
        <CardHeader
          title={
            <span className="inline-flex items-center gap-2">
              <FileUp className="size-4 text-accent" aria-hidden /> Import a bank file
            </span>
          }
          hint="UTF-8 CSV with a header row. In bodies, \n starts a new line."
        />
        <div className="grid gap-3 px-5 py-4 text-[13px]">
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="File type">
            {KINDS.map((x) => (
              <button
                key={x.kind}
                role="tab"
                aria-selected={kind === x.kind}
                className={`rounded-full border px-3 py-1 text-[12px] font-medium ${kind === x.kind ? 'border-accent bg-accent text-white' : 'border-border'}`}
                onClick={() => {
                  setKind(x.kind);
                  setRes(null);
                }}
              >
                {x.label}
              </button>
            ))}
          </div>
          <p className="break-all rounded-lg bg-surface-2 px-2 py-1 font-mono text-[11px] text-fg-2">
            {k.header}
          </p>
          <input
            type="file"
            accept=".csv,text/csv"
            className="text-[12px]"
            onChange={async (e) => {
              const t = await readFile(e.target.files?.[0]);
              if (t !== null) setCsv(t);
              setRes(null);
            }}
          />
          <textarea
            className={`${input} min-h-40 font-mono text-[12px]`}
            value={csv}
            onChange={(e) => {
              setCsv(e.target.value);
              setRes(null);
            }}
            placeholder={`${k.header}\n…`}
            spellCheck={false}
          />
          <div className="flex flex-wrap gap-2">
            <button
              className={btn.secondary}
              disabled={pending || !csv.trim()}
              onClick={() =>
                run<ImportResult>(
                  'POST',
                  '/support/config/import',
                  { kind, csv, dryRun: true },
                  { then: setRes, refresh: false },
                )
              }
            >
              Check (dry run)
            </button>
            <button
              className={btn.primary}
              disabled={pending || !res?.ok || res.saved}
              onClick={() =>
                run<ImportResult>(
                  'POST',
                  '/support/config/import',
                  { kind, csv, dryRun: false },
                  { ok: 'Imported', then: setRes },
                )
              }
            >
              Save {res?.ok ? `${res.total} rows` : ''}
            </button>
          </div>
          {res ? (
            <div className="grid gap-1.5">
              <p>
                {res.saved ? (
                  <Badge tone="teal">Saved</Badge>
                ) : res.ok ? (
                  <Badge tone="teal">No errors</Badge>
                ) : (
                  <Badge tone="danger">{res.errors} rows with errors</Badge>
                )}{' '}
                {res.total} rows
              </p>
              <ul className="grid max-h-72 gap-1 overflow-y-auto text-[12px]">
                {res.results
                  .filter((r) => !r.ok)
                  .concat(res.results.filter((r) => r.ok).slice(0, 20))
                  .map((r) => (
                    <li key={r.row} className={r.ok ? 'text-fg-3' : 'text-danger'}>
                      Row {r.row} · {r.key} {r.ok ? '✓' : `— ${r.errors.join('; ')}`}
                    </li>
                  ))}
              </ul>
            </div>
          ) : null}
        </div>
      </Card>
      <Card>
        <CardHeader
          title={
            <span className="inline-flex items-center gap-2">
              <Play className="size-4 text-accent" aria-hidden /> Replay test
            </span>
          }
          hint="Columns: panel_code, category, sub_category, message, expected_intent. Nothing is saved except the score."
        />
        <div className="grid gap-3 px-5 py-4 text-[13px]">
          <input
            type="file"
            accept=".csv,text/csv"
            className="text-[12px]"
            onChange={async (e) => {
              const t = await readFile(e.target.files?.[0]);
              if (t !== null) setReplayCsv(t);
            }}
          />
          <textarea
            className={`${input} min-h-32 font-mono text-[12px]`}
            value={replayCsv}
            onChange={(e) => setReplayCsv(e.target.value)}
            placeholder={
              'panel_code,category,sub_category,message,expected_intent\nt2o,,,my points not added for survey,R2'
            }
            spellCheck={false}
          />
          <button
            className={btn.primary}
            disabled={pending || !replayCsv.trim()}
            onClick={() =>
              run<Replay>('POST', '/support/config/replay', { csv: replayCsv }, { then: setReplay })
            }
          >
            Run replay
          </button>
          {replay ? (
            replay.error ? (
              <p className="text-danger">{replay.error}</p>
            ) : (
              <div className="grid gap-2">
                <p className="text-[15px]">
                  <strong className={(replay.accuracy ?? 0) >= replay.target ? 'text-teal' : 'text-warn'}>
                    {replay.accuracy ?? '—'}%
                  </strong>{' '}
                  right ({replay.right} of {replay.total}); target {replay.target}% · {replay.clarify} would
                  get the menu · {replay.none} no topic
                </p>
                <ul className="flex flex-wrap gap-1.5 text-[12px]">
                  {replay.byIntent.map((b) => (
                    <li
                      key={b.intent}
                      className={`rounded-full px-2 py-0.5 ${b.accuracy >= 90 ? 'bg-teal-soft' : 'bg-warn-soft'}`}
                    >
                      {b.intent} {b.accuracy}% ({b.right}/{b.total})
                    </li>
                  ))}
                </ul>
                <ul className="grid max-h-60 gap-1 overflow-y-auto text-[12px]">
                  {replay.wrong.slice(0, 100).map((w) => (
                    <li key={w.row}>
                      Row {w.row}: expected <strong>{w.expected}</strong>, got <strong>{w.got}</strong> —{' '}
                      <span className="text-fg-3">{w.message}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )
          ) : null}
        </div>
      </Card>
    </div>
  );
}
