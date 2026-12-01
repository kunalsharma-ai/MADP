'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { CheckCircle2, Copy, FlaskConical, XCircle } from 'lucide-react';
import { NETWORK_FILE_COLUMNS } from '@madp/contracts';
import { btn } from '@/components/ui';
import { PushKey } from './network-forms';
import { download, type Network } from './model';

const copy = (t: string, what: string) =>
  navigator.clipboard.writeText(t).then(
    () => toast.success(`${what} copied`),
    () => toast.error('Could not copy; select it by hand'),
  );

async function hmac(key: string, text: string) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(text));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Live push setup: the address, a ready example, a readiness check and a signature checker that runs in your browser. */
export function PushSetup({ n, origin, canEdit }: { n: Network; origin: string; canEdit: boolean }) {
  const url = `${origin}/api/v1/networks/${n.panel}/push`;
  const example = `TS=$(date +%s); BATCH=batch-$(date +%Y%m%d%H%M%S)
BODY='{"members":[{"memberId":"demo-1001","category":"b2c","email":"demo-1001@example.invalid"}]}'
SIG=$(printf '%s' "$TS.$BATCH.$BODY" | openssl dgst -sha256 -hmac "$MADP_PUSH_KEY" | sed 's/^.* //')
curl -X POST '${url}' \\
  -H 'content-type: application/json' -H "x-madp-batch: $BATCH" \\
  -H "x-madp-timestamp: $TS" -H "x-madp-signature: v1=$SIG" --data "$BODY"`;
  const ready = [
    { ok: n.liveApproved, label: 'Live sync approved on Panel connections' },
    { ok: n.pushKey.set, label: n.pushKey.set ? `Push key made (${n.pushKey.hint})` : 'Push key made' },
    { ok: n.batches.some((b) => b.source === 'push'), label: 'First push received' },
  ];
  const [key, setKey] = useState('');
  const [body, setBody] = useState('{"members":[]}');
  const [batch, setBatch] = useState('batch-test-0001');
  const [ts, setTs] = useState(() => String(Math.floor(Date.now() / 1000)));
  const [sig, setSig] = useState<string | null>(null);
  return (
    <div className="space-y-4">
      <div className="grid gap-2 sm:grid-cols-3">
        {ready.map((r) => (
          <div key={r.label} className={`flex items-center gap-2 rounded-2xl border p-2.5 text-[12.5px] ${r.ok ? 'border-[#a7f3d0] bg-[#ecfdf5] text-[#047857]' : 'border-border text-fg-2'}`}>
            {r.ok ? <CheckCircle2 className="size-4 shrink-0" aria-hidden /> : <XCircle className="size-4 shrink-0 text-fg-3" aria-hidden />}
            {r.label}
          </div>
        ))}
      </div>
      <div className="rounded-2xl border border-border p-3">
        <p className="mb-1 text-[12px] font-semibold text-fg-2">Address the network sends to</p>
        <div className="flex items-center gap-2">
          <code className="min-w-0 flex-1 truncate rounded-lg bg-surface-2 px-2 py-1.5 font-mono text-[12px]">{url}</code>
          <button className={btn.secondary} onClick={() => copy(url, 'Address')}>
            <Copy className="size-4" aria-hidden /> Copy
          </button>
        </div>
        <p className="mt-3 mb-1 text-[12px] font-semibold text-fg-2">Ready-made example (the partner puts their key in MADP_PUSH_KEY)</p>
        <pre className="max-h-40 overflow-auto rounded-lg bg-[#0f172a] p-2.5 text-[11px] leading-relaxed text-[#e2e8f0]">{example}</pre>
        <button className={`${btn.secondary} mt-2`} onClick={() => copy(example, 'Example')}>
          <Copy className="size-4" aria-hidden /> Copy the example
        </button>
      </div>
      <details className="rounded-2xl border border-border p-3">
        <summary className="flex cursor-pointer items-center gap-2 text-[13px] font-semibold text-fg">
          <FlaskConical className="size-4 text-[#8b5cf6]" aria-hidden /> Test a signature
        </summary>
        <p className="mt-1 text-[11.5px] text-fg-3">
          When the partner says “MADP rejects our push”, paste what they send. The signature is worked out here in your browser; the key never
          leaves this page and nothing is sent to MADP.
        </p>
        <div className="mt-2 grid gap-2 sm:grid-cols-3">
          <input className="rounded-lg border border-border bg-surface px-2 py-1 text-[12px]" type="password" placeholder="Push key" value={key} onChange={(e) => setKey(e.target.value)} aria-label="Push key" />
          <input className="rounded-lg border border-border bg-surface px-2 py-1 font-mono text-[12px]" value={batch} onChange={(e) => setBatch(e.target.value)} aria-label="Batch" />
          <input className="rounded-lg border border-border bg-surface px-2 py-1 font-mono text-[12px]" value={ts} onChange={(e) => setTs(e.target.value)} aria-label="Timestamp" />
          <textarea className="rounded-lg border border-border bg-surface px-2 py-1 font-mono text-[12px] sm:col-span-3" rows={3} value={body} onChange={(e) => setBody(e.target.value)} aria-label="Body" />
        </div>
        <button className={`${btn.primary} mt-2`} disabled={!key} onClick={async () => setSig(await hmac(key, `${ts}.${batch}.${body}`))}>
          Work out the signature
        </button>
        {sig ? (
          <p className="mt-2 break-all rounded-lg bg-surface-2 px-2 py-1.5 font-mono text-[11.5px]">
            x-madp-signature: v1={sig}
            {Math.abs(Date.now() / 1000 - Number(ts)) > 300 ? <span className="block font-sans text-[#be123c]">This timestamp is more than 5 minutes old: MADP would reject it.</span> : null}
          </p>
        ) : null}
      </details>
      {canEdit ? (
        <div className="rounded-2xl border border-border p-3">
          <p className="mb-2 text-[12px] font-semibold text-fg-2">Push key</p>
          <PushKey panel={n.panel} set={n.pushKey.set} hint={n.pushKey.hint} />
        </div>
      ) : null}
    </div>
  );
}

/** A guide Kunal sends the partner himself: columns, push address and signing, in one Markdown file. */
export function partnerGuide(n: Network, origin: string) {
  const cols = (Object.keys(NETWORK_FILE_COLUMNS) as (keyof typeof NETWORK_FILE_COLUMNS)[])
    .map(
      (k) =>
        `### ${k[0]!.toUpperCase()}${k.slice(1)}\n\n| Column | Needed | What goes in it |\n|---|---|---|\n${NETWORK_FILE_COLUMNS[k]
          .map((c) => `| ${c.aliases[0] ?? c.field} | ${c.required ? 'yes' : ''} | ${c.help} |`)
          .join('\n')}`,
    )
    .join('\n\n');
  const text = `# Sending data to MADP: ${n.name}

You can send us your members, questions and answers in two ways. Both are safe and private.

## 1. Files (CSV or Excel)

Send one file per kind: questions first, then members, then answers. Use the column names below (case, spaces, - and _ do not matter). Dates as YYYY-MM-DD. Several answer values are separated by |.

${cols}

## 2. Live push (for your developers)

POST ${origin}/api/v1/networks/${n.panel}/push with a JSON body of members, questions, answers and deletions (same fields as the columns above).

Headers:
- x-madp-batch: a unique id per send (8-64 letters, digits, - _ .). Sending the same batch twice is safe: it is stored once.
- x-madp-timestamp: Unix seconds. Must be within 5 minutes of now.
- x-madp-signature: v1=<hex HMAC-SHA256 of "timestamp.batch.body" with your push key>

We give you the push key through a safe channel, never by e-mail. Keep it secret.

Questions? Reply to the person who sent you this guide.
`;
  download(`madp-partner-guide-${n.panel}.md`, text, 'text/markdown');
}
