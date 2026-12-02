'use client';

import { useMemo, useState } from 'react';
import { FlaskConical, Plus, ShieldAlert, X } from 'lucide-react';
import { Badge, Card, CardHeader, btn, input } from '@/components/ui';
import { useSupportCall } from '../use-call';
import { PANEL_LABEL } from '../shared';

export interface BankData {
  intents: {
    code: string;
    name: string;
    category: string;
    subCategory: string;
    panelScope: string[];
    memberLabelEn: string;
    memberLabelHi: string | null;
    active: boolean;
    sortOrder: number;
  }[];
  keywords: { id: string; intentCode: string; keyword: string; language: string; weight: number }[];
  synonyms: { word: string; mapsTo: string }[];
  sensitive: { word: string; language: string }[];
}

type Detection = {
  result: string;
  intent?: string;
  text: string;
  word?: string;
  options?: string[];
  scores: { intent: string; score: number; hits: string[] }[];
};

export function BankEditor({ bank }: { bank: BankData }) {
  const { pending, run } = useSupportCall();
  const [panel, setPanel] = useState('t2o');
  const [msg, setMsg] = useState('');
  const [res, setRes] = useState<Detection | null>(null);
  const [q, setQ] = useState('');
  const [kw, setKw] = useState({
    intentCode: bank.intents[0]?.code ?? '',
    keyword: '',
    weight: 3,
    language: 'en',
  });
  const [syn, setSyn] = useState({ word: '', mapsTo: '' });
  const [sens, setSens] = useState('');
  const [sensReason, setSensReason] = useState('');
  const byIntent = useMemo(() => {
    const m = new Map<string, BankData['keywords']>();
    for (const k of bank.keywords) m.set(k.intentCode, [...(m.get(k.intentCode) ?? []), k]);
    return m;
  }, [bank.keywords]);
  const shown = bank.intents.filter(
    (i) =>
      !q ||
      `${i.code} ${i.name} ${i.category}`.toLowerCase().includes(q.toLowerCase()) ||
      (byIntent.get(i.code) ?? []).some((k) => k.keyword.includes(q.toLowerCase())),
  );
  return (
    <div className="grid gap-4">
      <Card>
        <CardHeader
          title={
            <span className="inline-flex items-center gap-2">
              <FlaskConical className="size-4 text-accent" aria-hidden /> Test box
            </span>
          }
          hint="Type what a member might write. Nothing is saved."
        />
        <div className="grid gap-3 px-5 py-4 text-[13px] md:grid-cols-[160px_1fr_auto]">
          <select
            className={input}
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
            className={input}
            value={msg}
            onChange={(e) => setMsg(e.target.value)}
            placeholder="i did the survey yesterday but pionts not came"
            maxLength={1000}
          />
          <button
            className={btn.primary}
            disabled={pending || !msg.trim()}
            onClick={() =>
              run<Detection>(
                'POST',
                '/support/config/intents/test',
                { panel, message: msg },
                { then: setRes, refresh: false },
              )
            }
          >
            Test
          </button>
        </div>
        {res ? (
          <div className="grid gap-2 border-t border-border px-5 py-3 text-[13px]">
            <p>
              <Badge tone={res.result === 'MATCH' ? 'teal' : res.result === 'SENSITIVE' ? 'danger' : 'warn'}>
                {res.result}
              </Badge>{' '}
              {res.result === 'MATCH' ? (
                <strong>{res.intent}</strong>
              ) : res.result === 'SENSITIVE' ? (
                `goes to a person (“${res.word}”)`
              ) : res.result === 'CLARIFY' ? (
                `asks the member: ${res.options?.join(', ')}`
              ) : (
                'no clear topic: the member gets the menu'
              )}
            </p>
            <p className="text-[12px] text-fg-3">After cleaning: “{res.text}”</p>
            <ul className="flex flex-wrap gap-2">
              {res.scores.map((s) => (
                <li key={s.intent} className="rounded-lg border border-border px-2 py-1 text-[12px]">
                  <strong>{s.intent}</strong> {s.score}{' '}
                  <span className="text-fg-3">({s.hits.join(', ')})</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </Card>

      <Card>
        <CardHeader
          title="Add a keyword"
          hint="Weight 1 to 5: a clear winner needs 6 points and a lead of 2 over the next topic."
        />
        <div className="grid gap-2 px-5 py-4 text-[13px] sm:grid-cols-[1fr_1.4fr_90px_90px_auto]">
          <select
            className={input}
            value={kw.intentCode}
            onChange={(e) => setKw({ ...kw, intentCode: e.target.value })}
            aria-label="Intent"
          >
            {bank.intents.map((i) => (
              <option key={i.code} value={i.code}>
                {i.code} · {i.name}
              </option>
            ))}
          </select>
          <input
            className={input}
            value={kw.keyword}
            onChange={(e) => setKw({ ...kw, keyword: e.target.value })}
            placeholder="gift card not received"
            maxLength={80}
          />
          <select
            className={input}
            value={kw.weight}
            onChange={(e) => setKw({ ...kw, weight: Number(e.target.value) })}
            aria-label="Weight"
          >
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
          <select
            className={input}
            value={kw.language}
            onChange={(e) => setKw({ ...kw, language: e.target.value })}
            aria-label="Language"
          >
            <option value="en">English</option>
            <option value="hi">Hindi</option>
          </select>
          <button
            className={btn.primary}
            disabled={pending || kw.keyword.trim().length < 2}
            onClick={() =>
              run('POST', '/support/config/keywords', kw, {
                ok: 'Keyword saved',
                then: () => setKw({ ...kw, keyword: '' }),
              })
            }
          >
            <Plus className="size-4" aria-hidden /> Add
          </button>
        </div>
      </Card>

      <Card>
        <CardHeader
          title={`Intents (${bank.intents.length})`}
          action={
            <input
              className={`${input} w-56`}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Find an intent or word"
              aria-label="Find"
            />
          }
        />
        <ul className="divide-y divide-border">
          {shown.map((i) => (
            <li key={i.code} className="grid gap-2 px-5 py-3 text-[13px] lg:grid-cols-[260px_1fr]">
              <div className="min-w-0">
                <p className="font-semibold">
                  <span className="font-mono text-accent">{i.code}</span> {i.name}{' '}
                  {i.active ? null : <Badge tone="warn">Off</Badge>}
                </p>
                <p className="text-[11.5px] text-fg-3">
                  {i.category} › {i.subCategory}
                </p>
                <p className="text-[11px] text-fg-3">
                  {i.panelScope.map((p) => p.toUpperCase()).join(' · ')}
                </p>
              </div>
              <div className="flex flex-wrap content-start gap-1.5">
                {(byIntent.get(i.code) ?? []).map((k) => (
                  <span
                    key={k.id}
                    className="inline-flex items-center gap-1 rounded-full border border-border bg-surface-2 px-2 py-0.5 text-[12px]"
                  >
                    {k.keyword}
                    <span className="num rounded bg-accent-soft px-1 text-[10px] font-bold text-accent">
                      {k.weight}
                    </span>
                    {k.language === 'hi' ? <span className="text-[10px] text-fg-3">hi</span> : null}
                    <button
                      className="rounded-full text-fg-3 hover:text-danger"
                      aria-label={`Remove ${k.keyword}`}
                      disabled={pending}
                      onClick={() =>
                        run('DELETE', `/support/config/keywords/${k.id}`, undefined, {
                          ok: 'Keyword removed',
                        })
                      }
                    >
                      <X className="size-3" aria-hidden />
                    </button>
                  </span>
                ))}
              </div>
            </li>
          ))}
        </ul>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Synonyms and spelling fixes"
            hint="Applied before scoring: “pionts” → “points”, “paisa” → “reward”."
          />
          <div className="flex flex-wrap gap-2 px-5 pt-4">
            <input
              className={`${input} w-36`}
              value={syn.word}
              onChange={(e) => setSyn({ ...syn, word: e.target.value })}
              placeholder="pionts"
              aria-label="Word"
            />
            <input
              className={`${input} w-36`}
              value={syn.mapsTo}
              onChange={(e) => setSyn({ ...syn, mapsTo: e.target.value })}
              placeholder="points"
              aria-label="Means"
            />
            <button
              className={btn.secondary}
              disabled={pending || syn.word.length < 2 || syn.mapsTo.length < 2}
              onClick={() =>
                run('POST', '/support/config/synonyms', syn, {
                  ok: 'Saved',
                  then: () => setSyn({ word: '', mapsTo: '' }),
                })
              }
            >
              Add
            </button>
          </div>
          <ul className="flex max-h-80 flex-wrap gap-1.5 overflow-y-auto px-5 py-4">
            {bank.synonyms.map((s) => (
              <li
                key={s.word}
                className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-[12px]"
              >
                {s.word} → <strong>{s.mapsTo}</strong>
                <button
                  className="text-fg-3 hover:text-danger"
                  aria-label={`Remove ${s.word}`}
                  onClick={() =>
                    run('DELETE', `/support/config/synonyms/${encodeURIComponent(s.word)}`, undefined, {
                      ok: 'Removed',
                    })
                  }
                >
                  <X className="size-3" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <CardHeader
            title={
              <span className="inline-flex items-center gap-2">
                <ShieldAlert className="size-4 text-danger" aria-hidden /> Sensitive words
              </span>
            }
            hint="Any of these sends the ticket straight to a person at top priority, with no automatic answer. Removing one needs a Super Admin and a reason."
          />
          <div className="flex flex-wrap gap-2 px-5 pt-4">
            <input
              className={`${input} w-48`}
              value={sens}
              onChange={(e) => setSens(e.target.value)}
              placeholder="side effect"
              aria-label="Word"
            />
            <button
              className={btn.secondary}
              disabled={pending || sens.trim().length < 2}
              onClick={() =>
                run(
                  'POST',
                  '/support/config/sensitive',
                  { word: sens, language: 'en' },
                  { ok: 'Added', then: () => setSens('') },
                )
              }
            >
              Add
            </button>
            <input
              className={`${input} w-56`}
              value={sensReason}
              onChange={(e) => setSensReason(e.target.value)}
              placeholder="Reason to remove a word"
              aria-label="Reason to remove"
            />
          </div>
          <ul className="flex max-h-80 flex-wrap gap-1.5 overflow-y-auto px-5 py-4">
            {bank.sensitive.map((s) => (
              <li
                key={s.word}
                className="inline-flex items-center gap-1 rounded-full border border-danger/30 bg-danger-soft px-2 py-0.5 text-[12px] text-danger"
              >
                {s.word}
                <button
                  className="hover:opacity-70 disabled:opacity-30"
                  aria-label={`Remove ${s.word}`}
                  disabled={pending || sensReason.trim().length < 3}
                  title={sensReason.trim().length < 3 ? 'Write a reason first' : 'Remove'}
                  onClick={() =>
                    run(
                      'POST',
                      `/support/config/sensitive/${encodeURIComponent(s.word)}/delete`,
                      { reason: sensReason },
                      { ok: 'Removed' },
                    )
                  }
                >
                  <X className="size-3" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
