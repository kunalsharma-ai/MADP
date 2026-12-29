'use client';

import { useMemo, useState, useTransition } from 'react';
import { toast } from 'sonner';
import type { AccessMatrix, PanelInfo } from '@madp/contracts';
import { Send } from 'lucide-react';
import { addUserAction, updateUserAction } from '@/app/users-actions';
import { usePanels } from '@/components/panels-context';
import { btn, input, pill } from '@/components/ui';
import { matrixFrom } from '@/lib/access';
import { AccessEditor } from './access-editor';
import { Drawer } from './drawer';
import type { Can, RoleRow, UserRow } from './types';

/**
 * Every panel ticked is saved as "every panel", panels added later included. The exception: when a sensitive panel
 * added in the console is ticked, they are saved by name, because "every panel" does not open that panel's health data.
 */
export function brandsToSave(picked: string[], panels: PanelInfo[]): string[] | null {
  const named = panels.some((p) => p.sensitive && !p.builtIn && picked.includes(p.code));
  return picked.length === panels.length && !named ? null : picked;
}

/** Adds a user (name, e-mail, role, panels, rights) or changes one. */
export function UserForm({
  user,
  roles,
  can,
  onClose,
  onInvited,
}: {
  user: UserRow | null;
  roles: RoleRow[];
  can: Can;
  onClose: () => void;
  onInvited: (r: { name: string; email: string; sent: boolean; problem: string | null }) => void;
}) {
  const panels = usePanels();
  const [pending, start] = useTransition();
  const [name, setName] = useState(user?.displayName ?? '');
  const [email, setEmail] = useState('');
  const given = user?.grants[0];
  const [roleKey, setRoleKey] = useState(given?.role ?? '');
  const [brands, setBrands] = useState<string[]>(given?.brands ?? panels.map((p) => p.code));
  const [own, setOwn] = useState<AccessMatrix | null>(user?.access ?? null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const role = roles.find((r) => r.key === roleKey);
  const many = (user?.grants.length ?? 0) > 1;
  // Only the Primary makes Super Admins.
  const choices = useMemo(
    () =>
      roles
        .filter((r) => can.primary || r.key !== 'super_admin' || r.key === given?.role)
        .sort((a, b) => Number(!a.access && a.key !== 'super_admin') - Number(!b.access && b.key !== 'super_admin')),
    [roles, can.primary, given?.role],
  );
  const everyPanel = brands.length === panels.length;
  const mayRights = user ? can.manage : can.create;

  const save = () =>
    start(async () => {
      setError('');
      if (name.trim().length < 2) return setError('Write the name first.');
      if (!roleKey) return setError('Pick a role.');
      if (!brands.length) return setError('Pick at least one panel.');
      if (own && !Object.keys(own.sections).length)
        return setError('Open at least one section, or go back to what the role gives.');
      const grants = [{ role: roleKey, brands: brandsToSave(brands, panels) }];
      if (!user) {
        if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError('Write their full e-mail address.');
        const r = await addUserAction({ email: email.trim(), displayName: name.trim(), grants, access: own });
        if (!r.ok) return setError(r.error);
        onInvited({ name: name.trim(), email: email.trim(), sent: r.data.sent, problem: r.data.problem });
        return onClose();
      }
      if (reason.trim().length < 5) return setError('Write a short reason. It is kept in the audit log.');
      const rights =
        JSON.stringify([grants, own]) !== JSON.stringify([user.grants, user.access])
          ? { grants, access: own }
          : {};
      const r = await updateUserAction(user.id, {
        ...(name.trim() !== user.displayName ? { displayName: name.trim() } : {}),
        ...rights,
        reason: reason.trim(),
      });
      if (!r.ok) return setError(r.error);
      toast.success(`${name.trim()} is updated. It works from their next click.`);
      onClose();
    });

  return (
    <Drawer
      title={user ? user.displayName : 'Add a user'}
      hint={user ? user.email : 'They get an e-mail with a link to set their own password.'}
      onClose={onClose}
      footer={
        <div className="space-y-2">
          {user ? (
            <input
              className={input}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Reason for this change (kept in the audit log)"
              aria-label="Reason for this change"
              maxLength={500}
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
              {user ? null : <Send className="size-4" aria-hidden />}
              {user ? (pending ? 'Saving…' : 'Save changes') : pending ? 'Sending…' : 'Send invitation'}
            </button>
          </div>
        </div>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="space-y-1.5 text-[13px] font-medium text-fg">
          Name
          <input
            className={input}
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={120}
            autoComplete="off"
            disabled={!!user && !can.edit}
          />
        </label>
        {user ? null : (
          <label className="space-y-1.5 text-[13px] font-medium text-fg">
            E-mail
            <input
              type="email"
              className={input}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="off"
              inputMode="email"
            />
          </label>
        )}
      </div>

      {mayRights ? (
        <>
          <fieldset className="mt-6">
            <legend className="mb-2 text-sm font-bold text-fg">Role</legend>
            {many ? (
              <p className="mb-2 rounded-xl bg-warn-soft px-3 py-2 text-[13px] text-warn">
                This user has {user!.grants.length} roles. Changing role, panels or sections here leaves only the
                one you pick.
              </p>
            ) : null}
            <select
              className={input}
              value={roleKey}
              aria-label="Role"
              onChange={(e) => {
                setRoleKey(e.target.value);
                const next = roles.find((r) => r.key === e.target.value);
                if (next?.defaultBrands) setBrands(next.defaultBrands);
                else if (next) setBrands(panels.map((p) => p.code));
                if (own) setOwn(matrixFrom(next));
              }}
            >
              <option value="" disabled>
                Pick a role
              </option>
              {choices.map((r) => (
                <option key={r.key} value={r.key}>
                  {r.name}
                </option>
              ))}
            </select>
            {role?.description ? <p className="mt-1.5 text-[13px] text-fg-3">{role.description}</p> : null}
          </fieldset>

          <fieldset className="mt-6">
            <legend className="mb-2 text-sm font-bold text-fg">Panels</legend>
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
            {everyPanel ? null : (
              <p className="mt-1.5 text-[13px] text-fg-3">
                Screens that add all panels together, like the Executive dashboard, open only with every panel.
              </p>
            )}
          </fieldset>

          <fieldset className="mt-6">
            <legend className="mb-2 text-sm font-bold text-fg">What they can open and do</legend>
            <div className="mb-3 flex flex-wrap gap-2">
              <button type="button" className={`${pill(!own)} min-h-9`} aria-pressed={!own} onClick={() => setOwn(null)}>
                What the role gives
              </button>
              {can.manage ? (
                <button
                  type="button"
                  className={`${pill(!!own)} min-h-9`}
                  aria-pressed={!!own}
                  disabled={!role}
                  onClick={() => setOwn((o) => o ?? matrixFrom(role))}
                >
                  Choose for this user
                </button>
              ) : null}
            </div>
            {own ? (
              <AccessEditor
                value={own}
                onChange={setOwn}
                everyPanel={everyPanel}
                superAdmin={roleKey === 'super_admin'}
              />
            ) : (
              <p className="text-[13px] text-fg-3">
                {roleKey === 'super_admin'
                  ? 'A Super Admin opens everything. Choose for this user to hide sections, or to stop them from adding users or giving rights.'
                  : 'When the role changes later, this user changes with it.'}
              </p>
            )}
          </fieldset>
        </>
      ) : null}
    </Drawer>
  );
}
