'use client';

import { useState, useTransition } from 'react';
import { createPortal } from 'react-dom';
import { toast } from 'sonner';
import { Plus, X } from 'lucide-react';
import { unwrap } from '@/lib/result';
import { btn, input } from '@/components/ui';
import { kindOf } from '../question-bank/bank-meta';
import { createCommonQuestion } from './actions';
import type { WbItem } from './model';

const TYPES: [string, string][] = [
  ['enum', 'One answer from a list'],
  ['multi_enum', 'Several answers from a list'],
  ['text', 'Written answer'],
  ['number', 'Number'],
  ['date', 'Date'],
  ['boolean', 'Yes or no'],
];

const keyPart = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/^[^a-z]+/, '')
    .slice(0, 40);

/**
 * Make a new common question from a panel question that has none. It only adds the question to the list; the panel
 * question still has to be approved against it.
 */
export function NewCommonDialog({
  from,
  categories,
  onClose,
  onMade,
}: {
  from: WbItem | null;
  categories: { key: string; label: string }[];
  onClose: () => void;
  onMade: (key: string) => void;
}) {
  const kind = kindOf(from?.type ?? '');
  const wording = (from?.label ?? '').replace(/^\[[^\]]*\]\s*/, '').replace(/\?$/, '');
  const [label, setLabel] = useState(wording);
  const [group, setGroup] = useState(keyPart(from?.topic ?? 'profile') || 'profile');
  const [name, setName] = useState(
    keyPart(wording || from?.sourceQuestionId || '')
      .split('_')
      .slice(0, 5)
      .join('_'),
  );
  const [valueType, setValueType] = useState(
    kind === 'multi'
      ? 'multi_enum'
      : kind === 'text'
        ? 'text'
        : kind === 'number'
          ? 'number'
          : kind === 'date'
            ? 'date'
            : 'enum',
  );
  // A question from the health panel is special-category by default.
  const [sensitivity, setSensitivity] = useState(
    from?.sensitivity === 'special_category' || from?.panel === 'mho' ? 'special_category' : 'standard',
  );
  const [category, setCategory] = useState<string>('');
  const [description, setDescription] = useState('');
  const [pending, start] = useTransition();
  const key = `${keyPart(group)}.${keyPart(name)}`;
  const valid = /^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/.test(key) && label.trim().length >= 2;

  const save = () =>
    start(async () => {
      try {
        await unwrap(
          createCommonQuestion({
            key,
            label: label.trim(),
            category: category || null,
            valueType,
            sensitivity,
            description,
          }),
        );
        toast.success(`“${label.trim()}” is now a common question`);
        onMade(key);
      } catch (e) {
        toast.error((e as Error).message);
      }
    });

  return createPortal(
    <div
      className="fixed inset-0 z-[70] grid place-items-center bg-black/40 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal
      aria-label="New common question"
    >
      <div className="pop-in w-full max-w-lg rounded-2xl border border-border bg-surface p-5 shadow-2xl">
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-fg">New common question</h2>
            <p className="text-[12.5px] text-fg-3">
              One shared question that the same question on every panel can link to. Nothing is linked until
              you approve.
            </p>
          </div>
          <button className={btn.ghost} onClick={onClose} aria-label="Close">
            <X className="size-4" />
          </button>
        </div>
        <div className="grid gap-3">
          <label className="grid gap-1 text-[12.5px] font-medium text-fg-2">
            Question, as people will read it
            <input
              className={input}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              maxLength={120}
            />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-[12.5px] font-medium text-fg-2">
              Group
              <input
                className={input}
                value={group}
                onChange={(e) => setGroup(e.target.value)}
                maxLength={40}
              />
            </label>
            <label className="grid gap-1 text-[12.5px] font-medium text-fg-2">
              Short name
              <input
                className={input}
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={40}
              />
            </label>
          </div>
          <p className="-mt-1 font-mono text-[11.5px] text-fg-3">Key: {key}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-[12.5px] font-medium text-fg-2">
              Answer type
              <select className={input} value={valueType} onChange={(e) => setValueType(e.target.value)}>
                {TYPES.map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-[12.5px] font-medium text-fg-2">
              How private
              <select className={input} value={sensitivity} onChange={(e) => setSensitivity(e.target.value)}>
                <option value="standard">Normal</option>
                <option value="personal">Personal</option>
                <option value="special_category">Sensitive (health and similar)</option>
              </select>
            </label>
          </div>
          <label className="grid gap-1 text-[12.5px] font-medium text-fg-2">
            Only for one audience (optional)
            <select className={input} value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">Everyone</option>
              {categories.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-[12.5px] font-medium text-fg-2">
            Note for the team (optional)
            <input
              className={input}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={500}
            />
          </label>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button className={btn.secondary} onClick={onClose}>
            Cancel
          </button>
          <button className={btn.primary} disabled={!valid || pending} onClick={save}>
            <Plus className="size-4" aria-hidden /> Make it
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
