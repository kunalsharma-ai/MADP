import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { PATH_METADATA } from '@nestjs/common/constants.js';
import { Reflector } from '@nestjs/core';
import { BrandSelection, sectionOf, type Permission } from '@madp/contracts';
import type { Request } from 'express';
import { AuthService } from './auth.service.js';
import {
  BRAND_KEY,
  MFA_SETUP_KEY,
  PERMISSIONS_KEY,
  PUBLIC_KEY,
  type BrandScopeOptions,
} from './decorators.js';
import { hasOn, isLimited, narrow } from './access.js';
import { rulesFor } from './section-routes.js';
import type { Principal } from './auth.types.js';
import { AuditService } from '../audit/audit.service.js';

export const BRAND_HEADER = 'x-madp-brand';

/**
 * Global guard: every route needs a valid admin session unless marked @Public(); then checks permissions.
 * Cross-brand routes need the permission on every brand. @BrandScoped routes take the brand from the x-madp-brand
 * header (never from the hostname) and need the permission on that brand; a missing header means `all`, the
 * strictest check.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
    private readonly audit: AuditService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC_KEY, targets)) return true;
    const req = ctx.switchToHttp().getRequest<Request>();
    const header = req.headers.authorization ?? '';
    const token = header.startsWith('Bearer ')
      ? header.slice(7)
      : (req.cookies as Record<string, string> | undefined)?.madp_session;
    if (!token) throw new UnauthorizedException('Sign in required');
    const principal = await this.auth.verify(token);
    req.principal = principal;
    if (
      principal.scope === 'mfa_setup' &&
      !this.reflector.getAllAndOverride<boolean>(MFA_SETUP_KEY, targets)
    ) {
      throw new ForbiddenException('Enrol MFA to continue');
    }
    const needed = this.reflector.getAllAndOverride<Permission[]>(PERMISSIONS_KEY, targets) ?? [];
    const scoped = this.reflector.getAllAndOverride<BrandScopeOptions | undefined>(BRAND_KEY, targets);
    let brand: BrandSelection = 'all';
    if (scoped) {
      const raw = req.headers[BRAND_HEADER];
      const parsed = BrandSelection.safeParse(Array.isArray(raw) ? raw[0] : (raw ?? 'all'));
      if (!parsed.success) throw new BadRequestException(`${BRAND_HEADER} must be t2o, mfr, mho or all`);
      brand = parsed.data;
      if (brand === 'all' && !scoped.allowAll)
        throw new BadRequestException(`Pick a brand (${BRAND_HEADER})`);
      req.brand = brand;
    }
    const refusal = this.check(principal, brand, needed, ctx, req);
    if (refusal) {
      await this.audit.record({
        ...AuditService.fromRequest(req),
        action: 'authz.denied',
        outcome: 'denied',
        panel: brand === 'all' ? null : brand,
        targetType: 'route',
        targetId: `${req.method} ${req.route?.path ?? req.path}`,
        metadata: { missing: needed, brand, ...(refusal.section ? { section: refusal.section } : {}) },
      });
      throw new ForbiddenException(refusal.message);
    }
    return true;
  }

  /**
   * Null when the admin may use the route. An admin whose rights are chosen section by section also needs the right
   * the route belongs to (section-routes.ts), so a typed address or a direct API call opens nothing the menu hides.
   */
  private check(
    p: Principal,
    brand: BrandSelection,
    needed: Permission[],
    ctx: ExecutionContext,
    req: Request,
  ): { message: string; section?: string } | null {
    const byRole =
      brand !== 'all' && !p.brands.includes(brand) ? 'Not permitted on this brand' : 'Not permitted';
    if (p.scope !== 'full' || !isLimited(p)) return hasOn(p, brand, needed) ? null : { message: byRole };
    const rules = rulesFor(req.method, routeOf(ctx), req.body);
    if (rules === '*') return hasOn(p, brand, needed) ? null : { message: byRole };
    const sections = [...new Set((rules ?? []).map((r) => r.section))];
    // Routes that need no permission list the admin's own panels side by side: one panel with the right is enough,
    // and only the panels with the right are shown.
    const wanted = brand !== 'all' ? [brand] : needed.length ? p.panels : p.brands;
    const passed = wanted.filter((b) => {
      const open = p.open[b] ?? [];
      if (open.length && needed.every((x) => open.includes(x))) return true;
      const held = (rules ?? []).filter((r) => p.sections[b]?.sections[r.section]?.includes(r.action));
      if (!held.length) return false;
      const here = narrow(p, [...new Set(held.map((r) => r.section))], [b]);
      return needed.every((x) => here.brandPermissions[b]!.includes(x));
    });
    if (passed.length && (passed.length === wanted.length || !needed.length)) {
      const held = (rules ?? []).filter((r) =>
        passed.some((b) => p.sections[b]?.sections[r.section]?.includes(r.action)),
      );
      req.principal = narrow(p, [...new Set(held.map((r) => r.section))], passed);
      return null;
    }
    const first = sections[0];
    const label = first ? sectionOf(first)!.label : null;
    if (!first || !label) return { message: 'Not permitted' };
    const at = brand === 'all' ? p.brands : [brand];
    if (at.some((b) => p.sections[b]?.locked.includes(first)))
      return { message: `${label} is locked for you. Ask your Super Admin to unlock it.`, section: first };
    if (at.some((b) => p.sections[b]?.sections[first]))
      return {
        message:
          brand === 'all' && passed.length
            ? `${label} needs access to every panel.`
            : `You can open ${label}, but this action is switched off for you. Ask your Super Admin.`,
        section: first,
      };
    return { message: `You do not have access to ${label}. Ask your Super Admin.`, section: first };
  }
}

const paths = new WeakMap<object, string>();
/** The route as section-routes.ts writes it: controller path plus handler path, without the API prefix. */
export function routeOf(ctx: ExecutionContext): string {
  const h = ctx.getHandler();
  let path = paths.get(h);
  if (path === undefined) {
    const part = (t: object) =>
      [Reflect.getMetadata(PATH_METADATA, t) as string | string[] | undefined].flat()[0] ?? '';
    path = routePath(part(ctx.getClass()), part(h));
    paths.set(h, path);
  }
  return path;
}
export const routePath = (controller: string, handler: string) =>
  `/${controller}/${handler}`.replace(/\/{2,}/g, '/').replace(/(.)\/$/, '$1');
