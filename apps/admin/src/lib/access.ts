import {
  allActions,
  permissionsOf,
  sectionForPath,
  sectionState,
  SECTIONS,
  SPECIAL_RIGHTS,
  type AccessAction,
  type AccessMatrix,
  type Permission,
  type SectionDef,
  type SectionState,
  type SessionUser,
} from '@madp/contracts';

type Me = Pick<SessionUser, 'permissions' | 'brandPermissions' | 'sections'>;

/** The admin's rights are chosen section by section on at least one panel. */
export const isLimited = (me: Pick<SessionUser, 'sections'>) =>
  Object.values(me.sections).some((s) => s && (!s.full || s.locked.length || Object.keys(s.sections).length));

/**
 * Whether a menu entry is open, locked (shown with a padlock) or hidden. The API decides again on every request; this
 * only keeps the menu honest. `brand` null: the screen adds all panels together, so it needs the right on every one.
 */
export function screenState(
  me: Me,
  href: string,
  permission: Permission,
  brand: string | null,
): SectionState {
  const byRole =
    me.permissions.includes(permission) ||
    (brand !== null && !!me.brandPermissions[brand]?.includes(permission));
  const section = sectionForPath(href);
  if (!isLimited(me) || !section) return byRole ? 'open' : 'hidden';
  const brands = brand ? [brand] : Object.keys(me.sections);
  const states = brands.map((b) => {
    const s = me.sections[b];
    if (s?.full && me.brandPermissions[b]?.includes(permission)) return 'open';
    return sectionState(s && { ...s, full: false }, section.key);
  });
  if (states.length && states.every((s) => s === 'open') && (byRole || !section.actions.view?.length))
    return 'open';
  return states.some((s) => s === 'locked') ? 'locked' : 'hidden';
}

/** May this admin do `action` in `section` on at least one panel? For showing a button; the API checks again. */
export function may(me: Me, section: string, action: AccessAction): boolean {
  return Object.entries(me.sections).some(([b, s]) => {
    if (s?.sections[section]?.includes(action)) return true;
    const own = me.brandPermissions[b] ?? [];
    return !!s?.full && permissionsOf(section, [action]).every((p) => own.includes(p));
  });
}

export const EMPTY: AccessMatrix = { sections: {}, locked: [], special: [] };

/** The same rights as a plain permission list, section by section: the start for changing one user's rights. */
export function matrixFrom(
  role: { access: AccessMatrix | null; permissions: readonly string[] } | undefined,
): AccessMatrix {
  if (!role) return EMPTY;
  if (role.access) return structuredClone(role.access);
  const has = (l: readonly string[] | undefined) => !!l && l.every((p) => role.permissions.includes(p));
  return {
    sections: Object.fromEntries(
      SECTIONS.filter((s) => has(s.actions.view)).map((s) => [
        s.key,
        allActions(s.key).filter((a) => has(s.actions[a])),
      ]),
    ),
    locked: [],
    special: SPECIAL_RIGHTS.map((s) => s.permission).filter((p) => role.permissions.includes(p)),
  };
}

export type Level = 'Hidden' | 'Locked' | 'View only' | 'Custom' | 'Full';
/** One word for what a user has in a section. */
export function levelOf(s: SectionDef, m: AccessMatrix): Level {
  const a = m.sections[s.key as keyof AccessMatrix['sections']] ?? [];
  if (!a.length) return 'Hidden';
  if ((m.locked as string[]).includes(s.key)) return 'Locked';
  const all = allActions(s.key);
  if (a.length >= all.length) return 'Full';
  return a.length === 1 ? 'View only' : 'Custom';
}
