'use client';

import { useState, useTransition } from 'react';
import { PencilLine } from 'lucide-react';
import { toast } from 'sonner';
import { memberContactAction, memberEditAction } from '@/app/panel-actions';
import { Card, CardHeader, btn, input } from '@/components/ui';

const ADDRESS = [
  ['house', 'House / flat'],
  ['street', 'Street'],
  ['city', 'City'],
  ['state', 'State'],
  ['country', 'Country'],
  ['zipcode', 'PIN / ZIP'],
] as const;

/**
 * Edit a member's details when they ask (for example in a support ticket): name, gender and timezone, and with the PII
 * permission e-mail, phone, date of birth and address (contract 1.9.0). Only the boxes the admin fills are sent. Each
 * save needs a reason and goes into the audit log with masked old and new values and the ticket number.
 */
export function EditDetails({
  member,
  fullName,
  gender,
  timezone,
  canEditContact,
  contactOffered,
  open: startOpen,
  ticketNo: startTicket,
}: {
  member: string;
  fullName: string;
  gender: string | null;
  timezone: string | null;
  canEditContact: boolean;
  contactOffered: boolean;
  open: boolean;
  ticketNo: string;
}) {
  const [open, setOpen] = useState(startOpen);
  const [pending, start] = useTransition();
  const [reason, setReason] = useState(startTicket ? `Member asked in ticket ${startTicket}` : '');
  const [ticketNo, setTicketNo] = useState(startTicket);
  const [name, setName] = useState({ first: '', middle: '', last: '' });
  const [g, setG] = useState('');
  const [tz, setTz] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [dob, setDob] = useState('');
  const [addr, setAddr] = useState<Record<string, string>>({});
  const ok = reason.trim().length >= 5;

  const basic: Record<string, string> = {};
  if (name.first.trim()) basic['name.first'] = name.first.trim();
  if (name.middle.trim()) basic['name.middle'] = name.middle.trim();
  if (name.last.trim()) basic['name.last'] = name.last.trim();
  if (g && g !== gender) basic.gender = g;
  if (tz.trim() && tz.trim() !== timezone) basic.timezone = tz.trim();
  const address = Object.fromEntries(Object.entries(addr).filter(([, v]) => v.trim()));
  const contact = {
    ...(email.trim() ? { email: email.trim() } : {}),
    ...(phone.trim() ? { phone: phone.trim() } : {}),
    ...(dob ? { dob } : {}),
    ...(Object.keys(address).length ? { address } : {}),
  };
  const anything = Object.keys(basic).length > 0 || Object.keys(contact).length > 0;

  const save = () =>
    start(async () => {
      const done: string[] = [];
      if (Object.keys(basic).length) {
        const why = ticketNo.trim() ? `${reason.trim()} (ticket ${ticketNo.trim()})` : reason.trim();
        const r = await memberEditAction(member, basic, why);
        if (!r.ok) return void toast.error(r.error);
        done.push('name and profile');
      }
      if (Object.keys(contact).length) {
        const r = await memberContactAction(
          member,
          { ...contact, ...(ticketNo.trim() ? { ticketNo: ticketNo.trim() } : {}) },
          reason.trim(),
        );
        if (!r.ok) return void toast.error(r.error);
        done.push('contact details');
      }
      toast.success(
        `Saved ${done.join(' and ')}.${contact.email || contact.phone ? ' The member will verify the new e-mail or phone again.' : ''}`,
      );
      setName({ first: '', middle: '', last: '' });
      setG('');
      setTz('');
      setEmail('');
      setPhone('');
      setDob('');
      setAddr({});
    });

  return (
    <Card>
      <CardHeader
        title="Edit details"
        hint="When a member asks to change their name, phone, e-mail or other details. Fill only what changes."
        action={
          <button className={btn.ghost} onClick={() => setOpen((o) => !o)} aria-expanded={open}>
            <PencilLine className="size-3.5" aria-hidden /> {open ? 'Close' : 'Edit'}
          </button>
        }
      />
      {open ? (
        <div className="grid gap-4 px-5 py-4 text-[13px]">
          <div>
            <p className="mb-1.5 text-fg-3">Name (now: {fullName || '—'})</p>
            <div className="grid gap-2 sm:grid-cols-3">
              {(['first', 'middle', 'last'] as const).map((k) => (
                <input
                  key={k}
                  className={input}
                  aria-label={`${k} name`}
                  placeholder={`${k[0]!.toUpperCase()}${k.slice(1)} name`}
                  value={name[k]}
                  onChange={(e) => setName((n) => ({ ...n, [k]: e.target.value }))}
                />
              ))}
            </div>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <label>
              Gender
              <select className={input} value={g} onChange={(e) => setG(e.target.value)}>
                <option value="">Keep ({gender ?? '—'})</option>
                {['Male', 'Female', 'Other'].map((x) => (
                  <option key={x} value={x}>
                    {x}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Timezone
              <input
                className={input}
                placeholder={timezone ?? 'Asia/Kolkata'}
                value={tz}
                onChange={(e) => setTz(e.target.value)}
              />
            </label>
          </div>
          {!canEditContact ? (
            <p className="text-fg-3">
              Changing e-mail, phone, date of birth or address needs the member edit and personal data
              permissions.
            </p>
          ) : !contactOffered ? (
            <p className="rounded-lg bg-surface-2 px-3 py-2 text-fg-2">
              This panel&apos;s running build doesn&apos;t take e-mail, phone, date of birth or address
              changes yet (Panel API Contract 1.9.0). It works once the panel runs the new image and Check
              contract passes on Panel connections.
            </p>
          ) : (
            <>
              <div className="grid gap-2 sm:grid-cols-3">
                <label>
                  New e-mail
                  <input
                    className={input}
                    type="email"
                    autoComplete="off"
                    placeholder="name@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </label>
                <label>
                  New phone
                  <input
                    className={input}
                    autoComplete="off"
                    placeholder="+91 98765 43210"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </label>
                <label>
                  Date of birth
                  <input className={input} type="date" value={dob} onChange={(e) => setDob(e.target.value)} />
                </label>
              </div>
              <div>
                <p className="mb-1.5 text-fg-3">Address (only the parts that change)</p>
                <div className="grid gap-2 sm:grid-cols-3">
                  {ADDRESS.map(([k, label]) => (
                    <input
                      key={k}
                      className={input}
                      aria-label={label}
                      placeholder={label}
                      value={addr[k] ?? ''}
                      onChange={(e) => setAddr((a) => ({ ...a, [k]: e.target.value }))}
                    />
                  ))}
                </div>
              </div>
              <p className="text-[12px] text-fg-3">
                A new e-mail or phone is checked against the other members of this panel, and the member
                verifies it again. A date of birth that moves the member across 18 is refused: use the teen
                path for that.
              </p>
            </>
          )}
          <div className="grid gap-2 sm:grid-cols-3">
            <label className="sm:col-span-2">
              Reason
              <input
                className={input}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Why, in a sentence"
              />
            </label>
            <label>
              Ticket no. (optional)
              <input
                className={input}
                value={ticketNo}
                onChange={(e) => setTicketNo(e.target.value)}
                placeholder="TKT-…"
              />
            </label>
          </div>
          <div>
            <button className={btn.primary} disabled={pending || !ok || !anything} onClick={save}>
              {pending ? 'Saving…' : 'Save changes'}
            </button>
          </div>
        </div>
      ) : null}
    </Card>
  );
}
