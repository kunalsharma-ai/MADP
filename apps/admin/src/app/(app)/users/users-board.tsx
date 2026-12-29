'use client';

import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import {
  Ban,
  ChevronDown,
  Crown,
  KeyRound,
  MailPlus,
  MoreHorizontal,
  Pencil,
  RotateCcw,
  Search,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { toast } from 'sonner';
import { SECTIONS, type SectionAccess } from '@madp/contracts';
import {
  deleteUserAction,
  resendInviteAction,
  resetUserPasswordAction,
  updateUserAction,
} from '@/app/users-actions';
import { BrandLogo } from '@/components/brand-logo';
import { usePanels } from '@/components/panels-context';
import { SmallModal } from '@/components/small-modal';
import { Badge, Card, btn, fmtDate, input, pill } from '@/components/ui';
import { cn } from '@/lib/cn';
import { UserForm } from './user-form';
import type { Can, RoleRow, UserRow } from './types';

const STATUS = {
  active: { label: 'Active', tone: 'teal' },
  invited: { label: 'Invited', tone: 'warn' },
  suspended: { label: 'Suspended', tone: 'danger' },
} as const;
type Ask = { kind: 'suspend' | 'restore' | 'delete' | 'reset'; user: UserRow };
type Invited = { name: string; email: string; sent: boolean; problem: string | null };

export function UsersBoard({ users, roles, can, meId }: { users: UserRow[]; roles: RoleRow[]; can: Can; meId: string }) {
  const panels = usePanels();
  const [find, setFind] = useState('');
  const [role, setRole] = useState('');
  const [panel, setPanel] = useState('');
  const [status, setStatus] = useState<'' | UserRow['status']>('');
  const [form, setForm] = useState<{ user: UserRow | null } | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [invited, setInvited] = useState<Invited | null>(null);
  const roleName = (k: string) => roles.find((r) => r.key === k)?.name ?? k;

  const shown = useMemo(() => {
    const q = find.trim().toLowerCase();
    return users.filter(
      (u) =>
        (!q || `${u.displayName} ${u.email}`.toLowerCase().includes(q)) &&
        (!role || u.grants.some((g) => g.role === role)) &&
        (!panel || u.brands.includes(panel)) &&
        (!status || u.status === status),
    );
  }, [users, find, role, panel, status]);

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <label className="relative min-w-56 flex-1 sm:max-w-xs">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fg-3" aria-hidden />
          <input
            type="search"
            className={cn(input, 'pl-9')}
            placeholder="Name or e-mail"
            aria-label="Find a user by name or e-mail"
            value={find}
            onChange={(e) => setFind(e.target.value)}
          />
        </label>
        <select className={cn(input, 'w-auto')} aria-label="Role" value={role} onChange={(e) => setRole(e.target.value)}>
          <option value="">Every role</option>
          {roles
            .filter((r) => r.holders)
            .map((r) => (
              <option key={r.key} value={r.key}>
                {r.name}
              </option>
            ))}
        </select>
        <select
          className={cn(input, 'w-auto')}
          aria-label="Panel"
          value={panel}
          onChange={(e) => setPanel(e.target.value)}
        >
          <option value="">Every panel</option>
          {panels.map((p) => (
            <option key={p.code} value={p.code}>
              {p.shortName}
            </option>
          ))}
        </select>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Status">
          {(['', 'active', 'invited', 'suspended'] as const).map((s) => (
            <button key={s} type="button" className={pill(status === s)} aria-pressed={status === s} onClick={() => setStatus(s)}>
              {s ? STATUS[s].label : 'All'} {s ? users.filter((u) => u.status === s).length : users.length}
            </button>
          ))}
        </div>
        {can.create ? (
          <button type="button" className={cn(btn.primary, 'ml-auto')} onClick={() => setForm({ user: null })}>
            <UserPlus className="size-4" aria-hidden /> Add user
          </button>
        ) : null}
      </div>

      <ul className="grid gap-3">
        {shown.map((u) => (
          <li key={u.id}>
            <UserCard
              user={u}
              me={u.id === meId}
              can={can}
              roleName={roleName}
              onEdit={() => setForm({ user: u })}
              onAsk={(kind) => setAsk({ kind, user: u })}
              onInvited={setInvited}
            />
          </li>
        ))}
      </ul>
      {shown.length ? null : (
        <Card>
          <p className="px-5 py-10 text-center text-sm text-fg-2">No user matches these filters.</p>
        </Card>
      )}

      {form ? (
        <UserForm
          user={form.user}
          roles={roles}
          can={can}
          onClose={() => setForm(null)}
          onInvited={setInvited}
        />
      ) : null}
      {ask ? <Confirm ask={ask} onClose={() => setAsk(null)} /> : null}
      {invited ? <InvitedNote r={invited} onClose={() => setInvited(null)} /> : null}
    </>
  );
}

function UserCard({
  user: u,
  me,
  can,
  roleName,
  onEdit,
  onAsk,
  onInvited,
}: {
  user: UserRow;
  me: boolean;
  can: Can;
  roleName: (k: string) => string;
  onEdit: () => void;
  onAsk: (k: Ask['kind']) => void;
  onInvited: (r: Invited) => void;
}) {
  const [more, setMore] = useState(false);
  const [pending, start] = useTransition();
  const st = STATUS[u.status];
  const signInLocked = u.lockedUntil && new Date(u.lockedUntil).getTime() > Date.now();
  const actions = u.canChange && (can.edit || can.manage || can.delete);
  return (
    <Card className={cn('overflow-visible', more && 'relative z-30', u.isPrimary && 'ring-2 ring-[var(--accent)]/40')}>
      <div className="grid items-center gap-x-5 gap-y-3 p-4 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1.1fr)_auto]">
        <div className="flex min-w-0 items-center gap-3">
          <span
            className={cn(
              'grid size-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-[var(--v1)] to-[var(--v3)] text-[15px] font-bold text-white',
              u.status !== 'active' && 'opacity-50 grayscale',
            )}
            aria-hidden
          >
            {u.isPrimary ? <Crown className="size-5" /> : u.displayName.slice(0, 1).toUpperCase()}
          </span>
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 font-semibold text-fg">
              <span className="break-words">{u.displayName}</span>
              {me ? <span className="text-[12px] font-normal text-fg-3">you</span> : null}
              {u.isPrimary ? <Badge tone="accent">Primary Super Admin</Badge> : null}
            </p>
            <p className="break-all text-[12.5px] text-fg-3">{u.email}</p>
          </div>
        </div>
        <div className="min-w-0 text-[13px]">
          {u.isPrimary
            ? null
            : u.grants.map((g) => (
                <p key={g.role} className="font-medium text-fg">
                  {roleName(g.role)}
                </p>
              ))}
          <ul className="mt-1.5 flex flex-wrap items-center gap-1.5">
            {u.brands.map((b) => (
              <li key={b} className="rounded-lg bg-white p-0.5 ring-1 ring-border">
                {b === 't2o' || b === 'mfr' || b === 'mho' ? (
                  <BrandLogo panel={b} size={24} />
                ) : (
                  <span className="px-1 text-[11px] font-bold text-[#14163a]">{b.toUpperCase()}</span>
                )}
              </li>
            ))}
          </ul>
        </div>
        <AccessMeter user={u} />
        <div className="flex items-center gap-2 md:justify-end">
          <div className="mr-auto md:mr-0 md:text-right">
            <Badge tone={signInLocked ? 'warn' : st.tone}>{signInLocked ? 'Sign-in locked' : st.label}</Badge>
            <p className="mt-1 whitespace-nowrap text-[11.5px] text-fg-3">
              {u.status === 'invited'
                ? !u.invite
                  ? 'No link sent'
                  : u.invite.expired
                    ? 'Link expired'
                    : u.invite.sentAt
                      ? `Sent ${fmtDate(u.invite.sentAt)}`
                      : 'E-mail not sent'
                : u.lastLoginAt
                  ? `Seen ${fmtDate(u.lastLoginAt)}`
                  : 'Never signed in'}
            </p>
          </div>
          {actions ? (
            <>
              {can.edit || can.manage ? (
                <button type="button" className={btn.secondary} onClick={onEdit} aria-label={`Edit ${u.displayName}`}>
                  <Pencil className="size-4" aria-hidden /> Edit
                </button>
              ) : null}
              <div className="relative">
                <button
                  type="button"
                  className={cn(btn.secondary, 'px-2')}
                  aria-label={`More for ${u.displayName}`}
                  aria-expanded={more}
                  onClick={() => setMore((m) => !m)}
                >
                  <MoreHorizontal className="size-5" aria-hidden />
                </button>
                {more ? (
                  <MoreMenu onClose={() => setMore(false)}>
                    {u.status === 'invited' && (can.create || can.manage) ? (
                      <MenuButton
                        icon={MailPlus}
                        disabled={pending}
                        onClick={() =>
                          start(async () => {
                            const r = await resendInviteAction(u.id);
                            if (r.ok)
                              onInvited({
                                name: u.displayName,
                                email: u.email,
                                sent: r.data.sent,
                                problem: r.data.problem,
                              });
                            else toast.error(r.error);
                          })
                        }
                      >
                        Send the invitation again
                      </MenuButton>
                    ) : null}
                    {can.manage && u.status === 'active' ? (
                      <MenuButton icon={KeyRound} onClick={() => onAsk('reset')}>
                        Reset password
                      </MenuButton>
                    ) : null}
                    {can.manage ? (
                      u.status === 'suspended' ? (
                        <MenuButton icon={RotateCcw} onClick={() => onAsk('restore')}>
                          Restore
                        </MenuButton>
                      ) : (
                        <MenuButton icon={Ban} onClick={() => onAsk('suspend')}>
                          Suspend
                        </MenuButton>
                      )
                    ) : null}
                    {can.delete ? (
                      <MenuButton icon={Trash2} danger onClick={() => onAsk('delete')}>
                        Delete
                      </MenuButton>
                    ) : null}
                  </MoreMenu>
                ) : null}
              </div>
            </>
          ) : null}
        </div>
      </div>
    </Card>
  );
}

/** A small menu that closes on Escape, a pick or a click elsewhere. */
function MoreMenu({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const away = (e: MouseEvent) => !box.current?.parentElement?.contains(e.target as Node) && onClose();
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', key);
    };
  }, [onClose]);
  return (
    <div
      ref={box}
      onClick={onClose}
      className="pop-in absolute right-0 top-full z-20 mt-1.5 w-60 rounded-2xl border border-border bg-surface p-1.5 shadow-2xl"
    >
      {children}
    </div>
  );
}
function MenuButton({
  icon: Icon,
  danger,
  children,
  ...rest
}: {
  icon: typeof Ban;
  danger?: boolean;
  children: React.ReactNode;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      {...rest}
      className={cn(
        'flex min-h-10 w-full items-center gap-2.5 rounded-xl px-3 text-left text-[13.5px] font-medium hover:bg-surface-2',
        danger ? 'text-danger' : 'text-fg',
      )}
    >
      <Icon className="size-4 shrink-0" aria-hidden /> {children}
    </button>
  );
}

/** How much of MADP the user opens, group by group when unfolded. */
function AccessMeter({ user: u }: { user: UserRow }) {
  const [open, setOpen] = useState(false);
  const { held, locked } = useMemo(() => {
    const list = Object.values(u.sections).filter((s): s is SectionAccess => !!s);
    const on = new Set<string>();
    const lock = new Set<string>();
    for (const s of SECTIONS) {
      const need = s.scope === 'all' ? list.length > 0 && list.every((x) => !!x.sections[s.key]) : list.some((x) => x.sections[s.key]);
      if (need) on.add(s.key);
      else if (list.some((x) => x.locked.includes(s.key))) lock.add(s.key);
    }
    return { held: on, locked: lock };
  }, [u.sections]);
  const all = Object.values(u.sections).some((s) => s?.full);
  if (all)
    return (
      <p className="text-[13px] text-fg-2">
        {u.isSuperAdmin ? 'Opens every section, with every right' : 'Rights from the role'}
      </p>
    );
  const groups = [...new Set(SECTIONS.map((s) => s.group))].map((g) => {
    const list = SECTIONS.filter((s) => s.group === g);
    return { g, list, on: list.filter((s) => held.has(s.key)).length };
  });
  return (
    <div className="min-w-0">
      <button
        type="button"
        className="group w-full text-left"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="flex items-center gap-1 text-[13px] text-fg-2">
          Opens {held.size} of {SECTIONS.length} sections{locked.size ? `, ${locked.size} locked` : ''}
          <ChevronDown className={cn('size-3.5 text-fg-3 transition', open && 'rotate-180')} aria-hidden />
        </span>
        <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-surface-2" aria-hidden>
          <span
            className="block h-full rounded-full bg-[linear-gradient(90deg,var(--v1),var(--v3))]"
            style={{ width: `${(held.size / SECTIONS.length) * 100}%` }}
          />
        </span>
      </button>
      {open ? (
        <ul className="mt-2 space-y-1 text-[12px]">
          {groups
            .filter((x) => x.on || x.list.some((s) => locked.has(s.key)))
            .map((x) => (
              <li key={x.g}>
                <span className="font-semibold text-fg">{x.g}</span>{' '}
                <span className="text-fg-3">
                  {x.list
                    .filter((s) => held.has(s.key) || locked.has(s.key))
                    .map((s) => (locked.has(s.key) ? `${s.label} (locked)` : s.label))
                    .join(', ')}
                </span>
              </li>
            ))}
        </ul>
      ) : null}
    </div>
  );
}

const WORDS = {
  suspend: {
    title: (n: string) => `Suspend ${n}?`,
    text: 'They are signed out now and cannot sign in until you restore them. Their rights are kept.',
    button: 'Suspend',
  },
  restore: {
    title: (n: string) => `Restore ${n}?`,
    text: 'They can sign in again with the same rights as before.',
    button: 'Restore',
  },
  delete: {
    title: (n: string) => `Delete ${n}?`,
    text: 'The account and all its rights are removed for good. The audit log keeps what they did. To let them back in, add them again.',
    button: 'Delete user',
  },
  reset: {
    title: (n: string) => `Reset the password of ${n}?`,
    text: 'They get a new one-time password, shown to you once. The account is unlocked and signed out everywhere.',
    button: 'Reset password',
  },
};

function Confirm({ ask, onClose }: { ask: Ask; onClose: () => void }) {
  const [pending, start] = useTransition();
  const [reason, setReason] = useState('');
  const [mfa, setMfa] = useState(false);
  const [error, setError] = useState('');
  const [password, setPassword] = useState('');
  const w = WORDS[ask.kind];
  const u = ask.user;
  if (password)
    return (
      <SmallModal key="new" title="New one-time password" onClose={onClose}>
        <p className="text-sm text-fg-2">
          Give this to {u.email} in person or by phone. It is not shown again. Ask them to change it under My account.
        </p>
        <code className="mt-3 block break-all rounded-xl bg-surface-2 px-3 py-2 font-mono text-sm text-fg">{password}</code>
      </SmallModal>
    );
  return (
    <SmallModal title={w.title(u.displayName)} onClose={onClose}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            setError('');
            if (reason.trim().length < 5) return setError('Write a short reason. It is kept in the audit log.');
            const why = reason.trim();
            if (ask.kind === 'reset') {
              const r = await resetUserPasswordAction(u.id, { resetMfa: mfa, reason: why });
              return r.ok ? setPassword(r.data) : setError(r.error);
            }
            const r =
              ask.kind === 'delete'
                ? await deleteUserAction(u.id, why)
                : await updateUserAction(u.id, { isActive: ask.kind === 'restore', reason: why });
            if (!r.ok) return setError(r.error);
            toast.success(
              `${u.displayName} is ${ask.kind === 'delete' ? 'deleted' : ask.kind === 'restore' ? 'restored' : 'suspended'}.`,
            );
            onClose();
          });
        }}
      >
        <p className="text-sm text-fg-2">{w.text}</p>
        {ask.kind === 'reset' ? (
          <label className="flex items-start gap-2 text-[13.5px] text-fg">
            <input type="checkbox" className="mt-1" checked={mfa} onChange={(e) => setMfa(e.target.checked)} />
            Also reset two-factor, for a lost or new phone
          </label>
        ) : null}
        <label className="block space-y-1.5 text-[13px] font-medium text-fg">
          Reason
          <input className={input} value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
        </label>
        {error ? (
          <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-[13px] text-danger">
            {error}
          </p>
        ) : null}
        <div className="flex justify-end gap-2">
          <button type="button" className={btn.secondary} onClick={onClose}>
            Cancel
          </button>
          <button
            className={
              ask.kind === 'delete'
                ? 'inline-flex items-center rounded-xl bg-[#b42318] px-3.5 py-2 text-sm font-semibold text-white disabled:opacity-50'
                : btn.primary
            }
            disabled={pending}
          >
            {pending ? 'Working…' : w.button}
          </button>
        </div>
      </form>
    </SmallModal>
  );
}

function InvitedNote({ r, onClose }: { r: Invited; onClose: () => void }) {
  return (
    <SmallModal title={r.sent ? 'Invitation sent' : 'The user is added, but the e-mail did not go'} onClose={onClose}>
      <p className="text-sm text-fg-2">
        {r.sent ? (
          <>
            {r.name} gets a link at <b className="text-fg">{r.email}</b> to set their own password. It works once, for 48
            hours. You can send a new one any time from this list.
          </>
        ) : r.problem === 'no_mail_server' ? (
          <>
            MADP has no mail server switched on yet. Save one in{' '}
            <Link className="font-semibold text-accent underline" href="/auto-support/settings">
              Support settings
            </Link>
            , then use “Send the invitation again” on {r.name}.
          </>
        ) : (
          <>
            The mail server refused it. Check the address and the server in{' '}
            <Link className="font-semibold text-accent underline" href="/auto-support/settings">
              Support settings
            </Link>
            , then use “Send the invitation again” on {r.name}.
          </>
        )}
      </p>
      <div className="mt-4 flex justify-end">
        <button type="button" className={btn.primary} onClick={onClose}>
          Done
        </button>
      </div>
    </SmallModal>
  );
}
