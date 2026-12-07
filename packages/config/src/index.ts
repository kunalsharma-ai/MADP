import { readFileSync } from 'node:fs';
import { z } from 'zod';

const panelList = z
  .string()
  .default('')
  .transform((v) =>
    v
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  )
  .pipe(z.array(z.enum(['t2o', 'mfr', 'mho'])));

const key32 = (v: string) => Buffer.from(v, 'base64').length === 32;

/** "k2=<base64>,k3=<base64>": extra field-encryption keys by id, for rotation. */
const keyRing = z
  .string()
  .default('')
  .transform((v, ctx) => {
    const out: Record<string, string> = {};
    for (const part of v
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)) {
      const i = part.indexOf('=');
      const id = part.slice(0, i).trim();
      const key = part.slice(i + 1).trim();
      if (i < 1 || !/^k\d+$/.test(id) || id === 'k1' || !key32(key)) {
        ctx.addIssue({
          code: 'custom',
          message: 'entries must be k<n>=<32-byte base64 key>, and k1 is FIELD_ENCRYPTION_KEY',
        });
        return z.NEVER;
      }
      out[id] = key;
    }
    return out;
  });

/** Comma-separated webhook signing secrets for one panel. Several at once let a secret be rotated without downtime. */
const secretList = z
  .string()
  .default('')
  .transform((v) =>
    v
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  )
  .pipe(z.array(z.string().min(32, 'each webhook secret must be at least 32 characters')));

/**
 * API runtime configuration. Secrets come from the environment (populated by the secrets manager in
 * staging/production, by an uncommitted .env locally). Nothing secret has a default.
 */
/** An empty value in .env means "not set". */
const blankIsUnset = <T extends z.ZodTypeAny>(t: T) => z.preprocess((v) => (v === '' ? undefined : v), t);

export const ApiEnv = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(4000),
  DATABASE_URL: z.string().url(),
  MONGODB_URL: z.string().min(1),
  MONGODB_DB: z.string().default('madp'),
  /** HS256 signing secret for admin session tokens, >= 32 chars. */
  AUTH_JWT_SECRET: z.string().min(32),
  /** 32-byte key, base64. Encrypts PII fields (AES-256-GCM). Rotate via key id prefix (see SECURITY_PRIVACY.md). */
  FIELD_ENCRYPTION_KEY: z.string().refine(key32, 'must be 32 bytes, base64'),
  /** More field-encryption keys by id (rotation). The key `k1` is always FIELD_ENCRYPTION_KEY. */
  FIELD_ENCRYPTION_KEYS: keyRing,
  /** Key id new values are encrypted with. Old values stay readable while their key is listed. */
  FIELD_ENCRYPTION_ACTIVE_KEY: z
    .string()
    .regex(/^k\d+$/)
    .default('k1'),
  /** Separate key for keyed hashes used for matching (HMAC-SHA256), so hashes cannot be brute-forced without it. */
  PII_HASH_KEY: z.string().min(32),
  /** Require TOTP MFA for every admin login. Defaults on; tests and local demo may turn it off. */
  REQUIRE_MFA: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
  /** How long one sign-in lasts (Kunal, 2026-11-30: longer, so a long import does not sign the admin out). */
  AUTH_TOKEN_TTL_MINUTES: z.coerce.number().int().positive().default(720),
  /** An admin session ends after this many minutes without a request (was 30; raised 2026-11-30 at Kunal's ask). */
  ADMIN_IDLE_MINUTES: z.coerce.number().int().min(5).max(720).default(120),
  /** How long MADP waits for one panel request before retrying it. A full member list on a big panel is slow. */
  PANEL_REQUEST_TIMEOUT_SECONDS: z.coerce.number().int().min(5).max(900).default(120),
  /**
   * The API answers every request within this many seconds ("still working, try again in a minute") so the front
   * proxy (openresty, 60 s by default) never cuts it off with its own 504 page. Keep it below proxy_read_timeout.
   */
  API_REQUEST_DEADLINE_SECONDS: z.coerce.number().int().min(10).max(900).default(50),
  /** Allowed browser origin for the admin app. */
  ADMIN_ORIGIN: z.string().url().default('http://localhost:3000'),
  /**
   * Panels for which live, read-only access to production personal data has been explicitly approved.
   * Empty = every connector runs in DEMO mode. See docs/SECURITY_PRIVACY.md section 4.
   */
  LIVE_SOURCE_APPROVED_PANELS: panelList,
  T2O_API_BASE_URL: z.string().url().optional(),
  T2O_API_TOKEN: z.string().optional(),
  MFR_API_BASE_URL: z.string().url().optional(),
  MFR_API_TOKEN: z.string().optional(),
  MHO_API_BASE_URL: z.string().url().optional(),
  MHO_API_TOKEN: z.string().optional(),
  /**
   * Super admin console: the panel backend's signed admin API (/api/v1/admin). One shared secret per environment; the
   * panel side accepts a list for rotation. No secret or no base URL = the console's member and question bank screens
   * say the brand is not connected. The brand's hostname comes from its brand settings (first origin).
   */
  PANEL_ADMIN_API_SECRET: blankIsUnset(z.string().min(32).optional()),
  T2O_ADMIN_API_BASE_URL: blankIsUnset(z.string().url().optional()),
  MFR_ADMIN_API_BASE_URL: blankIsUnset(z.string().url().optional()),
  MHO_ADMIN_API_BASE_URL: blankIsUnset(z.string().url().optional()),
  /** Minimum cell size below which counts are suppressed in privacy-sensitive views. */
  /** Requests per minute per client address before the API answers 429. Login has its own, tighter limit. */
  RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(10).default(300),
  MIN_CELL_SIZE: z.coerce.number().int().min(0).default(5),
  /** Minimum cell size for counts that use a special-category (health) filter. Never below MIN_CELL_SIZE. */
  SENSITIVE_MIN_CELL_SIZE: z.coerce.number().int().min(0).default(10),
  DEMO_POPULATION_SIZE: z.coerce.number().int().positive().default(1500),
  /**
   * Automatic sync: minutes between changed-since reads of each live panel (T2O GET /api/v1/changes/*).
   * 0 = off (the default). Only panels in LIVE_SOURCE_APPROVED_PANELS are synced on a schedule.
   */
  SYNC_INTERVAL_MINUTES: z.coerce.number().int().min(0).max(1440).default(0),
  /** Most feed pages one sync run reads per feed; the next run continues from the saved cursor. */
  SYNC_MAX_PAGES: z.coerce.number().int().positive().default(100),
  /**
   * Signed webhook intake (POST /webhooks/:panel). No secret = the panel's webhook route answers 404, and MADP
   * relies on the scheduled sync alone.
   */
  WEBHOOK_SECRETS_T2O: secretList,
  WEBHOOK_SECRETS_MFR: secretList,
  WEBHOOK_SECRETS_MHO: secretList,
  /** Largest clock difference accepted on a webhook timestamp, in seconds (replay protection). */
  WEBHOOK_TOLERANCE_SECONDS: z.coerce.number().int().min(30).max(3600).default(300),
  /**
   * Serve GET /openapi.json without signing in. On by default outside production; in production the route map is
   * hidden from scanners unless this is set to true.
   */
  OPENAPI_PUBLIC: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
  /**
   * Abuse block for the signed public routes (Supply360 and webhooks): after this many refused requests from one
   * address in 10 minutes, that address gets 429 for 15 minutes without any database work.
   */
  ABUSE_MAX_FAILURES: z.coerce.number().int().min(3).max(10_000).default(20),
});
export type ApiEnv = z.infer<typeof ApiEnv>;

/**
 * Docker Swarm secrets: `X_FILE=/run/secrets/x` sets X to that file's contents (one trailing newline dropped). Setting
 * both X and X_FILE is refused, so a stray value can't silently win over the secret. Returns a new object.
 */
export function withSecretFiles(
  source: Record<string, string | undefined> = process.env,
  read: (path: string) => string = (path) => readFileSync(path, 'utf8'),
): Record<string, string | undefined> {
  const out = { ...source };
  for (const [key, path] of Object.entries(source)) {
    if (!key.endsWith('_FILE') || !path) continue;
    const name = key.slice(0, -'_FILE'.length);
    if (source[name] !== undefined && source[name] !== '')
      throw new Error(`Invalid API configuration: set ${name} or ${key}, not both`);
    let value: string;
    try {
      value = read(path);
    } catch {
      throw new Error(`Invalid API configuration: ${key} points to ${path}, which can't be read`);
    }
    out[name] = value.replace(/\r?\n$/, '');
    delete out[key];
  }
  return out;
}

export function loadApiEnv(source: Record<string, string | undefined> = process.env): ApiEnv {
  const parsed = ApiEnv.safeParse(withSecretFiles(source));
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid API configuration: ${issues}`);
  }
  const env = parsed.data;
  if (env.NODE_ENV === 'production' && !env.REQUIRE_MFA)
    throw new Error(
      'Invalid API configuration: REQUIRE_MFA cannot be false in production (two-factor is required for every admin)',
    );
  if (env.NODE_ENV === 'production' && !/^https:\/\//.test(env.ADMIN_ORIGIN))
    throw new Error('Invalid API configuration: ADMIN_ORIGIN must be an https:// address in production');
  if (env.FIELD_ENCRYPTION_ACTIVE_KEY !== 'k1' && !env.FIELD_ENCRYPTION_KEYS[env.FIELD_ENCRYPTION_ACTIVE_KEY])
    throw new Error(
      `Invalid API configuration: FIELD_ENCRYPTION_ACTIVE_KEY ${env.FIELD_ENCRYPTION_ACTIVE_KEY} is not in FIELD_ENCRYPTION_KEYS`,
    );
  return env;
}
