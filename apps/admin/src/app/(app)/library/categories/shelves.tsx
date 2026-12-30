'use client';

import { useState } from 'react';
import Link from 'next/link';
import { CornerDownRight } from 'lucide-react';
import { LIBRARY_LOOKS, libraryId, type LibraryDesk } from '@madp/contracts';
import { deleteShelfAction, saveShelfAction } from '@/app/library-actions';
import { SmallModal } from '@/components/small-modal';
import { Toggle } from '@/components/toggle';
import { Card, CardHeader, Table, btn, fmt, input } from '@/components/ui';
import { Choose, Field, useDo, type Can } from '../lib';

type Genre = LibraryDesk['genres'][number];
type Age = LibraryDesk['ages'][number];
const BASE = new Set(Object.keys(LIBRARY_LOOKS));

export function Genres({ rows, can }: { rows: Genre[]; can: Can }) {
  const [edit, setEdit] = useState<(Genre & { fresh?: boolean }) | null>(null);
  const { pending, run } = useDo();
  const body = ({ name, parent, look, on }: Genre) => ({ name: name.trim(), parent, look, on });
  const add = (parent: string | null) =>
    setEdit({
      id: '',
      name: '',
      parent,
      look: rows.find((r) => r.id === parent)?.look ?? 'folktales',
      on: true,
      n: 0,
      fresh: true,
    });
  const mains = rows.filter((g) => !g.parent);
  const save = () => {
    const id = edit!.fresh ? libraryId(edit!.name) : edit!.id;
    // A name in another script has no letters for an id; it gets a number instead.
    run(
      () =>
        saveShelfAction(
          'genres',
          id.length > 1 ? id : `genre-${Date.now().toString(36)}`,
          body(edit!),
          !!edit!.fresh,
        ),
      'Saved',
      () => setEdit(null),
    );
  };
  return (
    <Card>
      <CardHeader
        title="Genres and subgenres"
        hint="Example: “Indian Folk Tales”, with “Tales of Rajasthan” in it"
        action={
          can.create ? (
            <button type="button" className={btn.primary} onClick={() => add(null)}>
              Add a genre
            </button>
          ) : null
        }
      />
      <Table head={['Genre', 'Books', 'In use', '']}>
        {mains
          .flatMap((m) => [m, ...rows.filter((g) => g.parent === m.id)])
          .map((g) => (
            <tr key={g.id}>
              <td className="px-5 py-2.5 font-medium">
                <span className="flex items-center gap-2">
                  {g.parent ? (
                    <CornerDownRight className="ml-4 size-4 text-fg-3" aria-label="Part of the genre above" />
                  ) : null}
                  {g.name}
                </span>
              </td>
              <td className="num px-5 py-2.5">
                <Link className="text-accent" href={`/library/books?genre=${g.id}`}>
                  {fmt(g.n)}
                </Link>
              </td>
              <td className="px-5 py-2.5">
                <Toggle
                  size="sm"
                  on={g.on}
                  readOnly={!can.edit}
                  disabled={pending}
                  label={`${g.name} is in use`}
                  onClick={() =>
                    run(
                      () => saveShelfAction('genres', g.id, body({ ...g, on: !g.on }), false),
                      g.on ? `${g.name} is hidden from members` : `${g.name} is in use`,
                    )
                  }
                />
              </td>
              <td className="px-5 py-2.5">
                <span className="flex justify-end gap-1">
                  {can.create && !g.parent ? (
                    <button type="button" className={btn.ghost} onClick={() => add(g.id)}>
                      Add a subgenre<span className="sr-only"> to {g.name}</span>
                    </button>
                  ) : null}
                  {can.edit ? (
                    <button type="button" className={btn.ghost} onClick={() => setEdit(g)}>
                      Change<span className="sr-only"> {g.name}</span>
                    </button>
                  ) : null}
                </span>
              </td>
            </tr>
          ))}
      </Table>
      {edit ? (
        <SmallModal
          title={edit.fresh ? (edit.parent ? 'Add a subgenre' : 'Add a genre') : `Change ${edit.name}`}
          onClose={() => setEdit(null)}
        >
          <div className="grid gap-3.5">
            <Field label="Name" must>
              <input
                className={input}
                dir="auto"
                maxLength={60}
                value={edit.name}
                onChange={(e) => setEdit({ ...edit, name: e.target.value })}
              />
            </Field>
            {!edit.fresh && (BASE.has(edit.id) || rows.some((r) => r.parent === edit.id)) ? null : (
              <Field label="Part of" optional>
                <Choose value={edit.parent ?? ''} onChange={(v) => setEdit({ ...edit, parent: v || null })}>
                  <option value="">A genre of its own</option>
                  {mains
                    .filter((m) => m.id !== edit.id)
                    .map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                </Choose>
              </Field>
            )}
            {BASE.has(edit.id) ? null : (
              <Field label="Covers are drawn like">
                <Choose value={edit.look} onChange={(look) => setEdit({ ...edit, look })}>
                  {Object.entries(LIBRARY_LOOKS).map(([id, n]) => (
                    <option key={id} value={id}>
                      {n}
                    </option>
                  ))}
                </Choose>
              </Field>
            )}
          </div>
          <div className="mt-5 flex justify-end gap-2">
            {!edit.fresh && can.delete && !edit.n && !BASE.has(edit.id) ? (
              <button
                type="button"
                className={`${btn.secondary} mr-auto text-danger`}
                disabled={pending}
                onClick={() =>
                  run(
                    () => deleteShelfAction('genres', edit.id),
                    `${edit.name} is deleted`,
                    () => setEdit(null),
                  )
                }
              >
                Delete
              </button>
            ) : null}
            <button type="button" className={btn.secondary} onClick={() => setEdit(null)}>
              Not now
            </button>
            <button
              type="button"
              className={btn.primary}
              disabled={pending || edit.name.trim().length < 2}
              onClick={save}
            >
              Save
            </button>
          </div>
        </SmallModal>
      ) : null}
    </Card>
  );
}

const GROUPS = { kids: 'Children (Kids’ Story World)', young: 'Young readers', general: 'General readers' };
export function Ages({ rows, can }: { rows: Age[]; can: Can }) {
  const [edit, setEdit] = useState<(Age & { fresh?: boolean }) | null>(null);
  const [group, setGroup] = useState('kids');
  const { pending, run } = useDo();
  const save = () => {
    const slug = libraryId(edit!.name).slice(0, 28);
    const id = edit!.fresh ? `${group}-${slug.length > 1 ? slug : Date.now().toString(36)}` : edit!.id;
    run(
      () => saveShelfAction('ages', id, { name: edit!.name.trim(), on: edit!.on }, !!edit!.fresh),
      'Saved',
      () => setEdit(null),
    );
  };
  return (
    <Card>
      <CardHeader
        title="Age groups"
        hint="Groups for children are shown in Kids’ Story World"
        action={
          can.create ? (
            <button
              type="button"
              className={btn.primary}
              onClick={() => setEdit({ id: '', name: '', on: true, n: 0, fresh: true })}
            >
              Add an age group
            </button>
          ) : null
        }
      />
      <Table head={['Age group', 'Belongs to', 'Books', 'In use', '']}>
        {rows.map((a) => (
          <tr key={a.id}>
            <td className="px-5 py-2.5 font-medium">{a.name}</td>
            <td className="px-5 py-2.5 text-fg-3">{GROUPS[a.id.split('-')[0] as keyof typeof GROUPS]}</td>
            <td className="num px-5 py-2.5">
              <Link className="text-accent" href={`/library/books?age=${a.id}`}>
                {fmt(a.n)}
              </Link>
            </td>
            <td className="px-5 py-2.5">
              <Toggle
                size="sm"
                on={a.on}
                readOnly={!can.edit}
                disabled={pending}
                label={`${a.name} is in use`}
                onClick={() =>
                  run(() => saveShelfAction('ages', a.id, { name: a.name, on: !a.on }, false), 'Saved')
                }
              />
            </td>
            <td className="px-5 py-2.5 text-right">
              {can.edit ? (
                <button type="button" className={btn.ghost} onClick={() => setEdit(a)}>
                  Change<span className="sr-only"> {a.name}</span>
                </button>
              ) : null}
            </td>
          </tr>
        ))}
      </Table>
      {edit ? (
        <SmallModal
          title={edit.fresh ? 'Add an age group' : `Change ${edit.name}`}
          onClose={() => setEdit(null)}
        >
          <div className="grid gap-3.5">
            <Field label="Name" must hint="For example “Bedtime, 4 to 6”">
              <input
                className={input}
                maxLength={60}
                value={edit.name}
                onChange={(e) => setEdit({ ...edit, name: e.target.value })}
              />
            </Field>
            {edit.fresh ? (
              <Field label="Belongs to">
                <Choose value={group} onChange={setGroup}>
                  {Object.entries(GROUPS).map(([id, n]) => (
                    <option key={id} value={id}>
                      {n}
                    </option>
                  ))}
                </Choose>
              </Field>
            ) : null}
          </div>
          <div className="mt-5 flex justify-end gap-2">
            {!edit.fresh && can.delete && !edit.n ? (
              <button
                type="button"
                className={`${btn.secondary} mr-auto text-danger`}
                disabled={pending}
                onClick={() =>
                  run(
                    () => deleteShelfAction('ages', edit.id),
                    `${edit.name} is deleted`,
                    () => setEdit(null),
                  )
                }
              >
                Delete
              </button>
            ) : null}
            <button type="button" className={btn.secondary} onClick={() => setEdit(null)}>
              Not now
            </button>
            <button
              type="button"
              className={btn.primary}
              disabled={pending || edit.name.trim().length < 2}
              onClick={save}
            >
              Save
            </button>
          </div>
        </SmallModal>
      ) : null}
    </Card>
  );
}
