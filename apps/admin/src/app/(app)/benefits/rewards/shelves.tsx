'use client';

import { useState } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import type { BenefitAdminBrand, BenefitAdminCategory } from '@madp/contracts';
import {
  dropBenefitAction,
  orderBenefitsAction,
  saveBenefitBrandAction,
  saveBenefitCategoryAction,
} from '@/app/benefit-actions';
import { SmallModal } from '@/components/small-modal';
import { Toggle } from '@/components/toggle';
import { Card, CardHeader, EmptyState, Table, btn, fmt, input } from '@/components/ui';
import { Colours, Field, FormEnd, PictureField, Switch, useDo, type Can } from '../lib';

type Category = Omit<BenefitAdminCategory, 'categoryId'> & { categoryId: string | null };
const categoryValues = ({ name, description, emoji, colors, iconId, bannerId, on }: Category) => ({
  name: name.trim(),
  description: description.trim(),
  emoji: emoji.trim() || '🎁',
  colors,
  iconId,
  bannerId,
  on,
});

export function Categories({ rows, can }: { rows: BenefitAdminCategory[]; can: Can }) {
  const [edit, setEdit] = useState<Category | null>(null);
  const { pending, run } = useDo();
  const move = (i: number, by: number) => {
    const ids = rows.map((r) => r.categoryId);
    [ids[i], ids[i + by]] = [ids[i + by]!, ids[i]!];
    run(() => orderBenefitsAction('category', ids), 'Moved');
  };
  return (
    <Card>
      <CardHeader
        title="Categories"
        hint="Members see a category once it has a reward that is open for them"
        action={
          can.create ? (
            <button
              type="button"
              className={btn.primary}
              onClick={() =>
                setEdit({
                  categoryId: null,
                  name: '',
                  description: '',
                  emoji: '🎁',
                  colors: ['#4F46E5', '#DB2777'],
                  iconId: null,
                  bannerId: null,
                  on: true,
                  rewards: 0,
                })
              }
            >
              Add a category
            </button>
          ) : null
        }
      />
      <Table head={['Category', 'Rewards', 'In use', '']}>
        {rows.map((c, i) => (
          <tr key={c.categoryId}>
            <td className="px-5 py-2.5">
              <span className="flex items-center gap-3">
                <span
                  aria-hidden
                  className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-xl text-lg"
                  style={{ background: `linear-gradient(135deg, ${c.colors[0]}, ${c.colors[1]})` }}
                >
                  {c.iconId ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={`/benefits/picture/${c.iconId}`} alt="" className="size-full object-cover" />
                  ) : (
                    c.emoji
                  )}
                </span>
                <span>
                  <span className="block font-medium">{c.name}</span>
                  <span className="text-fg-3">{c.description}</span>
                </span>
              </span>
            </td>
            <td className="num px-5 py-2.5">{fmt(c.rewards)}</td>
            <td className="px-5 py-2.5">
              <Toggle
                size="sm"
                on={c.on}
                readOnly={!can.edit}
                disabled={pending}
                label={`${c.name} is in use`}
                onClick={() =>
                  run(
                    () => saveBenefitCategoryAction(c.categoryId, categoryValues({ ...c, on: !c.on })),
                    c.on ? `${c.name} is hidden, with its rewards` : `${c.name} is in use`,
                  )
                }
              />
            </td>
            <td className="px-5 py-2.5">
              {can.edit ? (
                <span className="flex justify-end gap-1">
                  <button
                    type="button"
                    className={btn.ghost}
                    disabled={pending || !i}
                    aria-label={`Move ${c.name} up`}
                    onClick={() => move(i, -1)}
                  >
                    <ArrowUp className="size-4" aria-hidden />
                  </button>
                  <button
                    type="button"
                    className={btn.ghost}
                    disabled={pending || i === rows.length - 1}
                    aria-label={`Move ${c.name} down`}
                    onClick={() => move(i, 1)}
                  >
                    <ArrowDown className="size-4" aria-hidden />
                  </button>
                  <button type="button" className={btn.ghost} onClick={() => setEdit(c)}>
                    Change<span className="sr-only"> {c.name}</span>
                  </button>
                </span>
              ) : null}
            </td>
          </tr>
        ))}
      </Table>
      {edit ? (
        <SmallModal
          title={edit.categoryId ? `Change ${edit.name}` : 'Add a category'}
          onClose={() => setEdit(null)}
        >
          <div className="grid gap-3.5 sm:grid-cols-2">
            <Field label="Name" must>
              <input
                className={input}
                maxLength={40}
                value={edit.name}
                onChange={(e) => setEdit({ ...edit, name: e.target.value })}
              />
            </Field>
            <Field label="Emoji" hint="Shown when there is no icon">
              <input
                className={input}
                maxLength={12}
                value={edit.emoji}
                onChange={(e) => setEdit({ ...edit, emoji: e.target.value })}
              />
            </Field>
            <Field label="Description" optional wide>
              <input
                className={input}
                maxLength={200}
                value={edit.description}
                onChange={(e) => setEdit({ ...edit, description: e.target.value })}
              />
            </Field>
            <div className="grid gap-1 text-[13px] sm:col-span-2">
              <span className="font-medium">Colours</span>
              <Colours value={edit.colors} onChange={(colors) => setEdit({ ...edit, colors })} />
            </div>
            <PictureField
              label="Icon"
              value={edit.iconId}
              onChange={(iconId) => setEdit((e) => e && { ...e, iconId })}
            />
            <PictureField
              label="Banner"
              value={edit.bannerId}
              onChange={(bannerId) => setEdit((e) => e && { ...e, bannerId })}
            />
          </div>
          <FormEnd
            onClose={() => setEdit(null)}
            pending={pending}
            ready={edit.name.trim().length >= 2}
            onSave={() =>
              run(
                () => saveBenefitCategoryAction(edit.categoryId, categoryValues(edit)),
                'Saved',
                () => setEdit(null),
              )
            }
          >
            {edit.categoryId && can.delete && !edit.rewards ? (
              <button
                type="button"
                className={`${btn.secondary} text-danger`}
                disabled={pending}
                onClick={() =>
                  run(
                    () => dropBenefitAction('categories', edit.categoryId!),
                    `${edit.name} is deleted`,
                    () => setEdit(null),
                  )
                }
              >
                Delete
              </button>
            ) : null}
          </FormEnd>
        </SmallModal>
      ) : null}
    </Card>
  );
}

type Brand = Omit<BenefitAdminBrand, 'brandId'> & { brandId: string | null };
const brandValues = ({ name, color, logoId, website, logoAllowed, on }: Brand) => ({
  name: name.trim(),
  color,
  logoId,
  website: website?.trim() || null,
  logoAllowed,
  on,
});

export function Brands({ rows, can }: { rows: BenefitAdminBrand[]; can: Can }) {
  const [edit, setEdit] = useState<Brand | null>(null);
  const { pending, run } = useDo();
  return (
    <Card>
      <CardHeader
        title="Brands"
        hint="Add a brand when you have its vouchers or an agreement with it"
        action={
          can.create ? (
            <button
              type="button"
              className={btn.primary}
              onClick={() =>
                setEdit({
                  brandId: null,
                  name: '',
                  color: '#334155',
                  logoId: null,
                  website: null,
                  logoAllowed: false,
                  on: true,
                  rewards: 0,
                })
              }
            >
              Add a brand
            </button>
          ) : null
        }
      />
      {rows.length ? (
        <Table head={['Brand', 'Rewards', 'Logo', 'In use', '']}>
          {rows.map((b) => (
            <tr key={b.brandId}>
              <td className="px-5 py-2.5">
                <span className="flex items-center gap-3 font-medium">
                  <span
                    aria-hidden
                    className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-xl text-[15px] font-bold text-white"
                    style={{ background: b.color }}
                  >
                    {b.logoId ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={`/benefits/picture/${b.logoId}`}
                        alt=""
                        className="size-full bg-white object-contain"
                      />
                    ) : (
                      b.name.charAt(0).toUpperCase()
                    )}
                  </span>
                  {b.name}
                </span>
              </td>
              <td className="num px-5 py-2.5">{fmt(b.rewards)}</td>
              <td className="px-5 py-2.5 text-fg-3">
                {b.logoId ? (b.logoAllowed ? 'Shown' : 'Not shown: no permission yet') : 'Name only'}
              </td>
              <td className="px-5 py-2.5">
                <Toggle
                  size="sm"
                  on={b.on}
                  readOnly={!can.edit}
                  disabled={pending}
                  label={`${b.name} is in use`}
                  onClick={() =>
                    run(
                      () => saveBenefitBrandAction(b.brandId, brandValues({ ...b, on: !b.on })),
                      b.on ? `${b.name} is hidden, with its rewards` : `${b.name} is in use`,
                    )
                  }
                />
              </td>
              <td className="px-5 py-2.5 text-right">
                {can.edit ? (
                  <button type="button" className={btn.ghost} onClick={() => setEdit(b)}>
                    Change<span className="sr-only"> {b.name}</span>
                  </button>
                ) : null}
              </td>
            </tr>
          ))}
        </Table>
      ) : (
        <EmptyState title="No brands yet">
          Add the brands you have vouchers of. Rewards without a brand work too.
        </EmptyState>
      )}
      {edit ? (
        <SmallModal
          title={edit.brandId ? `Change ${edit.name}` : 'Add a brand'}
          onClose={() => setEdit(null)}
        >
          <div className="grid gap-3.5 sm:grid-cols-2">
            <Field label="Name" must>
              <input
                className={input}
                maxLength={60}
                value={edit.name}
                onChange={(e) => setEdit({ ...edit, name: e.target.value })}
              />
            </Field>
            <Field label="Website" optional>
              <input
                className={input}
                type="url"
                placeholder="https://"
                value={edit.website ?? ''}
                onChange={(e) => setEdit({ ...edit, website: e.target.value })}
              />
            </Field>
            <Field label="Colour" hint="Behind the first letter, when no logo is shown">
              <input
                type="color"
                className="h-9 w-16 cursor-pointer rounded-lg border border-border bg-surface p-0.5"
                value={edit.color}
                onChange={(e) => setEdit({ ...edit, color: e.target.value })}
              />
            </Field>
            <PictureField
              label="Logo"
              value={edit.logoId}
              onChange={(logoId) => setEdit((e) => e && { ...e, logoId })}
            />
            <div className="sm:col-span-2">
              <Switch
                on={edit.logoAllowed}
                onChange={(logoAllowed) => setEdit({ ...edit, logoAllowed })}
                label="We may show this logo"
                hint="Switch it on when the brand or your voucher supplier allows it. Until then members see the name only."
              />
            </div>
          </div>
          <FormEnd
            onClose={() => setEdit(null)}
            pending={pending}
            ready={!!edit.name.trim()}
            onSave={() =>
              run(
                () => saveBenefitBrandAction(edit.brandId, brandValues(edit)),
                'Saved',
                () => setEdit(null),
              )
            }
          >
            {edit.brandId && can.delete && !edit.rewards ? (
              <button
                type="button"
                className={`${btn.secondary} text-danger`}
                disabled={pending}
                onClick={() =>
                  run(
                    () => dropBenefitAction('brands', edit.brandId!),
                    `${edit.name} is deleted`,
                    () => setEdit(null),
                  )
                }
              >
                Delete
              </button>
            ) : null}
          </FormEnd>
        </SmallModal>
      ) : null}
    </Card>
  );
}
