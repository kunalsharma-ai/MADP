import {
  BUILT_IN_PANEL_CODES,
  permissionsOf,
  sectionOf,
  type AccessAction,
  type AccessMatrix,
  type PanelCode,
  type Permission,
  type RoleGrant,
  type SectionAccess,
  type SectionKey,
} from '@madp/contracts';

/** Permissions that open special-category (health) data. */
export const SPECIAL_CATEGORY_PERMISSIONS: readonly Permission[] = ['health.sensitive.read'];

export interface Access {
  permissions: Permission[];
  brandPermissions: Partial<Record<PanelCode, Permission[]>>;
  brands: PanelCode[];
  /** Rights by section on each brand (Kunal, 29 Dec 2026). `full` where a role without a section matrix applies. */
  sections: Partial<Record<PanelCode, SectionAccess>>;
  /** The part of `brandPermissions` that is not limited by section. */
  open: Partial<Record<PanelCode, Permission[]>>;
  /** Special rights switched on for the admin, whatever the section. */
  special: Partial<Record<PanelCode, Permission[]>>;
  /** Every active panel: a cross-brand screen needs the right on all of them. */
  panels: PanelCode[];
}
export type AccessLike = Pick<Access, 'permissions' | 'brandPermissions'> & Partial<Access>;

/** Section matrices: per role, and one chosen for the admin alone, which replaces what their roles give. */
export interface Matrices {
  roles?: ReadonlyMap<string, AccessMatrix | null>;
  own?: AccessMatrix | null;
}

/**
 * Works out what an admin may do from their role grants. A grant with `brands: null` covers every brand.
 * `permissions` is the intersection over all brands, so a cross-brand screen only opens for someone who may see every
 * brand's rows; an admin limited to MFR uses brand-scoped routes with the MFR brand picked.
 */
export function computeAccess(
  grants: RoleGrant[],
  rolePermissions: ReadonlyMap<string, readonly Permission[]>,
  /** Every active panel. `brands: null` grants cover all of them, panels added later included. */
  panels: readonly PanelCode[] = BUILT_IN_PANEL_CODES,
  /**
   * Sensitive panels added in the console. On these, an all-brands grant gives no special-category permission
   * (except to super_admin): health screens need a grant that names the panel, as MHO's purpose-limited access does.
   */
  explicitOnly: readonly PanelCode[] = [],
  matrices: Matrices = {},
): Access {
  const open = new Map<PanelCode, Set<Permission>>(panels.map((p) => [p, new Set()]));
  const special = new Map<PanelCode, Set<Permission>>(panels.map((p) => [p, new Set()]));
  const rights = new Map<PanelCode, Map<SectionKey, Set<AccessAction>>>(panels.map((p) => [p, new Map()]));
  const locked = new Map<PanelCode, Set<SectionKey>>(panels.map((p) => [p, new Set()]));
  const restricted = new Set(explicitOnly);
  for (const g of grants) {
    if (!rolePermissions.has(g.role)) continue;
    const matrix = matrices.own ?? matrices.roles?.get(g.role) ?? null;
    for (const b of g.brands ?? panels) {
      if (!open.has(b)) continue;
      const skipSensitive = g.brands === null && g.role !== 'super_admin' && restricted.has(b);
      const may = (p: Permission) => !(skipSensitive && SPECIAL_CATEGORY_PERMISSIONS.includes(p));
      if (!matrix) {
        for (const p of rolePermissions.get(g.role) ?? []) if (may(p)) open.get(b)!.add(p);
        continue;
      }
      for (const p of matrix.special ?? []) if (may(p)) special.get(b)!.add(p);
      for (const [k, actions] of Object.entries(matrix.sections) as [SectionKey, AccessAction[]][]) {
        // A section that no longer exists is ignored.
        if (!sectionOf(k) || !actions.includes('view')) continue;
        if (matrix.locked?.includes(k)) {
          locked.get(b)!.add(k);
          continue;
        }
        const have = rights.get(b)!.get(k) ?? new Set<AccessAction>();
        actions.forEach((a) => have.add(a));
        rights.get(b)!.set(k, have);
      }
    }
  }
  const out: Access = {
    permissions: [],
    brandPermissions: {},
    brands: [],
    sections: {},
    open: {},
    special: {},
    panels: [...panels],
  };
  for (const b of panels) {
    const sections = rights.get(b)!;
    const all = new Set<Permission>([...open.get(b)!, ...special.get(b)!]);
    for (const [k, a] of sections) permissionsOf(k, [...a]).forEach((p) => all.add(p));
    const full = open.get(b)!.size > 0;
    if (!all.size && !sections.size && !locked.get(b)!.size) continue;
    out.brands.push(b);
    out.brandPermissions[b] = [...all].sort();
    out.open[b] = [...open.get(b)!].sort();
    out.special[b] = [...special.get(b)!].sort();
    out.sections[b] = {
      full,
      sections: Object.fromEntries([...sections].map(([k, a]) => [k, [...a]])),
      // Another role that opens the section wins over a lock.
      locked: [...locked.get(b)!].filter((k) => !sections.has(k)),
    };
  }
  out.permissions = onEvery(out.brandPermissions, panels);
  return out;
}

/** Permissions held on every one of `panels`. */
function onEvery(per: Access['brandPermissions'], panels: readonly PanelCode[]): Permission[] {
  const [first, ...rest] = panels.map((b) => per[b] ?? []);
  return (first ?? []).filter((p) => rest.every((l) => l.includes(p))).sort();
}

/**
 * True when `holder` has every right of `wanted` on every brand `wanted` covers (no privilege escalation). Rights by
 * section count one by one: holding a section's permission through another section is not enough to hand it out.
 */
export function covers(holder: AccessLike, wanted: AccessLike): boolean {
  const brands = new Set([...Object.keys(wanted.brandPermissions), ...Object.keys(wanted.sections ?? {})]);
  return [...brands].every((b) => {
    const own = new Set(holder.brandPermissions[b] ?? []);
    const open = new Set(holder.open?.[b] ?? holder.brandPermissions[b] ?? []);
    const has = holder.sections?.[b];
    const want = wanted.sections?.[b];
    if (!(wanted.open?.[b] ?? wanted.brandPermissions[b] ?? []).every((p) => open.has(p))) return false;
    if (!(wanted.special?.[b] ?? []).every((p) => own.has(p))) return false;
    // A locked section can be unlocked later, so it counts like an open one: all of it.
    const pairs: [string, AccessAction[]][] = [
      ...Object.entries(want?.sections ?? {}),
      ...(want?.locked ?? []).map((k): [string, AccessAction[]] => [k, ['view']]),
    ];
    return pairs.every(([k, actions]) =>
      actions.every(
        (a) =>
          has?.sections[k]?.includes(a) ||
          ((!has || has.full) && permissionsOf(k, [a]).every((p) => open.has(p))),
      ),
    );
  });
}

export function hasOn(
  access: Pick<Access, 'brandPermissions' | 'permissions'>,
  brand: PanelCode | 'all',
  needed: Permission[],
) {
  const have = brand === 'all' ? access.permissions : (access.brandPermissions[brand] ?? []);
  return needed.every((p) => have.includes(p));
}

export type SectionRight = { section: SectionKey; action: AccessAction };

/** True when the admin holds the right on the brand, through their sections or an unlimited role. */
export function mayOn(a: Access, brand: PanelCode, r: SectionRight): boolean {
  const s = a.sections[brand];
  if (!s) return false;
  if (s.sections[r.section]?.includes(r.action)) return true;
  const open = a.open[brand] ?? [];
  return s.full && permissionsOf(r.section, [r.action]).every((p) => open.includes(p));
}

/** Limited by section on at least one brand. */
export const isLimited = (a: Access) => Object.values(a.sections).some((s) => !s!.full || hasSections(s!));
const hasSections = (s: SectionAccess) => Object.keys(s.sections).length > 0 || s.locked.length > 0;

/**
 * The same admin inside some sections: reading rights from everywhere, but only the changes those sections allow. So
 * "Manage" on Site pages does not let someone who may only look at Ratings decide a rating, though both use the same
 * permission underneath.
 */
export function narrow<T extends Access>(a: T, sections: readonly SectionKey[], brands = a.brands): T {
  const brandPermissions: Access['brandPermissions'] = {};
  for (const b of brands) {
    const s = a.sections[b];
    if (!s) continue;
    const reads = (a.brandPermissions[b] ?? []).filter(
      (p) => p.endsWith('.read') && !(a.special[b] ?? []).includes(p),
    );
    const here = sections.flatMap((k) => permissionsOf(k, s.sections[k] ?? []));
    brandPermissions[b] = [
      ...new Set([...(a.open[b] ?? []), ...(a.special[b] ?? []), ...reads, ...here]),
    ].sort();
  }
  return { ...a, brands: [...brands], brandPermissions, permissions: onEvery(brandPermissions, a.panels) };
}
