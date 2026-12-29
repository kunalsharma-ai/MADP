import {
  BadRequestException,
  ConflictException,
  HttpException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { and, desc, eq, inArray, isNotNull, notInArray, or, sql } from 'drizzle-orm';
import type { ApiEnv } from '@madp/config';
import {
  PanelConnectMembers,
  readConnectCode,
  type BrandSelection,
  type ConnectSupportChat,
  type ConnectSupportList,
  type ConnectSupportPage,
  type ConnectSupportReply,
  type ConnectSupportThread,
  type ConnectAccountState,
  type ConnectAnalytics,
  type ConnectAuditPage,
  type ConnectCommunitySave,
  type ConnectCommunityView,
  type ConnectConnectionSave,
  type ConnectOverview,
  type ConnectPanelSave,
  type ConnectPanelView,
  type ConnectPeoplePage,
  type ConnectPeopleQuery,
  type ConnectPersonRow,
  type ConnectPostCreate,
  type ConnectPostUpdate,
  type ConnectPostView,
  type ConnectReportQueue,
  type ConnectRules,
  type ConnectRunView,
  type ConnectSection,
  type ConnectSegmentSave,
  type DataMode,
  type PanelCode,
} from '@madp/contracts';
import { PANEL_ADMIN_ROUTES as R } from '@madp/connectors';
import type { PoolClient } from 'pg';
import { API_ENV } from '../common/tokens.js';
import { ConnectorRegistry } from '../connectors/connector-registry.js';
import { ContractCheck } from '../connectors/contract-check.js';
import { FieldCrypto } from '../crypto/field-crypto.js';
import { Database } from '../db/database.js';
import { SyncScheduler } from '../ingestion/sync-scheduler.js';
import {
  adminUsers,
  audienceSegments,
  brandSettings,
  connectAccounts,
  connectAnswers,
  connectPanels,
  connectRuns,
  connectSegments,
  connectSettings,
  segmentRules,
  sourceIdentities,
} from '../db/schema.js';
import { PanelAdminService } from '../panel-admin/panel-admin.service.js';
import { PanelDirectory } from '../panels/panel-directory.js';
import { ConnectClient } from './connect-client.js';
import { connectPanelId, readPeople, type ConnectPerson, type ConnectScope } from './connect-people.js';

const TICK_MS = 5 * 60_000;
/** How often MADP asks who opened SampConnect before their account was there. */
const DOOR_MS = 10_000;
/** A panel is not synced more often than this for somebody at the door. */
const DOOR_SYNC_MS = 20_000;
/** An installation that does not know the question yet (an older build) is asked again after this. */
const DOOR_UNKNOWN_MS = 10 * 60_000;
const LOCK_KEY = 4_206_742_321;
const DOOR_LOCK_KEY = 4_206_742_322;
/** People per call; SampConnect takes up to 200. */
const BATCH = 100;
/** After so many calls in a row without an answer the round stops: SampConnect is down. */
const MAX_MISSES = 3;
const PEOPLE_PAGE = 50;
const ANSWERS_PAGE = 500;
const MAX_RETRY_MS = 24 * 60 * 60_000;
/** MADP's own team opens SampConnect as this "panel". */
const STAFF_PANEL = 'madp';
/** The actor MADP names on calls its worker makes by itself. */
export const CONNECT_ACTOR = '00000000-0000-0000-0000-000000000005';

const DEFAULT_NOTICE = {
  title: 'New: SampConnect, your own network',
  message:
    'SampConnect is a new place in your dashboard to meet people, chat with those you accept, play games and follow our news. Everyone on SampConnect, also people from outside this site, can see your name, photo and city. Your e-mail, phone, answers and rewards are never shown. You can say no now, or leave at any time.',
};
const JOIN_NOTICE = {
  title: 'New: SampConnect, if you like',
  message:
    'SampConnect is a new place in your dashboard to meet people, chat with those you accept, play games and follow our news. Nobody sees you there unless you press Join. Then everyone on SampConnect, also people from outside this site, can see your name, photo and city. Which site you come from, your answers and your health information are never shown.',
};

type Setting = typeof connectSettings.$inferSelect;
type PanelRow = typeof connectPanels.$inferSelect;
/** Somebody who opened SampConnect on their panel and could not come in. */
interface Knock {
  panel: string;
  externalUserId: string;
  state: 'missing' | 'guardian';
  at: string;
}
interface Outcome {
  personId: string | null;
  result: 'created' | 'updated' | 'unchanged' | 'failed';
  state: ConnectAccountState | null;
  error: string | null;
}
type RemotePost = Omit<ConnectPostView, 'audience'> & {
  audience: { adults: boolean; teens: boolean; groups: string[] };
};
type RemoteSupportChat = Omit<ConnectSupportChat, 'memberId'> & { externalUserId: string };
type RemoteCommunity = Omit<ConnectCommunityView, 'segments'> & { groups: string[] };
type RemoteRules = ConnectRules & { sectionsOffFor: Record<string, ConnectSection[]> };

export const messageOf = (e: unknown) => {
  const r = e instanceof HttpException ? e.getResponse() : null;
  const m = r && typeof r === 'object' ? (r as { message?: unknown }).message : null;
  return String(m ?? (e instanceof Error ? e.message : e)).slice(0, 300);
};
/** SampConnect's own “not found” names the thing; an address it does not know has none. */
const isUnknownRoute = (e: unknown) => e instanceof NotFoundException || codeOf(e) === 'connect_address';
const codeOf = (e: unknown) => {
  const r = e instanceof HttpException ? e.getResponse() : null;
  return r && typeof r === 'object' ? (r as { code?: unknown }).code : undefined;
};
const emptyCounts = () => ({ total: 0, created: 0, updated: 0, unchanged: 0, failed: 0, held: 0 });

/**
 * SampConnect in the panels' dashboards, run from MADP (approved by Kunal on 28 Dec 2026).
 *
 * MADP's master person is the only identity: one person, one account, however many panels. This service makes and closes
 * the accounts, carries what members said on the panels (notice, opt-out, a parent's yes) over to SampConnect, and
 * passes every setting on. SampConnect enforces them. Nothing is sent until the connection is saved, a panel is
 * switched on and an admin starts a run or the automatic switch.
 */
@Injectable()
export class Connect implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly log = new Logger('SampConnect');
  private timer: NodeJS.Timeout | null = null;
  private doorTimer: NodeJS.Timeout | null = null;
  private doorBusy = false;
  private doorUnknownUntil = 0;
  private readonly doorSyncs = new Map<PanelCode, number>();

  constructor(
    @Inject(API_ENV) private readonly env: ApiEnv,
    private readonly database: Database,
    private readonly crypto: FieldCrypto,
    private readonly registry: ConnectorRegistry,
    private readonly directory: PanelDirectory,
    private readonly panel: PanelAdminService,
    private readonly contract: ContractCheck,
    private readonly scheduler: SyncScheduler,
  ) {}

  onApplicationBootstrap() {
    if (this.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => {
      this.locked(() => this.tick()).catch((e) => this.log.warn(`round failed: ${messageOf(e)}`));
    }, TICK_MS);
    this.timer.unref?.();
    this.doorTimer = setInterval(() => {
      if (this.doorBusy) return;
      this.doorBusy = true;
      this.locked(() => this.answerDoor(), DOOR_LOCK_KEY)
        .catch((e) => this.log.warn(`door: ${messageOf(e)}`))
        .finally(() => (this.doorBusy = false));
    }, DOOR_MS);
    this.doorTimer.unref?.();
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    if (this.doorTimer) clearInterval(this.doorTimer);
  }
  private get db() {
    return this.database.db;
  }

  // ---- what is saved ---------------------------------------------------------------------------------------------
  private async setting(): Promise<Setting> {
    const row = await this.db.query.connectSettings.findFirst();
    if (row) return row;
    await this.db.insert(connectSettings).values({}).onConflictDoNothing();
    return (await this.db.query.connectSettings.findFirst())!;
  }

  private clientOf(s: Setting): ConnectClient | null {
    const key = this.crypto.decrypt(s.keyEnc);
    return s.baseUrl && key ? new ConnectClient(s.baseUrl, key) : null;
  }
  /** The client, or a plain "not connected yet". */
  async client(): Promise<ConnectClient> {
    const c = this.clientOf(await this.setting());
    if (!c)
      throw new ServiceUnavailableException({
        code: 'connect_not_configured',
        message: 'SampConnect is not connected yet. Paste its code in SampConnect → Settings.',
      });
    return c;
  }

  /** Every panel of MADP with its part in Connect; a panel nobody saved yet has the starting values. */
  private async panelRows(): Promise<PanelRow[]> {
    const saved = new Map((await this.db.select().from(connectPanels)).map((r) => [r.panel, r]));
    const hosts = new Map((await this.db.select().from(brandSettings)).map((b) => [b.panel, b.origins]));
    return this.directory
      .all()
      .filter((p) => p.status === 'active' && p.sourceType === 'panel_api')
      .map(
        (p) =>
          saved.get(p.code) ?? {
            panel: p.code,
            enabled: false,
            listing: p.sensitive ? 'join' : 'notice',
            origins: (hosts.get(p.code) ?? []).slice(0, 10).map((h) => `https://${h}`),
            noticeTitle: (p.sensitive ? JOIN_NOTICE : DEFAULT_NOTICE).title,
            noticeMessage: (p.sensitive ? JOIN_NOTICE : DEFAULT_NOTICE).message,
            guardianMails: false,
            privacyPageUpdated: false,
            keyEnc: null,
            readUntil: null,
            readAt: null,
            problem: null,
            updatedBy: null,
            updatedAt: new Date(0),
          },
      );
  }

  private async segments() {
    // a code is given once and never reused, also when the segment is renamed or archived later
    await this.db.execute(sql`insert into connect_segment (segment)
      select key from audience_segment a where not exists (select 1 from connect_segment c where c.segment = a.key)
      order by sort, key on conflict do nothing`);
    return this.db
      .select({
        key: audienceSegments.key,
        label: audienceSegments.label,
        minors: audienceSegments.minors,
        no: connectSegments.no,
        enabled: connectSegments.enabled,
        sectionsOff: connectSegments.sectionsOff,
      })
      .from(connectSegments)
      .innerJoin(audienceSegments, eq(audienceSegments.key, connectSegments.segment))
      .orderBy(audienceSegments.sort, audienceSegments.key);
  }

  /** One installation holds DEMO or live people, never both: live as soon as one panel that is on runs live. */
  private modeOf(rows: PanelRow[]): DataMode {
    const on = rows.filter((p) => p.enabled);
    return (on.length ? on : rows).some((p) => this.registry.get(p.panel).dataMode === 'live')
      ? 'live'
      : 'demo';
  }

  private async scope(s: Setting): Promise<ConnectScope> {
    const rows = await this.panelRows();
    const dataMode = this.modeOf(rows);
    return {
      dataMode,
      panels: rows
        .filter((p) => p.enabled && this.registry.get(p.panel).dataMode === dataMode)
        .map((p) => p.panel),
      segments: new Map(
        (await this.segments()).map((x) => [x.key, { code: `g${x.no}`, enabled: x.enabled }]),
      ),
      nameStyle: s.nameStyle === 'full' ? 'full' : 'initial',
    };
  }

  // ---- settings --------------------------------------------------------------------------------------------------
  private checkAddress(url: string) {
    if (this.env.NODE_ENV === 'production' && !url.startsWith('https://'))
      throw new BadRequestException('Use an https:// address');
  }

  /**
   * Saves the address and key after SampConnect accepted them, then sets up every panel there, still switched off:
   * its addresses, its own key, and the same on the panel's side.
   */
  async saveConnection(body: ConnectConnectionSave, actor: string) {
    const before = await this.setting();
    const given = body.code ? readConnectCode(body.code) : null;
    const baseUrl = given?.baseUrl ?? body.baseUrl ?? before.baseUrl;
    if (!baseUrl) throw new BadRequestException('Paste the code from SampConnect’s Console first');
    this.checkAddress(baseUrl);
    const newKey = given?.key ?? body.key;
    // a saved key is only for the address it was saved with
    if (!newKey && baseUrl !== before.baseUrl)
      throw new BadRequestException('Enter the key of the new address too');
    const key = newKey ?? this.crypto.decrypt(before.keyEnc);
    if (!key) throw new BadRequestException('Enter the key too');
    await new ConnectClient(baseUrl, key).admin(actor, 'GET', 'settings');
    const moved = before.baseUrl !== null && before.baseUrl !== baseUrl;
    if (moved && (await this.db.$count(connectAccounts, isNotNull(connectAccounts.sentHash))))
      throw new ConflictException({
        code: 'connect_has_accounts',
        message:
          'There are accounts at the present address. Moving to another installation needs its data moved first.',
      });
    await this.db
      .update(connectSettings)
      .set({
        baseUrl,
        keyEnc: this.crypto.encrypt(key),
        nameStyle: body.nameStyle,
        ...(moved ? { staffKeyEnc: null, staff: [] } : {}),
        updatedBy: actor,
        updatedAt: new Date(),
      })
      .where(eq(connectSettings.id, 'connect'));
    if (moved) await this.db.update(connectPanels).set({ keyEnc: null });
    return {
      before: { baseUrl: before.baseUrl, nameStyle: before.nameStyle },
      after: { baseUrl, nameStyle: body.nameStyle, key: newKey ? 'changed' : 'kept' },
      panels: await this.setUpPanels(actor),
    };
  }

  /** The panels without a key from SampConnect yet, or with a problem last time. A panel that can't be reached now gets it from the worker or a save. */
  private async setUpPanels(actor: string): Promise<Record<string, string | null>> {
    const rows = (await this.panelRows()).filter((p) => !p.keyEnc || p.problem);
    const done = await Promise.all(
      rows.map(async (p) => {
        try {
          const { problem } = await this.savePanel(
            p.panel,
            {
              enabled: p.enabled,
              listing: p.listing === 'join' ? 'join' : 'notice',
              origins: p.origins,
              notice: { title: p.noticeTitle, message: p.noticeMessage },
              guardianMails: p.guardianMails,
              privacyPageUpdated: p.privacyPageUpdated,
              reason: 'Set up when SampConnect was connected',
            },
            actor,
          );
          return [p.panel, problem] as const;
        } catch (e) {
          return [p.panel, messageOf(e)] as const;
        }
      }),
    );
    return Object.fromEntries(done);
  }

  async setAuto(on: boolean, actor: string) {
    if (on) await this.client();
    const before = await this.setting();
    await this.db
      .update(connectSettings)
      .set({ auto: on, updatedBy: actor, updatedAt: new Date() })
      .where(eq(connectSettings.id, 'connect'));
    return { before: { auto: before.auto }, after: { auto: on } };
  }

  async saveRules(patch: Partial<ConnectRules>, actor: string) {
    const c = await this.client();
    const before = await c.admin<RemoteRules>(actor, 'GET', 'settings');
    const after = await c.admin<RemoteRules>(actor, 'PATCH', 'settings', patch);
    // the panels show the menu entry only while SampConnect is open, and count the same notice days
    const told = await this.pushAll(actor, after);
    const keys = Object.keys(patch) as (keyof ConnectRules)[];
    const pick = (r: ConnectRules) => Object.fromEntries(keys.map((k) => [k, r[k]]));
    return { rules: rulesOf(after), before: pick(before), after: pick(after), panels: told };
  }

  async saveSegment(key: string, body: ConnectSegmentSave, actor: string) {
    const c = await this.client();
    const all = await this.segments();
    const seg = all.find((x) => x.key === key);
    if (!seg) throw new BadRequestException('Unknown segment');
    await this.db
      .update(connectSegments)
      .set({ enabled: body.enabled, sectionsOff: body.sectionsOff, updatedBy: actor, updatedAt: new Date() })
      .where(eq(connectSegments.segment, key));
    const now = await this.segments();
    const rules = await c.admin<RemoteRules>(actor, 'PATCH', 'settings', {
      sectionsOffFor: Object.fromEntries(
        now.filter((x) => x.sectionsOff.length).map((x) => [`g${x.no}`, x.sectionsOff]),
      ),
    });
    const told = await this.pushAll(actor, rules);
    return {
      before: { enabled: seg.enabled, sectionsOff: seg.sectionsOff },
      after: { enabled: body.enabled, sectionsOff: body.sectionsOff },
      panels: told,
    };
  }

  /** Saves one panel's part: at SampConnect first, then here, then on the panel itself. */
  async savePanel(panel: PanelCode, body: ConnectPanelSave, actor: string) {
    const c = await this.client();
    const info = this.directory.all().find((p) => p.code === panel);
    const cur = (await this.panelRows()).find((p) => p.panel === panel);
    if (!info || !cur) throw new BadRequestException('Unknown panel');
    if (info.sensitive && body.listing !== 'join')
      throw new BadRequestException('Members of a health panel are only listed after they press Join');
    if (body.enabled && !body.privacyPageUpdated)
      throw new ConflictException({
        code: 'privacy_page',
        message: 'Update the panel’s privacy page about SampConnect first, then confirm it here',
      });
    body.origins.forEach((o) => this.checkAddress(o));
    if (body.enabled && !cur.enabled) await this.oneMode(panel);
    // a panel updated since its last contract check: ask it again, so nobody has to press Check contract first
    const checked =
      this.panel.configured(panel) && !this.supported(panel)
        ? await this.contract.check(panel, actor, { keepOnFailure: true })
        : null;
    await c.admin(actor, 'PUT', `panels/${connectPanelId(panel)}`, {
      name: info.name,
      origins: body.origins,
      enabled: body.enabled,
      listing: body.listing,
    });
    let keyEnc = cur.keyEnc;
    if (!keyEnc) keyEnc = await this.newKey(c, panel, actor);
    const values = {
      enabled: body.enabled,
      listing: body.listing,
      origins: body.origins,
      noticeTitle: body.notice.title,
      noticeMessage: body.notice.message,
      guardianMails: body.guardianMails,
      privacyPageUpdated: body.privacyPageUpdated,
      keyEnc,
      updatedBy: actor,
      updatedAt: new Date(),
    };
    await this.db
      .insert(connectPanels)
      .values({ panel, ...values })
      .onConflictDoUpdate({ target: connectPanels.panel, set: values });
    let problem = await this.push(panel, actor, await c.admin<RemoteRules>(actor, 'GET', 'settings'));
    if (problem && checked && !checked.ok) {
      problem = `${problem}. Its contract check says: ${checked.message}`.slice(0, 500);
      await this.db.update(connectPanels).set({ problem }).where(eq(connectPanels.panel, panel));
    }
    const shown = (p: PanelRow) => ({
      enabled: p.enabled,
      listing: p.listing,
      origins: p.origins,
      noticeTitle: p.noticeTitle,
      noticeMessage: p.noticeMessage,
      guardianMails: p.guardianMails,
      privacyPageUpdated: p.privacyPageUpdated,
    });
    return { before: shown(cur), after: shown({ ...cur, ...values }), problem };
  }

  /** A new launch key for a panel: the old one stops at once, the panel gets the new one in the same step. */
  async renewKey(panel: PanelCode, actor: string) {
    const c = await this.client();
    const [row] = await this.db.select().from(connectPanels).where(eq(connectPanels.panel, panel));
    if (!row) throw new ConflictException('Save the panel’s settings first');
    await this.db
      .update(connectPanels)
      .set({ keyEnc: await this.newKey(c, panel, actor) })
      .where(eq(connectPanels.panel, panel));
    return { problem: await this.push(panel, actor, await c.admin<RemoteRules>(actor, 'GET', 'settings')) };
  }
  private async newKey(c: ConnectClient, panel: string, actor: string) {
    const { key } = await c.admin<{ key: string }>(actor, 'POST', `panels/${connectPanelId(panel)}/key`);
    return this.crypto.encrypt(key);
  }

  /** DEMO people must never share an installation with live ones. */
  private async oneMode(panel: PanelCode) {
    const mode = this.registry.get(panel).dataMode;
    const others = await this.db
      .select({ panel: connectPanels.panel })
      .from(connectPanels)
      .where(eq(connectPanels.enabled, true));
    const mixed =
      others.some((o) => o.panel !== panel && this.registry.get(o.panel).dataMode !== mode) ||
      (await this.foreignAccounts(mode)) > 0;
    if (mixed)
      throw new ConflictException({
        code: 'data_mode',
        message: `This panel runs on ${mode.toUpperCase()} data, but SampConnect already holds ${mode === 'live' ? 'DEMO' : 'live'} people. They are never mixed: use a fresh installation.`,
      });
  }
  private foreignAccounts(mode: DataMode) {
    return this.db.$count(
      connectAccounts,
      and(
        eq(connectAccounts.dataMode, mode === 'live' ? 'demo' : 'live'),
        isNotNull(connectAccounts.sentHash),
      ),
    );
  }

  private supported(panel: PanelCode) {
    return (
      this.panel.configured(panel) && this.registry.contract(panel).capabilities.includes('admin.connect')
    );
  }

  private async pushAll(actor: string, rules: ConnectRules) {
    const rows = await this.db.select({ panel: connectPanels.panel }).from(connectPanels);
    const out: Record<string, string | null> = {};
    for (const { panel } of rows) out[panel] = await this.push(panel, actor, rules);
    return out;
  }

  /** Tells the panel's backend what to show. Its problem is kept and shown, and the worker tries again. */
  private async push(panel: PanelCode, actor: string, rules: ConnectRules): Promise<string | null> {
    const [row] = await this.db.select().from(connectPanels).where(eq(connectPanels.panel, panel));
    const s = await this.setting();
    let problem: string | null = null;
    if (!row) return null;
    try {
      if (!this.supported(panel))
        problem = 'The panel’s build does not know SampConnect yet (Panel API Contract 1.20.0)';
      else {
        const on = (await this.segments()).filter(
          (x) => x.enabled && (!x.minors || rules.teenSections.length),
        );
        const categories = on.length
          ? await this.db
              .selectDistinct({ v: segmentRules.sourceValue })
              .from(segmentRules)
              .where(
                and(
                  eq(segmentRules.panel, panel),
                  inArray(
                    segmentRules.segment,
                    on.map((x) => x.key),
                  ),
                ),
              )
          : [];
        await this.panel.call(panel, actor, 'PUT', R.connectSettings, undefined, {
          live: row.enabled && rules.enabled,
          url: s.baseUrl,
          key: this.crypto.decrypt(row.keyEnc),
          listing: row.listing,
          noticeDays: rules.noticeDays,
          notice: { title: row.noticeTitle, message: row.noticeMessage },
          categories: categories.map((c) => c.v).sort(),
          guardianMails: row.guardianMails,
          reason: 'Set in MADP',
        });
      }
    } catch (e) {
      problem = messageOf(e);
    }
    await this.db.update(connectPanels).set({ problem }).where(eq(connectPanels.panel, panel));
    return problem;
  }

  // ---- accounts --------------------------------------------------------------------------------------------------
  /** One round of the worker: answers from the panels, then the accounts that changed, then staff who left. */
  async tick() {
    const s = await this.setting();
    const c = this.clientOf(s);
    if (!c) return null;
    await this.closeStaff(c, s);
    if (
      (await this.db.$count(
        connectPanels,
        and(eq(connectPanels.enabled, true), isNotNull(connectPanels.problem)),
      )) > 0
    )
      await this.pushAll(CONNECT_ACTOR, await c.admin<RemoteRules>(CONNECT_ACTOR, 'GET', 'settings'));
    await this.readAnswers();
    return s.auto ? this.provision('provision', null) : null;
  }

  /**
   * Members who opened SampConnect before their account was there. They don't wait for the next round: their panel's
   * answers are read, they are fetched from the panel when MADP does not know them yet, and the account is made at once.
   * Somebody who gets none is told so, instead of being told to wait.
   */
  async answerDoor(now = Date.now()): Promise<{ made: number; refused: number; unknown: number } | null> {
    const s = await this.setting();
    const c = this.clientOf(s);
    if (!c || !s.auto || now < this.doorUnknownUntil) return null;
    let knocks: Knock[];
    try {
      ({ knocks } = await c.admin<{ knocks: Knock[] }>(CONNECT_ACTOR, 'GET', 'knocks'));
    } catch (e) {
      this.doorUnknownUntil = now + (isUnknownRoute(e) ? DOOR_UNKNOWN_MS : 60_000);
      if (isUnknownRoute(e)) return null;
      throw e;
    }
    if (!knocks.length) return { made: 0, refused: 0, unknown: 0 };
    const scope = await this.scope(s);
    if (await this.foreignAccounts(scope.dataMode)) return null;
    const codes = new Map(scope.panels.map((p) => [connectPanelId(p), p]));
    const mine = knocks.flatMap((k) => {
      const panel = codes.get(k.panel);
      return panel ? [{ ...k, code: panel }] : [];
    });
    if (!mine.length) return { made: 0, refused: 0, unknown: 0 };
    await this.readAnswers();
    const found = await this.db
      .select({
        panel: sourceIdentities.panel,
        memberId: sourceIdentities.sourceMemberId,
        personId: sourceIdentities.masterPersonId,
      })
      .from(sourceIdentities)
      .where(
        and(
          eq(sourceIdentities.dataMode, scope.dataMode),
          or(
            ...mine.map((k) =>
              and(eq(sourceIdentities.panel, k.code), eq(sourceIdentities.sourceMemberId, k.externalUserId)),
            ),
          ),
        ),
      );
    const personOf = new Map(found.map((f) => [`${f.panel}:${f.memberId}`, f.personId]));
    const known = mine.filter((k) => personOf.get(`${k.code}:${k.externalUserId}`));
    const ids = [...new Set(known.map((k) => personOf.get(`${k.code}:${k.externalUserId}`)!))];
    const counts = emptyCounts();
    const { people } = await readPeople(this.database, this.crypto, scope, { ids }, ids.length);
    if (people.length) await this.sendBatch(c, CONNECT_ACTOR, scope, people, false, true, counts);
    const byId = new Map(people.map((p) => [p.personId, p]));
    const answers = known.flatMap((k) => {
      const p = byId.get(personOf.get(`${k.code}:${k.externalUserId}`)!);
      const inside =
        p?.active && p.accounts.some((a) => a.panel === k.code && a.memberId === k.externalUserId);
      return inside
        ? []
        : [
            {
              panel: k.panel,
              externalUserId: k.externalUserId,
              reason: p?.held ? 'held' : 'left_out',
            },
          ];
    });
    if (answers.length) await c.admin(CONNECT_ACTOR, 'POST', 'knocks/answers', { answers });
    // not in MADP yet: the panel is asked for its newest members now, and the next look finds them
    const unknown = mine.filter((k) => !personOf.get(`${k.code}:${k.externalUserId}`));
    const automatic = new Set(this.scheduler.panels());
    for (const panel of new Set(unknown.map((k) => k.code))) {
      if (!automatic.has(panel) || now - (this.doorSyncs.get(panel) ?? 0) < DOOR_SYNC_MS) continue;
      this.doorSyncs.set(panel, now);
      void this.scheduler.runLocked(panel).catch(() => {}); // it logs its own problems
    }
    return { made: counts.created + counts.updated, refused: answers.length, unknown: unknown.length };
  }

  private async locked<T>(work: () => Promise<T>, key = LOCK_KEY): Promise<T | null> {
    const lock = await this.lock(key);
    if (!lock) return null;
    try {
      return await work();
    } finally {
      await this.unlock(lock, key);
    }
  }
  private async lock(key = LOCK_KEY): Promise<PoolClient | null> {
    const client = await this.database.pool.connect();
    const got = await client.query<{ ok: boolean }>('select pg_try_advisory_lock($1) ok', [key]);
    if (got.rows[0]?.ok) return client;
    client.release();
    return null;
  }
  private async unlock(client: PoolClient, key = LOCK_KEY) {
    try {
      await client.query('select pg_advisory_unlock($1)', [key]);
    } finally {
      client.release();
    }
  }

  /** Starts a run in the background and answers at once: thousands of people take longer than one request may. */
  async start(kind: 'dry_run' | 'provision', actor: string): Promise<{ id: string; done: Promise<void> }> {
    await this.client();
    const scope = await this.scope(await this.setting());
    if (!scope.panels.length)
      throw new ConflictException({ code: 'no_panel', message: 'Switch on at least one panel first' });
    if (await this.foreignAccounts(scope.dataMode))
      throw new ConflictException({
        code: 'data_mode',
        message: 'SampConnect holds people of the other data mode; use a fresh installation',
      });
    const lock = await this.lock();
    if (!lock)
      throw new ConflictException({
        code: 'already_running',
        message: 'A run is going on right now. Try again when it is done.',
      });
    // a run the server did not finish (restart) is over: this one holds the lock
    await this.db
      .update(connectRuns)
      .set({ status: 'failed', error: 'Stopped by a restart', finishedAt: new Date() })
      .where(eq(connectRuns.status, 'running'));
    const [run] = await this.db
      .insert(connectRuns)
      .values({ dataMode: scope.dataMode, kind, startedBy: actor })
      .returning({ id: connectRuns.id });
    const done = (async () => {
      if (kind === 'provision') await this.readAnswers();
      await this.provision(kind, actor, run!.id);
    })()
      .catch((e) => this.log.warn(`${kind} failed: ${messageOf(e)}`))
      .finally(() => this.unlock(lock));
    return { id: run!.id, done };
  }

  /**
   * Goes over every person once. A run an admin started sends everybody, so the states shown in MADP are right again;
   * the automatic one sends only who changed or failed. Safe to repeat and to stop halfway: the person id is the key.
   */
  private async provision(kind: 'dry_run' | 'provision', actor: string | null, runId?: string) {
    const s = await this.setting();
    const c = await this.client();
    const scope = await this.scope(s);
    const counts = emptyCounts();
    const by = actor ?? CONNECT_ACTOR;
    const startedAt = new Date();
    if (!actor && (!scope.panels.length || (await this.foreignAccounts(scope.dataMode)))) return counts;
    const save = async (status: 'running' | 'succeeded' | 'failed', error: string | null = null) => {
      const set = { status, counts, error, ...(status === 'running' ? {} : { finishedAt: new Date() }) };
      if (runId) await this.db.update(connectRuns).set(set).where(eq(connectRuns.id, runId));
      // an automatic round leaves a line only when it did something
      else if (status !== 'running' && (error || counts.created + counts.updated + counts.failed))
        await this.db.insert(connectRuns).values({ ...set, dataMode: scope.dataMode, kind, startedAt });
    };
    let misses = 0;
    let missed: unknown = null;
    try {
      for (let after: string | null = null; ;) {
        const { people, last } = await readPeople(this.database, this.crypto, scope, after, BATCH);
        if (!last) break;
        after = last;
        try {
          await this.sendBatch(c, by, scope, people, kind === 'dry_run', Boolean(actor), counts);
          misses = 0;
        } catch (e) {
          // one slow or broken batch does not keep the others waiting; its people are sent again next time
          missed = e;
          if (++misses >= MAX_MISSES) throw e;
        }
        if (actor) await save('running');
      }
      if (missed) throw missed;
      if (kind === 'provision') await this.closeGone(c, by, scope, counts);
      await save('succeeded');
    } catch (e) {
      await save('failed', messageOf(e));
      throw e;
    }
    return counts;
  }

  private async sendBatch(
    c: ConnectClient,
    by: string,
    scope: ConnectScope,
    people: ConnectPerson[],
    dryRun: boolean,
    everybody: boolean,
    counts: ReturnType<typeof emptyCounts>,
  ) {
    const now = new Date();
    const saved = new Map(
      (
        await this.db
          .select()
          .from(connectAccounts)
          .where(
            inArray(
              connectAccounts.personId,
              people.map((p) => p.personId),
            ),
          )
      ).map((r) => [r.personId, r]),
    );
    const send: { p: ConnectPerson; hash: string }[] = [];
    const rows: (typeof connectAccounts.$inferInsert)[] = [];
    for (const p of people) {
      const had = saved.get(p.personId);
      const sent = Boolean(had?.sentHash);
      // every panel of theirs is off now: the account is closed on what was sent last
      if (!p.accounts.length && had) {
        p.accounts = had.accounts;
        p.payload.accounts = had.accounts.map((a) => ({
          panel: connectPanelId(a.panel),
          externalUserId: a.memberId,
        }));
      }
      // never in SampConnect and not allowed in: nothing to remember
      if (!p.active && !p.held && !sent) {
        if (had) await this.forget(p.personId);
        continue;
      }
      if (p.held && !p.accounts.length) continue;
      counts.total++;
      const hash = this.crypto.valueHash('connect-person', JSON.stringify(p.payload))!;
      const due = everybody || (hash !== had?.sentHash && (!had?.nextTryAt || had.nextTryAt <= now));
      const goes = p.active || sent;
      if (p.held) counts.held++;
      rows.push({
        personId: p.personId,
        dataMode: scope.dataMode,
        audience: p.audience,
        active: p.active,
        accounts: p.accounts,
        segments: p.segments,
        sync: p.held
          ? 'held'
          : hash === had?.sentHash
            ? 'done'
            : had?.sync === 'failed'
              ? 'failed'
              : 'pending',
        problem: p.held ?? (hash === had?.sentHash ? null : (had?.problem ?? null)),
        updatedAt: now,
      });
      if (goes && due) send.push({ p, hash });
      else if (goes) counts.unchanged++;
    }
    if (!dryRun && rows.length)
      await this.db
        .insert(connectAccounts)
        .values(rows)
        .onConflictDoUpdate({
          target: connectAccounts.personId,
          set: Object.fromEntries(
            (['audience', 'active', 'accounts', 'segments', 'sync', 'problem', 'updated_at'] as const).map(
              (k) => [k === 'updated_at' ? 'updatedAt' : k, sql.raw(`excluded.${k}`)],
            ),
          ),
        });
    if (!send.length) return;
    const { outcomes } = await c.admin<{ outcomes: Outcome[] }>(by, 'POST', 'people', {
      dryRun,
      people: send.map((x) => x.p.payload),
    });
    const got = new Map(outcomes.map((o) => [o.personId, o]));
    for (const { p, hash } of send) {
      const o = got.get(p.personId);
      const result = o?.result ?? 'failed';
      counts[result]++;
      if (dryRun) continue;
      const failed = result === 'failed';
      const attempts = failed ? (saved.get(p.personId)?.attempts ?? 0) + 1 : 0;
      await this.db
        .update(connectAccounts)
        .set({
          ...(failed ? {} : { sentHash: hash, state: o!.state, syncedAt: now }),
          sync: p.held ? 'held' : failed ? 'failed' : 'done',
          problem: p.held ?? (failed ? (o?.error ?? 'SampConnect gave no answer for this person') : null),
          attempts,
          nextTryAt: failed
            ? new Date(now.getTime() + Math.min(MAX_RETRY_MS, TICK_MS * 2 ** (attempts - 1)))
            : null,
        })
        .where(eq(connectAccounts.personId, p.personId));
    }
  }

  private forget(personId: string) {
    return this.db.delete(connectAccounts).where(eq(connectAccounts.personId, personId));
  }

  /** Accounts whose person has no panel account in MADP any more. Merged people were carried over already. */
  private async closeGone(
    c: ConnectClient,
    by: string,
    scope: ConnectScope,
    counts: ReturnType<typeof emptyCounts>,
  ) {
    const { rows } = await this.db.execute<{ id: string; merged: boolean; sent: boolean }>(sql`
      select c.person_id as id, coalesce(m.status = 'merged', false) as merged, c.sent_hash is not null as sent
      from connect_account c left join master_person m on m.id = c.person_id
      where c.data_mode = ${scope.dataMode} and (c.active or c.sync <> 'done')
        and not exists (select 1 from source_identity s where s.master_person_id = c.person_id)
      limit 1000`);
    for (const r of rows) if (!r.sent) await this.forget(r.id);
    const gone = rows.filter((r) => r.sent && !r.merged).map((r) => r.id);
    for (let i = 0; i < gone.length; i += BATCH) {
      const ids = gone.slice(i, i + BATCH);
      const accounts = await this.db
        .select()
        .from(connectAccounts)
        .where(inArray(connectAccounts.personId, ids));
      const { outcomes } = await c.admin<{ outcomes: Outcome[] }>(by, 'POST', 'people', {
        people: accounts.map((a) => ({
          personId: a.personId,
          displayName: 'Member',
          audience: a.audience,
          active: false,
          accounts: a.accounts.map((x) => ({ panel: connectPanelId(x.panel), externalUserId: x.memberId })),
        })),
      });
      const failed = outcomes.filter((o) => o.result === 'failed').map((o) => o.personId ?? '');
      counts.failed += failed.length;
      counts.updated += ids.length - failed.length;
      const closed = ids.filter((id) => !failed.includes(id));
      if (closed.length) await this.markClosed(closed);
    }
    const merged = rows.filter((r) => r.sent && r.merged).map((r) => r.id);
    if (merged.length) await this.markClosed(merged);
  }
  private markClosed(ids: string[]) {
    return this.db
      .update(connectAccounts)
      .set({
        active: false,
        state: 'off',
        sync: 'done',
        problem: null,
        nextTryAt: null,
        updatedAt: new Date(),
      })
      .where(inArray(connectAccounts.personId, ids));
  }

  /** What members said on the panels since the last look. One panel's problem does not stop the others. */
  async readAnswers() {
    for (const row of await this.db.select().from(connectPanels).where(eq(connectPanels.enabled, true))) {
      if (!this.supported(row.panel)) continue;
      const dataMode = this.registry.get(row.panel).dataMode;
      try {
        let until = row.readUntil;
        const since = until?.toISOString();
        for (let page = 1; page <= 200; page++) {
          const r = PanelConnectMembers.parse(
            await this.panel.call(row.panel, CONNECT_ACTOR, 'GET', R.connectMembers, {
              ...(since ? { since } : {}),
              page,
              limit: ANSWERS_PAGE,
            }),
          );
          const date = (v: string | null) => (v ? new Date(v) : null);
          const items = [...new Map(r.items.map((x) => [x.id, x])).values()];
          if (items.length)
            await this.db
              .insert(connectAnswers)
              .values(
                items.map((x) => ({
                  dataMode,
                  panel: row.panel,
                  memberId: x.id,
                  noticeAt: date(x.noticeAt),
                  optedOutAt: date(x.optedOutAt),
                  guardianConsentAt: date(x.guardianConsentAt),
                  guardianDeclinedAt: date(x.guardianDeclinedAt),
                  changedAt: new Date(x.changedAt),
                })),
              )
              .onConflictDoUpdate({
                target: [connectAnswers.dataMode, connectAnswers.panel, connectAnswers.memberId],
                set: {
                  noticeAt: sql`excluded.notice_at`,
                  optedOutAt: sql`excluded.opted_out_at`,
                  guardianConsentAt: sql`excluded.guardian_consent_at`,
                  guardianDeclinedAt: sql`excluded.guardian_declined_at`,
                  changedAt: sql`excluded.changed_at`,
                },
              });
          for (const x of items) if (!until || new Date(x.changedAt) > until) until = new Date(x.changedAt);
          if (page * r.pageSize >= r.total || !r.items.length) break;
        }
        await this.db
          .update(connectPanels)
          .set({ readUntil: until, readAt: new Date() })
          .where(eq(connectPanels.panel, row.panel));
      } catch (e) {
        this.log.warn(`${row.panel}: ${messageOf(e)}`);
        await this.db
          .update(connectPanels)
          .set({ problem: `Members' answers could not be read: ${messageOf(e)}`.slice(0, 300) })
          .where(eq(connectPanels.panel, row.panel));
      }
    }
  }

  /** Failed people are tried again now instead of at their next turn. */
  async retryFailed() {
    const r = await this.db
      .update(connectAccounts)
      .set({ nextTryAt: null })
      .where(eq(connectAccounts.sync, 'failed'));
    return r.rowCount ?? 0;
  }

  // ---- MADP's own team -------------------------------------------------------------------------------------------
  /** Opens SampConnect for an admin, with an account made on the spot. `host`: may hold official live sessions. */
  async openForStaff(adminId: string, host: boolean) {
    const [admin] = await this.db
      .select({ id: adminUsers.id, displayName: adminUsers.displayName })
      .from(adminUsers)
      .where(eq(adminUsers.id, adminId));
    if (!admin) throw new BadRequestException('Unknown admin');
    const s = await this.setting();
    const c = await this.client();
    if (!(await c.admin<RemoteRules>(admin.id, 'GET', 'settings')).enabled)
      throw new ConflictException({
        code: 'connect_closed',
        message: 'SampConnect is closed for everyone. Open it in SampConnect → Settings → Open or closed.',
      });
    if (!s.staffKeyEnc) {
      await c.admin(admin.id, 'PUT', `panels/${STAFF_PANEL}`, {
        name: 'Team',
        origins: [new URL(this.env.ADMIN_ORIGIN).origin],
        enabled: true,
        listing: 'join',
      });
      s.staffKeyEnc = await this.newKey(c, STAFF_PANEL, admin.id);
      await this.db
        .update(connectSettings)
        .set({ staffKeyEnc: s.staffKeyEnc })
        .where(eq(connectSettings.id, 'connect'));
    }
    const { outcomes } = await c.admin<{ outcomes: Outcome[] }>(admin.id, 'POST', 'people', {
      people: [this.staffPerson(admin.id, admin.displayName, true, host)],
    });
    if (outcomes[0]?.result === 'failed')
      throw new ConflictException(outcomes[0].error ?? 'No account could be made');
    await this.db.execute(
      sql`update connect_setting set staff = array_append(staff, ${admin.id}::uuid) where not (${admin.id}::uuid = any(staff))`,
    );
    return c.launch(this.crypto.decrypt(s.staffKeyEnc)!, admin.id);
  }
  private staffPerson(id: string, name: string, active: boolean, host: boolean) {
    return {
      personId: `staff-${id}`,
      displayName: name.replace(/@.*$/, '').trim().slice(0, 80) || 'Team',
      audience: 'adult',
      active,
      accounts: [{ panel: STAFF_PANEL, externalUserId: id }],
      host,
    };
  }
  private async closeStaff(c: ConnectClient, s: Setting) {
    if (!s.staff.length) return;
    const active = await this.db
      .select({ id: adminUsers.id })
      .from(adminUsers)
      .where(and(inArray(adminUsers.id, s.staff), eq(adminUsers.isActive, true)));
    const left = s.staff.filter((id) => !active.some((a) => a.id === id));
    if (!left.length) return;
    await c.admin(CONNECT_ACTOR, 'POST', 'people', {
      people: left.map((id) => this.staffPerson(id, 'Team', false, false)),
    });
    await this.db
      .update(connectSettings)
      .set({ staff: s.staff.filter((id) => !left.includes(id)) })
      .where(eq(connectSettings.id, 'connect'));
  }

  // ---- what the screens show -------------------------------------------------------------------------------------
  async overview(actor: string): Promise<ConnectOverview> {
    const s = await this.setting();
    const c = this.clientOf(s);
    const rows = await this.panelRows();
    const dataMode = this.modeOf(rows);
    let problem: string | null = null;
    const [remote, counts, door] = c
      ? await Promise.all([
          c.admin<RemoteRules>(actor, 'GET', 'settings'),
          c.admin<{ byState: Record<ConnectAccountState, number> }>(actor, 'GET', 'counts'),
          c.admin<{ knocks: Knock[] }>(actor, 'GET', 'knocks').then(
            (r) => r.knocks.length,
            () => 0,
          ),
        ]).catch((e) => {
          problem = messageOf(e);
          return [null, null, 0] as const;
        })
      : ([null, null, 0] as const);
    const n = async (q: ReturnType<typeof sql>) => {
      const { rows: r } = await this.db.execute<{ k: string; n: number }>(q);
      return new Map(r.map((x) => [x.k, Number(x.n)]));
    };
    const [sync, states, facts, byPanel, bySegment, answers, runs, segments] = await Promise.all([
      n(
        sql`select sync as k, count(*)::int as n from connect_account where data_mode = ${dataMode} group by 1`,
      ),
      n(
        sql`select coalesce(state, '') as k, count(*)::int as n from connect_account where data_mode = ${dataMode} group by 1`,
      ),
      n(sql`select 'provisioned' as k, count(*) filter (where sent_hash is not null and active)::int as n from connect_account where data_mode = ${dataMode}
        union all select 'eligible', count(*) filter (where active)::int from connect_account where data_mode = ${dataMode}
        union all select 'matched', count(*) filter (where active and sent_hash is not null and
          (select count(distinct a->>'panel') from jsonb_array_elements(accounts) a) > 1)::int from connect_account where data_mode = ${dataMode}
        union all select 'duplicates', count(*)::int from identity_match_candidate where data_mode = ${dataMode} and status = 'pending'`),
      n(sql`select a->>'panel' as k, count(distinct person_id)::int as n from connect_account, jsonb_array_elements(accounts) a
        where data_mode = ${dataMode} and active and sent_hash is not null group by 1`),
      n(
        sql`select x as k, count(*)::int as n from connect_account, unnest(segments) x where data_mode = ${dataMode} and active group by 1`,
      ),
      this.db.execute<{ panel: string; noticed: number; out: number; yes: number }>(sql`
        select panel, count(notice_at)::int as noticed, count(opted_out_at)::int as out, count(guardian_consent_at)::int as yes
        from connect_answer group by 1`),
      this.db.select().from(connectRuns).orderBy(desc(connectRuns.startedAt)).limit(10),
      this.segments(),
    ]);
    const answer = new Map(answers.rows.map((a) => [a.panel, a]));
    return {
      connection: {
        baseUrl: s.baseUrl,
        keySet: Boolean(s.keyEnc),
        nameStyle: s.nameStyle === 'full' ? 'full' : 'initial',
        reachable: Boolean(remote),
        problem,
      },
      dataMode,
      auto: s.auto,
      atDoor: door,
      eligible: facts.get('eligible') ?? 0,
      provisioned: facts.get('provisioned') ?? 0,
      matched: facts.get('matched') ?? 0,
      duplicates: facts.get('duplicates') ?? 0,
      pending: sync.get('pending') ?? 0,
      held: sync.get('held') ?? 0,
      failed: sync.get('failed') ?? 0,
      states: Object.fromEntries(
        (['listed', 'waiting', 'left', 'teen', 'guardian', 'suspended', 'off'] as const).map((k) => [
          k,
          counts?.byState[k] ?? states.get(k) ?? 0,
        ]),
      ) as Record<ConnectAccountState, number>,
      panels: rows.map((p): ConnectPanelView => {
        const info = this.directory.all().find((x) => x.code === p.panel)!;
        const a = answer.get(p.panel);
        return {
          panel: p.panel,
          name: info.name,
          sensitive: info.sensitive,
          supported: this.supported(p.panel),
          enabled: p.enabled,
          listing: p.listing === 'join' ? 'join' : 'notice',
          origins: p.origins,
          notice: { title: p.noticeTitle, message: p.noticeMessage },
          guardianMails: p.guardianMails,
          privacyPageUpdated: p.privacyPageUpdated,
          keySet: Boolean(p.keyEnc),
          people: byPanel.get(p.panel) ?? 0,
          noticed: a?.noticed ?? 0,
          optedOut: a?.out ?? 0,
          guardianYes: a?.yes ?? 0,
          readAt: p.readAt?.toISOString() ?? null,
          problem: p.problem,
        };
      }),
      segments: segments.map((x) => ({
        key: x.key,
        label: x.label,
        minors: x.minors,
        enabled: x.enabled,
        sectionsOff: x.sectionsOff as ConnectSection[],
        people: bySegment.get(x.key) ?? 0,
      })),
      rules: remote ? rulesOf(remote) : null,
      runs: runs.map((r): ConnectRunView => ({
        id: r.id,
        kind: r.kind as ConnectRunView['kind'],
        status: r.status as ConnectRunView['status'],
        counts: { ...emptyCounts(), ...r.counts },
        error: r.error,
        startedAt: r.startedAt.toISOString(),
        finishedAt: r.finishedAt?.toISOString() ?? null,
        startedBy: r.startedBy,
      })),
    };
  }

  async people(q: ConnectPeopleQuery): Promise<ConnectPeoplePage> {
    const dataMode = this.modeOf(await this.panelRows());
    const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(q.q);
    const where = and(
      eq(connectAccounts.dataMode, dataMode),
      q.show === 'all'
        ? undefined
        : ['failed', 'held', 'pending'].includes(q.show)
          ? eq(connectAccounts.sync, q.show)
          : eq(connectAccounts.state, q.show),
      !q.q
        ? undefined
        : uuid
          ? eq(connectAccounts.personId, q.q)
          : sql`${connectAccounts.accounts} @> ${JSON.stringify([{ memberId: q.q }])}::jsonb`,
    );
    const [total, items] = await Promise.all([
      this.db.$count(connectAccounts, where),
      this.db
        .select()
        .from(connectAccounts)
        .where(where)
        .orderBy(desc(connectAccounts.createdAt), connectAccounts.personId)
        .limit(PEOPLE_PAGE)
        .offset((q.page - 1) * PEOPLE_PAGE),
    ]);
    return {
      total,
      page: q.page,
      pageSize: PEOPLE_PAGE,
      items: items.map((r): ConnectPersonRow => ({
        personId: r.personId,
        audience: r.audience === 'teen' ? 'teen' : 'adult',
        sync: r.sync as ConnectPersonRow['sync'],
        state: r.state as ConnectAccountState | null,
        accounts: r.accounts,
        segments: r.segments,
        problem: r.problem,
        attempts: r.attempts,
        syncedAt: r.syncedAt?.toISOString() ?? null,
      })),
    };
  }

  /** Suspends or restores a person at SampConnect; the state shown here follows its answer. */
  async setSuspended(personId: string, reason: string | null, actor: string) {
    const c = await this.client();
    const r = await c.admin<{ state: ConnectAccountState }>(
      actor,
      'POST',
      `people/${personId}/${reason === null ? 'restore' : 'suspend'}`,
      reason === null ? undefined : { reason },
    );
    await this.db
      .update(connectAccounts)
      .set({ state: r.state })
      .where(sql`${connectAccounts.personId}::text = ${personId}`);
    return r;
  }

  // ---- the support chat (docs of SampConnect: panel-network.md → Support chat) ------------------------------------
  /** SampConnect's name of each panel the admin works in now, with MADP's own. */
  supportPanels(brand: BrandSelection): Map<string, PanelCode> {
    const all = this.directory.all().map((p) => p.code);
    return new Map(all.filter((c) => brand === 'all' || c === brand).map((c) => [connectPanelId(c), c]));
  }

  private supportChat({ externalUserId, ...c }: RemoteSupportChat): ConnectSupportChat {
    const { chatId, displayName, audience, state, waiting, unread, last } = c;
    const panel = this.supportPanels('all').get(c.panel) ?? c.panel;
    return { chatId, panel, memberId: externalUserId, displayName, audience, state, waiting, unread, last };
  }

  async supportList(
    actor: string,
    brand: BrandSelection,
    q: ConnectSupportList,
  ): Promise<ConnectSupportPage> {
    const query = new URLSearchParams({
      state: q.state,
      page: String(q.page),
      panels: [...this.supportPanels(brand).keys()].join(','),
      ...(q.q ? { q: q.q } : {}),
    });
    const r = await (
      await this.client()
    ).admin<Omit<ConnectSupportPage, 'items'> & { items: RemoteSupportChat[] }>(
      actor,
      'GET',
      `support?${query}`,
    );
    return { ...r, items: r.items.map((c) => this.supportChat(c)) };
  }

  /** Opening a chat marks it read for the team. */
  async supportThread(actor: string, id: string, before?: string): Promise<ConnectSupportThread> {
    const r = await (
      await this.client()
    ).admin<RemoteSupportChat & Pick<ConnectSupportThread, 'messages' | 'before' | 'seenAt'>>(
      actor,
      'GET',
      `support/${encodeURIComponent(id)}${before ? `?before=${encodeURIComponent(before)}` : ''}`,
    );
    const ids = [...new Set(r.messages.flatMap((m) => m.by ?? []))].filter((x) => /^[0-9a-f-]{36}$/i.test(x));
    const names = new Map(
      ids.length
        ? (
            await this.db
              .select({ id: adminUsers.id, name: adminUsers.displayName })
              .from(adminUsers)
              .where(inArray(adminUsers.id, ids))
          ).map((a) => [a.id, a.name])
        : [],
    );
    return {
      ...this.supportChat(r),
      messages: r.messages.map((m) => ({ ...m, by: m.by ? (names.get(m.by) ?? 'Team') : null })),
      before: r.before,
      seenAt: r.seenAt,
    };
  }

  async supportReply(actor: string, id: string, body: ConnectSupportReply) {
    await (await this.client()).admin(actor, 'POST', `support/${encodeURIComponent(id)}/messages`, body);
  }

  async supportState(actor: string, id: string, state: 'open' | 'closed') {
    await (await this.client()).admin(actor, 'PATCH', `support/${encodeURIComponent(id)}`, { state });
  }

  async supportFile(actor: string, id: string, file: string) {
    const f = await (await this.client()).supportFile(actor, id, file);
    if (!f) throw new NotFoundException('This file is not available');
    return f;
  }

  // ---- official content, moderation, log -------------------------------------------------------------------------
  private async codes() {
    const list = await this.segments();
    const code = new Map(list.map((x) => [x.key, `g${x.no}`]));
    const key = new Map(list.map((x) => [`g${x.no}`, x.key]));
    return {
      toCodes: (segments: string[]) =>
        segments.map((s) => {
          const c = code.get(s);
          if (!c) throw new BadRequestException(`Unknown segment ${s}`);
          return c;
        }),
      toKeys: (groups: string[]) => groups.map((g) => key.get(g) ?? g),
    };
  }
  private async mediaUrl() {
    const base = (await this.setting()).baseUrl;
    return (url: string) => `${base}/api${url}`;
  }
  private async postView(p: RemotePost): Promise<ConnectPostView> {
    const [{ toKeys }, at] = await Promise.all([this.codes(), this.mediaUrl()]);
    const { groups, ...audience } = p.audience;
    return {
      ...p,
      media: p.media.map((m) => ({ ...m, url: at(m.url) })),
      audience: { ...audience, segments: toKeys(groups) },
    };
  }

  async posts(actor: string, place: string, before?: string) {
    const c = await this.client();
    const q = new URLSearchParams({ place, ...(before ? { before } : {}) });
    const r = await c.admin<{ items: RemotePost[]; next: string | null }>(actor, 'GET', `posts?${q}`);
    return { items: await Promise.all(r.items.map((p) => this.postView(p))), next: r.next };
  }
  async createPost(actor: string, { audience, ...body }: ConnectPostCreate) {
    const c = await this.client();
    const { segments, ...who } = audience;
    const groups = (await this.codes()).toCodes(segments);
    return this.postView(
      await c.admin<RemotePost>(actor, 'POST', 'posts', { ...body, audience: { ...who, groups } }),
    );
  }
  async updatePost(actor: string, id: string, { audience, ...body }: ConnectPostUpdate) {
    const c = await this.client();
    let who: object = {};
    if (audience) {
      const { segments, ...rest } = audience;
      who = { audience: { ...rest, groups: (await this.codes()).toCodes(segments) } };
    }
    return this.postView(await c.admin<RemotePost>(actor, 'PATCH', `posts/${id}`, { ...body, ...who }));
  }
  async addMedia(actor: string, bytes: Buffer) {
    const r = await (
      await this.client()
    ).admin<{ mediaId: string; url: string }>(actor, 'POST', 'media', bytes);
    return { mediaId: r.mediaId, url: (await this.mediaUrl())(r.url) };
  }

  /** Official content behind an address nobody can guess; only pictures and MP4 videos are passed on. */
  async openMedia(key: string) {
    const r = await (await this.client()).media(key);
    if (!r || !/^(image\/(png|jpeg|webp)|video\/mp4)$/.test(r.type)) throw new NotFoundException();
    return r;
  }

  private async communityView({ groups, ...c }: RemoteCommunity): Promise<ConnectCommunityView> {
    return { ...c, segments: (await this.codes()).toKeys(groups) };
  }
  async communities(actor: string) {
    const list = await (await this.client()).admin<RemoteCommunity[]>(actor, 'GET', 'communities');
    return Promise.all(list.map((x) => this.communityView(x)));
  }
  async saveCommunity(actor: string, id: string | null, { segments, ...body }: ConnectCommunitySave) {
    const c = await this.client();
    const groups = (await this.codes()).toCodes(segments);
    return this.communityView(
      await c.admin<RemoteCommunity>(actor, id ? 'PUT' : 'POST', id ? `communities/${id}` : 'communities', {
        ...body,
        groups,
      }),
    );
  }

  async reports(actor: string, status: string) {
    return (await this.client()).admin<ConnectReportQueue>(actor, 'GET', `reports?status=${status}`);
  }
  async actOnReport(actor: string, id: string, body: { action: string; note: string }) {
    return (await this.client()).admin<{ ok: true }>(
      actor,
      'POST',
      `reports/${encodeURIComponent(id)}/action`,
      body,
    );
  }
  /** The log on SampConnect's side, with the names of MADP's admins. */
  async auditLog(actor: string, before?: string): Promise<ConnectAuditPage> {
    const r = await (
      await this.client()
    ).admin<ConnectAuditPage>(actor, 'GET', `audit${before ? `?before=${encodeURIComponent(before)}` : ''}`);
    const names = await this.names(r.items.map((x) => x.by));
    return { ...r, items: r.items.map((x) => ({ ...x, by: names.get(x.by ?? '') ?? x.by })) };
  }
  /** SampConnect knows MADP's admins by id only; their names are put back here. */
  async names(by: readonly (string | null | undefined)[]): Promise<Map<string, string>> {
    const ids = [...new Set(by.flatMap((x) => /^madp:([0-9a-f-]{36})$/.exec(x ?? '')?.[1] ?? []))];
    const names = new Map(
      ids.length
        ? (
            await this.db
              .select({ id: adminUsers.id, name: adminUsers.displayName })
              .from(adminUsers)
              .where(inArray(adminUsers.id, ids))
          ).map((a) => [`madp:${a.id}`, a.name])
        : [],
    );
    return names.set(`madp:${CONNECT_ACTOR}`, 'MADP, by itself');
  }
  async analytics(actor: string) {
    return (await this.client()).admin<ConnectAnalytics>(actor, 'GET', 'analytics');
  }
}

function rulesOf(r: RemoteRules): ConnectRules {
  return {
    enabled: r.enabled,
    sectionsOff: r.sectionsOff,
    teenSections: r.teenSections,
    connectionRequests: r.connectionRequests,
    messaging: r.messaging,
    attachments: r.attachments,
    maxFileBytes: r.maxFileBytes,
    noticeDays: r.noticeDays,
  };
}
