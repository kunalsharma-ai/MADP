import { Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';
import { verifySigned } from '@madp/panel-contract';
import type { ZodType } from 'zod';
import { supportIntakeNonces } from '../db/schema.js';
import { AbuseService } from '../common/abuse.service.js';
import { AuditService } from '../audit/audit.service.js';
import { SupportStore } from './support-store.js';
import { IntakeError } from './support-tickets.js';

/**
 * Signed calls from a panel's backend to MADP's ticket intake. The same scheme as MADP's calls to the panels (Panel API
 * Contract, signing.ts), in the other direction: `x-madp-origin` is the panel code, `x-madp-actor` is "panel" (or the
 * member id, for the panel's own log), and the secret is the panel's intake key, made in Support settings and shown
 * once. Nonces are kept in the database, so a copied request is refused on every API replica.
 */
@Injectable()
export class IntakeAuth {
  constructor(
    private readonly store: SupportStore,
    private readonly abuse: AbuseService,
    private readonly audit: AuditService,
  ) {}

  static newKey() {
    return randomBytes(32).toString('hex');
  }

  async verify(req: RawBodyRequest<Request>): Promise<string> {
    this.abuse.check('support-intake', req.ip);
    const panel = String(req.header('x-madp-origin') ?? '').toLowerCase();
    const reject = async (reason: string, status = 401) => {
      const a = this.abuse.fail('support-intake', req.ip);
      if (a.audit)
        await this.audit.record({
          actorId: null,
          actorType: 'service',
          action: 'support.intake.rejected',
          targetType: 'panel',
          targetId: panel.slice(0, 16) || 'unknown',
          metadata: { reason, ...(a.blocked ? { addressBlocked: true } : {}) },
          ip: req.ip ?? null,
        });
      return new IntakeError(
        status,
        'UNAUTHORIZED',
        status === 409 ? 'This signed request was already used' : 'The request signature is not valid',
      );
    };
    if (!/^[a-z][a-z0-9_]{1,15}$/.test(panel) || !this.store.panels.codes().includes(panel))
      throw await reject('unknown_panel');
    const key = await this.store.setting<{ createdAt: string }>(`intake.${panel}`);
    // No key means the panel was never connected to the ticket system: refuse, the same as a bad signature.
    if (!key.secret) throw await reject('no_key');
    const nonces: string[] = [];
    const v = verifySigned({
      secret: key.secret,
      headers: req.headers as Record<string, string | undefined>,
      method: req.method,
      path: req.originalUrl,
      body: req.rawBody?.toString('utf8') ?? '',
      seen: (n) => {
        nonces.push(n);
        return false;
      },
    });
    if (!v.ok) throw await reject(v.message);
    const [fresh] = await this.store.db
      .insert(supportIntakeNonces)
      .values({ nonce: nonces[0]! })
      .onConflictDoNothing()
      .returning();
    if (!fresh) throw await reject('replayed', 409);
    return panel;
  }
}

/** Body validation in the intake error format (spec 16.3): `{ error: 'VALIDATION', message, fields }`. */
export function parseIntake<T>(schema: ZodType<T>, value: unknown): T {
  const r = schema.safeParse(value ?? {});
  if (r.success) return r.data;
  const fields = [...new Set(r.error.issues.map((i) => i.path.join('.') || 'body'))];
  throw new IntakeError(
    422,
    'VALIDATION',
    r.error.issues
      .map((i) => `${i.path.join('.') || 'body'}: ${i.message}`)
      .join('; ')
      .slice(0, 300),
    fields,
  );
}
