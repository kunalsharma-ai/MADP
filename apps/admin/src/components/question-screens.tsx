import Link from 'next/link';
import type { SessionUser } from '@madp/contracts';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';

const SCREENS = [
  {
    href: '/questions',
    label: 'Question registry',
    does: 'see every question on all panels',
    permission: 'questions.read',
  },
  {
    href: '/question-bank',
    label: 'Question bank',
    does: 'edit one panel’s live questions',
    permission: 'qb.read',
  },
  {
    href: '/questionnaires',
    label: 'Questionnaire builder',
    does: 'draft a profile’s pages, a second admin approves',
    permission: 'qb.read',
  },
] as const;

/** One line on the three question screens: how they fit together, with links to the ones this admin may open. */
export async function QuestionScreens({ current }: { current: (typeof SCREENS)[number]['href'] }) {
  const me = await api<SessionUser>('/auth/me');
  // Same rule as the menu: the registry shows every panel, the other two work on one brand.
  const held = (x: (typeof SCREENS)[number]['permission']) =>
    me.permissions.includes(x) ||
    (x === 'qb.read' && Object.values(me.brandPermissions).some((l) => (l ?? []).includes(x)));
  return (
    <nav aria-label="How the question screens fit together" className="mb-4 text-[13px] text-fg-2">
      <ul className="flex flex-wrap gap-x-5 gap-y-1">
        {SCREENS.map((s) => (
          <li key={s.href}>
            {s.href !== current && held(s.permission) ? (
              <Link href={s.href} className="font-semibold text-accent hover:underline">
                {s.label}
              </Link>
            ) : (
              <span
                aria-current={s.href === current ? 'page' : undefined}
                className={cn('font-semibold', s.href === current && 'text-fg')}
              >
                {s.label}
              </span>
            )}
            : {s.does}
          </li>
        ))}
      </ul>
    </nav>
  );
}
