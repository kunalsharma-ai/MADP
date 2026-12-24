'use client';

import { useEffect, useState, useTransition } from 'react';
import { toast } from 'sonner';
import { ServiceScope } from '@madp/contracts';
import { createServiceClientAction, revokeServiceClientAction, setServiceClientDeliveryAction } from '../../actions';
import { unwrap } from '@/lib/result';
import { Badge, Card, CardHeader, btn, input } from '@/components/ui';

const SCOPES = ServiceScope.options;

export interface Supply360Setup {
  newClientDataMode: 'demo' | 'live';
  panels: { panel: string; dataMode: 'demo' | 'live'; reason: string }[];
  apiPath: string;
}

const copy = (t: string, what: string) =>
  navigator.clipboard.writeText(t).then(
    () => toast.success(`${what} copied`),
    () => toast.error('Could not copy; select it by hand'),
  );

/** MADP's own address as the browser sees it: Supply360 calls this address (the gateway sends /api/ to the API). */
function useOrigin() {
  const [origin, setOrigin] = useState('');
  useEffect(() => setOrigin(window.location.origin), []);
  return origin;
}

function CopyRow({ label, value, secret }: { label: string; value: string; secret?: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-2 py-1">
      <span className="w-40 shrink-0 text-fg-3">{label}</span>
      <code className="min-w-0 flex-1 break-all font-mono text-[12px]">{secret ? '•'.repeat(24) : value}</code>
      <button type="button" className={btn.ghost} onClick={() => copy(value, label)}>
        Copy
      </button>
    </div>
  );
}

/**
 * The hand-over in plain steps: which address, client id and secret go where in Supply360, and which data the
 * client will read. A client's data mode is fixed when it is created, so a DEMO client must be replaced once live
 * sync is on.
 */
export function ConnectGuide({ setup }: { setup: Supply360Setup }) {
  const origin = useOrigin();
  const demoPanels = setup.panels.filter((p) => p.dataMode !== 'live');
  return (
    <Card className="mb-4">
      <CardHeader
        title="Connect Supply360 in 4 steps"
        hint="Supply360 talks only to MADP. MADP already reads T2O, MFR and MHO through Panel connections, so ticking a panel on the client is all a panel needs."
      />
      <div className="grid gap-3 px-5 py-4 text-[13px]">
        <ol className="list-decimal space-y-1 pl-5">
          <li>
            Check <b>Panel connections</b>: each panel you want in Supply360 should have live sync switched on. Panels still on DEMO give
            Supply360 DEMO people only.
          </li>
          <li>Below, create a client. Keep T2O, MFR and MHO ticked and leave health.aggregate off unless you need health feasibility counts.</li>
          <li>Copy the MADP address, the client id and the secret (the secret is shown once).</li>
          <li>
            In Supply360 open <b>Integrations → MADP</b>, add a connection in <b>LIVE</b> mode, paste the three values and press <b>Check</b>.
          </li>
        </ol>
        <div className="rounded-xl border border-border bg-surface-2 px-3 py-2">
          <CopyRow label="MADP address" value={origin || '…'} />
          <p className="text-[12px] text-fg-3">
            Supply360 adds <code className="font-mono">{setup.apiPath}</code> itself. Use the address people open MADP with, starting with https://.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-fg-3">A client created now reads</span>
          <Badge tone={setup.newClientDataMode === 'live' ? 'teal' : 'warn'}>{setup.newClientDataMode === 'live' ? 'LIVE data' : 'DEMO data'}</Badge>
          {setup.panels.map((p) => (
            <Badge key={p.panel} tone={p.dataMode === 'live' ? 'teal' : 'warn'}>
              {p.panel.toUpperCase()} {p.dataMode}
            </Badge>
          ))}
        </div>
        {setup.newClientDataMode !== 'live' ? (
          <p className="rounded-xl border border-warn/30 bg-warn-soft px-3 py-2" role="alert">
            No panel has live sync on yet, so a new client would only see DEMO people. Switch live sync on in Panel connections first,
            then create the client. A client keeps the data mode it was created with.
          </p>
        ) : demoPanels.length ? (
          <p className="rounded-xl border border-warn/30 bg-warn-soft px-3 py-2" role="status">
            {demoPanels.map((p) => p.panel.toUpperCase()).join(', ')} {demoPanels.length === 1 ? 'is' : 'are'} not live yet, so Supply360
            will find no people there until live sync is on for {demoPanels.length === 1 ? 'it' : 'them'}.
          </p>
        ) : null}
      </div>
    </Card>
  );
}

export function CreateClient({ panels }: { panels: string[] }) {
  const origin = useOrigin();
  const [pending, start] = useTransition();
  const [issued, setIssued] = useState<{ clientId: string; secret: string } | null>(null);
  return (
    <Card>
      <CardHeader title="New service client" hint="Health counts need the health.aggregate scope and are for study feasibility only." />
      <form
        className="grid gap-3 px-5 py-4 md:grid-cols-2"
        action={(f) =>
          start(async () => {
            try {
              const r = await unwrap(createServiceClientAction({
                name: String(f.get('name')),
                scopes: f.getAll('scopes').map(String),
                panels: f.getAll('panels').map(String),
                rateLimitPerMinute: Number(f.get('rate') || 120),
              }));
              setIssued(r);
              toast.success('Client created');
            } catch (e) {
              toast.error((e as Error).message);
            }
          })
        }
      >
        <label className="text-[13px]">
          Name
          <input name="name" required minLength={2} maxLength={120} className={input} placeholder="Supply360 production" />
        </label>
        <label className="text-[13px]">
          Requests a minute
          <input name="rate" type="number" min={1} max={6000} defaultValue={120} className={input} />
        </label>
        <fieldset className="text-[13px]">
          <legend className="mb-1">Panels</legend>
          <div className="flex flex-wrap gap-3">
            {panels.map((p) => (
              <label key={p} className="flex items-center gap-1">
                <input type="checkbox" name="panels" value={p} defaultChecked /> {p.toUpperCase()}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset className="text-[13px]">
          <legend className="mb-1">Scopes</legend>
          <div className="flex flex-wrap gap-3">
            {SCOPES.map((s) => (
              <label key={s} className="flex items-center gap-1 font-mono text-[12px]">
                <input type="checkbox" name="scopes" value={s} defaultChecked={s !== 'health.aggregate'} /> {s}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="md:col-span-2">
          <button className={btn.primary} disabled={pending}>
            Create client
          </button>
        </div>
      </form>
      {issued ? (
        <div className="mx-5 mb-4 rounded-xl border border-border bg-surface-2 px-3 py-2 text-[13px]" role="status">
          <p className="font-medium">Copy these three values into Supply360 now. The secret is not shown again.</p>
          <CopyRow label="MADP address" value={origin} />
          <CopyRow label="Service client id" value={issued.clientId} />
          <CopyRow label="Client secret" value={issued.secret} secret />
          <p className="text-[12px] text-fg-3">
            Supply360 → Integrations → MADP → add connection → LIVE → paste → Check. Never paste the secret into chat or e-mail.
          </p>
          <button className={`${btn.ghost} mt-1`} onClick={() => setIssued(null)}>
            I have stored it
          </button>
        </div>
      ) : null}
    </Card>
  );
}

export function RevokeClient({ id, name }: { id: string; name: string }) {
  const [pending, start] = useTransition();
  const [sure, setSure] = useState(false);
  if (!sure)
    return (
      <button className={btn.ghost} onClick={() => setSure(true)}>
        Revoke
      </button>
    );
  return (
    <span className="flex items-center justify-end gap-1 text-[12px]">
      Revoke {name}?
      <button
        className={btn.secondary}
        disabled={pending}
        onClick={() =>
          start(async () => {
            try {
              toast.success(await unwrap(revokeServiceClientAction(id)));
            } catch (e) {
              toast.error((e as Error).message);
            }
          })
        }
      >
        Yes, revoke
      </button>
      <button className={btn.ghost} onClick={() => setSure(false)}>
        Cancel
      </button>
    </span>
  );
}

/** Whether this client may hand over survey invites, and where MADP sends its delivery reports. */
export function InviteSetup({ id, name, send, callbackUrl }: { id: string; name: string; send: boolean; callbackUrl: string | null }) {
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [on, setOn] = useState(send);
  const [url, setUrl] = useState(callbackUrl ?? '');
  if (!open)
    return (
      <button className={btn.ghost} onClick={() => setOpen(true)}>
        {send ? 'Edit invites' : 'Set up invites'}
      </button>
    );
  return (
    <form
      className="grid w-[30rem] max-w-full gap-2 rounded-xl border border-border bg-surface-2 p-3 text-left text-[13px]"
      action={() =>
        start(async () => {
          try {
            toast.success(await unwrap(setServiceClientDeliveryAction(id, { send: on, callbackUrl: url.trim() || null })));
            setOpen(false);
          } catch (e) {
            toast.error((e as Error).message);
          }
        })
      }
    >
      <label>
        Delivery reports URL
        <input
          className={input}
          type="url"
          value={url}
          required={on}
          maxLength={500}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://…/delivery-events"
          aria-label={`${name}: Delivery reports URL`}
        />
      </label>
      <p className="text-[12px] text-fg-3">Copy it from Supply360 → Integrations → MADP. MADP tells Supply360 there what was sent or bounced.</p>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} /> This client may hand over survey invites
      </label>
      <span className="flex gap-2">
        <button className={btn.primary} disabled={pending}>
          Save
        </button>
        <button type="button" className={btn.ghost} onClick={() => setOpen(false)}>
          Cancel
        </button>
      </span>
    </form>
  );
}
