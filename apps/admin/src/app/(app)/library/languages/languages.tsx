'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { LibraryDesk } from '@madp/contracts';
import { deleteShelfAction, saveShelfAction } from '@/app/library-actions';
import { SmallModal } from '@/components/small-modal';
import { Toggle } from '@/components/toggle';
import { Badge, Card, CardHeader, Table, btn, fmt, input } from '@/components/ui';
import { Choose, Field, useDo, type Can } from '../lib';

type Row = LibraryDesk['langs'][number];
const NEW: Row = { id: '', own: '', name: '', rtl: false, region: 'india', on: true, n: 0 };

export function Languages({ rows, can }: { rows: Row[]; can: Can }) {
  const [edit, setEdit] = useState<Row | null>(null);
  const { pending, run } = useDo();
  const body = ({ own, name, rtl, region, on }: Row) => ({
    own: own.trim(),
    name: name.trim(),
    rtl,
    region,
    on,
  });
  const isNew = !!edit && !rows.some((r) => r.id === edit.id);
  const good =
    !!edit && /^[a-z]{2,3}(-[A-Za-z]{2,8})?$/.test(edit.id) && edit.own.trim() && edit.name.trim().length > 1;
  return (
    <>
      {(['india', 'world'] as const).map((region) => (
        <Card key={region} className="mb-5">
          <CardHeader
            title={region === 'india' ? 'Languages of India' : 'Languages of the world'}
            action={
              can.create ? (
                <button type="button" className={btn.secondary} onClick={() => setEdit({ ...NEW, region })}>
                  Add a language
                </button>
              ) : null
            }
          />
          <Table head={['Language', 'Its own name', 'Code', 'Books', 'In use', '']}>
            {rows
              .filter((r) => r.region === region)
              .map((l) => (
                <tr key={l.id}>
                  <td className="px-5 py-2.5 font-medium">
                    {l.name} {l.rtl ? <Badge>Right to left</Badge> : null}
                  </td>
                  <td className="px-5 py-2.5" lang={l.id} dir="auto">
                    {l.own}
                  </td>
                  <td className="px-5 py-2.5 text-fg-3">{l.id}</td>
                  <td className="num px-5 py-2.5">
                    <Link className="text-accent" href={`/library/books?lang=${l.id}`}>
                      {fmt(l.n)}
                    </Link>
                  </td>
                  <td className="px-5 py-2.5">
                    <Toggle
                      size="sm"
                      on={l.on}
                      readOnly={!can.edit}
                      disabled={pending}
                      label={`${l.name} is in use`}
                      onClick={() =>
                        run(
                          () => saveShelfAction('languages', l.id, body({ ...l, on: !l.on }), false),
                          l.on ? `${l.name} is hidden from members` : `${l.name} is in use`,
                        )
                      }
                    />
                  </td>
                  <td className="px-5 py-2.5 text-right">
                    {can.edit ? (
                      <button type="button" className={btn.ghost} onClick={() => setEdit(l)}>
                        Change<span className="sr-only"> {l.name}</span>
                      </button>
                    ) : null}
                  </td>
                </tr>
              ))}
          </Table>
        </Card>
      ))}
      {edit ? (
        <SmallModal
          title={rows.some((r) => r === edit) || !isNew ? `Change ${edit.name}` : 'Add a language'}
          onClose={() => setEdit(null)}
        >
          <div className="grid gap-3.5">
            <Field label="Name in English" must>
              <input
                className={input}
                maxLength={60}
                value={edit.name}
                onChange={(e) => setEdit({ ...edit, name: e.target.value })}
              />
            </Field>
            <Field label="Its own name" must hint="As its readers write it, for example भोजपुरी">
              <input
                className={input}
                dir="auto"
                maxLength={60}
                value={edit.own}
                onChange={(e) => setEdit({ ...edit, own: e.target.value })}
              />
            </Field>
            {rows.includes(edit) || !isNew ? null : (
              <Field
                label="Code"
                must
                hint="The two or three letters of the language (ISO 639), for example bho"
              >
                <input
                  className={input}
                  maxLength={12}
                  value={edit.id}
                  onChange={(e) => setEdit({ ...edit, id: e.target.value.trim() })}
                />
              </Field>
            )}
            <Field label="Shelf">
              <Choose value={edit.region} onChange={(v) => setEdit({ ...edit, region: v as Row['region'] })}>
                <option value="india">Languages of India</option>
                <option value="world">Languages of the world</option>
              </Choose>
            </Field>
            <label className="flex items-center gap-2 text-[13px]">
              <input
                type="checkbox"
                checked={edit.rtl}
                onChange={(e) => setEdit({ ...edit, rtl: e.target.checked })}
              />{' '}
              Written from right to left
            </label>
          </div>
          <div className="mt-5 flex justify-end gap-2">
            {!isNew && can.delete && !edit.n ? (
              <button
                type="button"
                className={`${btn.secondary} mr-auto text-danger`}
                disabled={pending}
                onClick={() =>
                  run(
                    () => deleteShelfAction('languages', edit.id),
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
              disabled={pending || !good}
              onClick={() =>
                run(
                  () => saveShelfAction('languages', edit.id, body(edit), isNew),
                  'Saved',
                  () => setEdit(null),
                )
              }
            >
              Save
            </button>
          </div>
        </SmallModal>
      ) : null}
    </>
  );
}
