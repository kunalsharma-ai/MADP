'use client';

import { useState, useTransition } from 'react';
import { Copy, Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { SECTIONS, type AccessMatrix } from '@madp/contracts';
import { deleteRoleAction, saveRoleAction } from '@/app/users-actions';
import { usePanels } from '@/components/panels-context';
import { SmallModal } from '@/components/small-modal';
import { Badge, Card, btn, input, pill } from '@/components/ui';
import { matrixFrom } from '@/lib/access';
import { AccessEditor } from './access-editor';
import { Drawer } from './drawer';
import type { Can, RoleRow } from './types';

export function RolesBoard({ roles, permissions, can }: { roles: RoleRow[]; permissions: readonly string[]; can: Can }) {
  const [form, setForm] = useState<{ role: RoleRow | null; from?: RoleRow } | null>(null);
  const [gone, setGone] = useState<RoleRow | null>(null);
  const panels = usePanels();
  // The roles made section by section first; the older ones, made from a list of permissions, after them.
  const list = [...roles].sort(
    (a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name),
  );
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <p className="max-w-2xl flex-1 text-sm text-fg-2">
          A role is a ready set of rights. Change a role and everyone who has it changes with it, except users whose
          rights you chose one by one.
        </p>
        {can.manage ? (
          <button type="button" className={`${btn.primary} ml-auto`} onClick={() => setForm({ role: null })}>
            <Plus className="size-4" aria-hidden /> New role
          </button>
        ) : null}
      </div>
      <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {list.map((r) => {
          const open = Object.keys(r.access?.sections ?? {}).filter((k) => !(r.access!.locked as string[]).includes(k));
          return (
            <li key={r.key}>
              <Card className="flex h-full flex-col">
                <div className="flex flex-1 flex-col gap-2 p-4">
                  <p className="flex flex-wrap items-center gap-1.5 font-semibold text-fg">
                    {r.name} {r.system ? null : <Badge tone="accent">Custom</Badge>}
                  </p>
                  <p className="flex-1 text-[13px] text-fg-2">{r.description}</p>
                  <p className="text-[12.5px] text-fg-3">
                    {r.holders === 1 ? '1 user' : `${r.holders} users`} ·{' '}
                    {r.key === 'super_admin'
                      ? 'everything'
                      : r.access
                        ? `${open.length} of ${SECTIONS.length} sections`
                        : `${r.permissions.length} permissions`}
                    {r.defaultBrands
                      ? ` · ${r.defaultBrands.map((b) => panels.find((p) => p.code === b)?.shortName ?? b).join(', ')}`
                      : ''}
                  </p>
                  {can.manage && r.key !== 'super_admin' ? (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      <button type="button" className={btn.secondary} onClick={() => setForm({ role: r })}>
                        <Pencil className="size-3.5" aria-hidden /> Edit
                      </button>
                      <button type="button" className={btn.ghost} onClick={() => setForm({ role: null, from: r })}>
                        <Copy className="size-3.5" aria-hidden /> Copy
                      </button>
                      {r.system ? null : (
                        <button type="button" className={btn.ghost} onClick={() => setGone(r)}>
                          <Trash2 className="size-3.5" aria-hidden /> Delete
                        </button>
                      )}
                    </div>
                  ) : null}
                </div>
              </Card>
            </li>
          );
        })}
      </ul>
      {form ? (
        <RoleForm {...form} taken={roles.map((r) => r.key)} permissions={permissions} onClose={() => setForm(null)} />
      ) : null}
      {gone ? <DeleteRole role={gone} onClose={() => setGone(null)} /> : null}
    </>
  );
}
const rank = (r: RoleRow) => (r.key === 'super_admin' ? 0 : r.access ? (r.system ? 1 : 2) : 3);

const keyFor = (name: string, taken: string[]) => {
  const base =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^[^a-z]+|_+$/g, '')
      .slice(0, 40) || 'role';
  let key = base.length < 2 ? `${base}_role` : base;
  for (let n = 2; taken.includes(key); n++) key = `${base}_${n}`;
  return key;
};

function RoleForm({
  role,
  from,
  taken,
  permissions,
  onClose,
}: {
  role: RoleRow | null;
  from?: RoleRow;
  taken: string[];
  permissions: readonly string[];
  onClose: () => void;
}) {
  const panels = usePanels();
  const [pending, start] = useTransition();
  const [name, setName] = useState(role?.name ?? (from ? `${from.name} copy` : ''));
  const [description, setDescription] = useState(role?.description ?? from?.description ?? '');
  const [brands, setBrands] = useState<string[]>(
    role?.defaultBrands ?? from?.defaultBrands ?? panels.map((p) => p.code),
  );
  // An older role keeps its list of permissions; a new one is always made section by section.
  const older = !!role && !role.access;
  const [access, setAccess] = useState<AccessMatrix>(() => matrixFrom(role ?? from));
  const [list, setList] = useState<string[]>(role?.permissions ?? []);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const every = brands.length === panels.length;

  const save = () =>
    start(async () => {
      setError('');
      if (name.trim().length < 2) return setError('Give the role a name.');
      if (!brands.length) return setError('Pick at least one panel.');
      if (!older && !Object.keys(access.sections).length) return setError('Open at least one section.');
      if (role && reason.trim().length < 5)
        return setError('Write a short reason. It is kept in the audit log.');
      const r = await saveRoleAction(
        role?.key ?? keyFor(name, taken),
        {
          name: name.trim(),
          description: description.trim(),
          ...(older ? { permissions: list, access: null } : { access }),
          defaultBrands: every ? null : brands,
          ...(role ? { reason: reason.trim() } : {}),
        } as Parameters<typeof saveRoleAction>[1],
        !role,
      );
      if (!r.ok) return setError(r.error);
      toast.success(`${name.trim()} is saved.`);
      onClose();
    });

  return (
    <Drawer
      title={role ? role.name : 'New role'}
      hint={role?.holders ? `${role.holders === 1 ? '1 user has' : `${role.holders} users have`} this role.` : undefined}
      onClose={onClose}
      footer={
        <div className="space-y-2">
          {role ? (
            <input
              className={input}
              value={reason}
              maxLength={500}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Reason for this change (kept in the audit log)"
              aria-label="Reason for this change"
            />
          ) : null}
          {error ? (
            <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-[13px] text-danger">
              {error}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <button type="button" className={btn.secondary} onClick={onClose}>
              Cancel
            </button>
            <button type="button" className={btn.primary} disabled={pending} onClick={save}>
              {pending ? 'Saving…' : 'Save role'}
            </button>
          </div>
        </div>
      }
    >
      <div className="grid gap-4">
        <label className="space-y-1.5 text-[13px] font-medium text-fg">
          Name
          <input className={input} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="space-y-1.5 text-[13px] font-medium text-fg">
          Description
          <input
            className={input}
            value={description}
            maxLength={500}
            onChange={(e) => setDescription(e.target.value)}
          />
        </label>
        <fieldset>
          <legend className="mb-2 text-sm font-bold text-fg">Panels ticked for a new user</legend>
          <div className="flex flex-wrap gap-2">
            {panels.map((p) => {
              const on = brands.includes(p.code);
              return (
                <button
                  key={p.code}
                  type="button"
                  aria-pressed={on}
                  className={`${pill(on)} min-h-9`}
                  onClick={() => setBrands(on ? brands.filter((b) => b !== p.code) : [...brands, p.code])}
                >
                  {p.name}
                </button>
              );
            })}
          </div>
        </fieldset>
        <fieldset>
          <legend className="mb-2 text-sm font-bold text-fg">What they can open and do</legend>
          {older ? (
            <>
              <p className="mb-2 text-[13px] text-fg-3">
                This is one of the first roles, made from a list of permissions. Copy it to choose section by section.
              </p>
              <div className="grid gap-1.5 text-[12.5px] sm:grid-cols-2">
                {permissions.map((p) => (
                  <label key={p} className="flex items-center gap-2 font-mono">
                    <input
                      type="checkbox"
                      checked={list.includes(p)}
                      onChange={() => setList(list.includes(p) ? list.filter((x) => x !== p) : [...list, p])}
                    />
                    {p}
                  </label>
                ))}
              </div>
            </>
          ) : (
            <AccessEditor value={access} onChange={setAccess} everyPanel={every} superAdmin={false} />
          )}
        </fieldset>
      </div>
    </Drawer>
  );
}

function DeleteRole({ role, onClose }: { role: RoleRow; onClose: () => void }) {
  const [pending, start] = useTransition();
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  return (
    <SmallModal title={`Delete the role ${role.name}?`} onClose={onClose}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            if (reason.trim().length < 5) return setError('Write a short reason. It is kept in the audit log.');
            const r = await deleteRoleAction(role.key, reason.trim());
            if (!r.ok) return setError(r.error);
            toast.success(`${role.name} is deleted.`);
            onClose();
          });
        }}
      >
        <p className="text-sm text-fg-2">A role can be deleted once no user has it.</p>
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
          <button className={btn.primary} disabled={pending}>
            Delete role
          </button>
        </div>
      </form>
    </SmallModal>
  );
}
