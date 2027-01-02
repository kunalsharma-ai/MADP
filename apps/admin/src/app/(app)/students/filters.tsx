'use client';

import { useRouter } from 'next/navigation';
import type { StudentCount } from '@madp/contracts';
import { fmt, input } from '@/components/ui';
import { studentsHref, type StudentFilter } from './links';

/** One filter of the list as a drop-down, each choice with its number of students. */
export function StudentSelect({
  filter,
  name,
  label,
  every,
  options,
}: {
  filter: StudentFilter;
  name: 'country' | 'level' | 'field' | 'career';
  label: string;
  every: string;
  options: (StudentCount & { text?: string })[];
}) {
  const router = useRouter();
  const value = filter[name] ?? '';
  // a filter from an old link stays visible, so it can be cleared
  const list = !value || options.some((o) => o.value === value) ? options : [{ value, n: 0 }, ...options];
  return (
    <label className="grid min-w-0 gap-1 text-[12px] font-medium text-fg-3">
      {label}
      <select
        className={`${input} py-1.5 text-[13px]`}
        value={value}
        onChange={(e) =>
          router.push(studentsHref({ ...filter, [name]: e.target.value || undefined }), { scroll: false })
        }
      >
        <option value="">{every}</option>
        {list.map((o) => (
          <option key={o.value} value={o.value}>
            {('text' in o && o.text) || o.value} ({fmt(o.n)})
          </option>
        ))}
      </select>
    </label>
  );
}
