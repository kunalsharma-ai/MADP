import 'reflect-metadata';
import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants.js';
import { describe, expect, it } from 'vitest';
import type { ApiEnv } from '@madp/config';
import { SECTIONS, SPECIAL_RIGHTS, permissionsOf, sectionForPath, type Permission } from '@madp/contracts';
import { AppModule } from '../app.module.js';
import { routePath } from './auth.guard.js';
import { PERMISSIONS_KEY, PUBLIC_KEY } from './decorators.js';
import { EXPORT_SECTION, SECTION_ROUTES, rulesFor } from './section-routes.js';

/** Every route of the API with the permissions it asks for, read from the controllers themselves. */
const routes = (AppModule.forRoot({} as ApiEnv).controllers ?? []).flatMap((c) =>
  Object.getOwnPropertyNames(c.prototype)
    .filter((n) => n !== 'constructor' && typeof c.prototype[n] === 'function')
    .flatMap((n) => {
      const h = c.prototype[n] as object;
      const method = Reflect.getMetadata(METHOD_METADATA, h) as RequestMethod | undefined;
      if (method === undefined) return [];
      const meta = <T>(key: string) =>
        (Reflect.getMetadata(key, h) ?? Reflect.getMetadata(key, c)) as T | undefined;
      return {
        key: `${RequestMethod[method]} ${routePath(Reflect.getMetadata(PATH_METADATA, c) ?? '', Reflect.getMetadata(PATH_METADATA, h) ?? '')}`,
        needs: meta<Permission[]>(PERMISSIONS_KEY) ?? [],
        open: meta<boolean>(PUBLIC_KEY) ?? false,
      };
    }),
);
const special = new Set(SPECIAL_RIGHTS.map((s) => s.permission));

describe('sections and routes', () => {
  it('finds the routes', () => expect(routes.length).toBeGreaterThan(500));

  it('every signed-in route belongs to a section, so nothing opens by a direct address', () => {
    const missing = routes.filter((r) => !r.open && !(r.key in SECTION_ROUTES)).map((r) => r.key);
    // Add a new route to SECTION_ROUTES with the section and the right that open it.
    expect(missing).toEqual([]);
    const known = new Set(routes.map((r) => r.key));
    expect(Object.keys(SECTION_ROUTES).filter((k) => !known.has(k))).toEqual([]);
  });

  it('each rule names a right the section has, and that right carries what the route needs', () => {
    const wrong: string[] = [];
    for (const r of routes.filter((x) => !x.open)) {
      const [method, path] = r.key.split(' ') as [string, string];
      const bodies = r.key.startsWith('POST /files/export')
        ? Object.keys(EXPORT_SECTION).map((screen) => ({ screen }))
        : [{}, { action: 'delete' }];
      for (const body of bodies) {
        const rules = rulesFor(method, path, body);
        if (rules === '*') continue;
        for (const { section, action } of rules ?? []) {
          const def = SECTIONS.find((s) => s.key === section);
          if (!def?.actions[action]) wrong.push(`${r.key}: ${section} has no ${action}`);
          const have = new Set(permissionsOf(section, ['view', action]));
          const lacking = r.needs.filter((p) => !have.has(p) && !special.has(p));
          if (lacking.length) wrong.push(`${r.key}: ${section}:${action} lacks ${lacking.join(', ')}`);
        }
      }
    }
    expect(wrong).toEqual([]);
  });

  it('finds the section of a console address', () => {
    expect(sectionForPath('/')?.key).toBe('dashboard');
    expect(sectionForPath('/members/123?tab=1')?.key).toBe('members');
    expect(sectionForPath('/members/archive')?.key).toBe('archive');
    expect(sectionForPath('/auto-support/rules')?.key).toBe('support_rules');
    expect(sectionForPath('/account')).toBeNull();
  });
});
