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
  CONNECT_ACCESS_DEFAULT,
  CONNECT_ACCOUNT_STATES,
  accessRulesInOrder,
  type ConnectAccess,
  type ConnectCountryChecks,
  CONNECT_GAME_SECTIONS,
  CONNECT_SECTIONS,
  PanelConnectMembers,
  readConnectCode,
  type BrandSelection,
  type ConnectAccountState,
  type ConnectAnalytics,
  type ConnectAuditPage,
  type ConnectConnectionSave,
  type ConnectGrievance,
  type ConnectGrievanceAnswer,
  type ConnectGrievanceList,
  type ConnectGrievancePage,
  readConnectNotifications,
  type ConnectNotificationRules,
  type ConnectNotificationsView,
  type ConnectOverview,
  type ConnectJob,
  ConnectJobSettings,
  type ConnectJobCompaniesPage,
  type ConnectJobCompaniesQuery,
  type ConnectJobCompany,
  type ConnectJobsPage,
  type ConnectJobsQuery,
  type ConnectProfileOptions,
  type ConnectTitleCheck,
  type ConnectPanelSave,
  type ConnectPanelView,
  type ConnectPeoplePage,
  type ConnectPeopleQuery,
  type ConnectPersonRow,
  type ConnectReportQueue,
  type ConnectRules,
  type ConnectRunView,
  type ConnectGamesSave,
  type ConnectLive,
  type ConnectLiveSave,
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
import { Mongo } from '../mongo/mongo.js';
import { SyncScheduler } from '../ingestion/sync-scheduler.js';
import {
  adminUsers,
  audienceSegments,
  brandSettings,
  connectAccounts,
  connectAnswers,
  connectBasics,
  connectDoors,
  connectPanels,
  connectRuns,
  connectSegments,
  connectSettings,
  segmentRules,
  sourceIdentities,
} from '../db/schema.js';
import { PanelAdminService } from '../panel-admin/panel-admin.service.js';
import { PanelDirectory } from '../panels/panel-directory.js';
import { readBasics } from './connect-basics.js';
import { ConnectClient } from './connect-client.js';
import { connectPanelId, readPeople, type ConnectPerson, type ConnectScope } from './connect-people.js';

const TICK_MS = 5 * 60_000;
/** How long SampConnect's key for comparing e-mails is used before it is asked again. */
const SALT_MS = 60 * 60_000;
/** Panels from this contract version on know countries, rules and single members themselves. */
const ACCESS_CONTRACT = '1.21.0';
/** The first panel build that tells members about new surveys and profiles (`news`). */
const NEWS_CONTRACT = '1.22.0';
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
/** Members whose basic information is compared with the panels' in one round. */
const BASICS_ROUND = 500;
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
    'SampConnect is a new place in your dashboard to meet people, chat with those you accept, play games and learn something new. Everyone on SampConnect, also people from outside this site, can see your name, photo and city. Your e-mail, phone and answers stay with you unless you open them yourself, and your rewards are never shown. You can say no now, or leave at any time.',
};
const JOIN_NOTICE = {
  title: 'New: SampConnect, if you like',
  message:
    'SampConnect is a new place in your dashboard to meet people, chat with those you accept, play games and learn something new. Nobody sees you there unless you press Join. Then everyone on SampConnect, also people from outside this site, can see your name, photo and city. Which site you come from, your answers and your health information are never shown.',
};

type Setting = typeof connectSettings.$inferSelect;
type PanelRow = typeof connectPanels.$inferSelect;
/** Somebody who opened SampConnect on their panel and could not come in. */
interface Knock {
  panel: string;
  externalUserId: string;
  state: string;
  at: string;
}
interface Outcome {
  personId: string | null;
  result: 'created' | 'updated' | 'unchanged' | 'failed';
  state: ConnectAccountState | null;
  error: string | null;
}
type RemoteGrievance = Omit<ConnectGrievance, 'memberId'> & { externalUserId: string };
type RemoteReport = Omit<ConnectReportQueue['reports'][number], 'media'> & {
  media?: { url: string; mimeType: string } | null;
};
/** What the panels are told of the rules: never the boards. */
type PanelRules = Omit<ConnectRules, 'rankingsOff'>;
type RemoteRules = PanelRules & {
  /** Missing from a SampConnect that has no rankings yet. */
  rankingsOff?: ConnectRules['rankingsOff'];
  sectionsOffFor: Record<string, ConnectSection[]>;
  /** Missing from a SampConnect that has no LIVE NOW yet. */
  liveVisibility?: ConnectLive['visibility'];
  liveAwayMinutes?: number;
  requestsPerHour?: number;
  /** Missing from a SampConnect that has no rules for notifications yet. */
  notifications?: Parameters<typeof readConnectNotifications>[0];
};

export const messageOf = (e: unknown) => {
  const r = e instanceof HttpException ? e.getResponse() : null;
  const m = r && typeof r === 'object' ? (r as { message?: unknown }).message : null;
  return String(m ?? (e instanceof Error ? e.message : e)).slice(0, 300);
};
/** SampConnect's own “not found” names the thing; an address it does not know has none. */
export const isUnknownRoute = (e: unknown) =>
  e instanceof NotFoundException || codeOf(e) === 'connect_address';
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
  private basicsUnknownUntil = 0;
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
    private readonly mongo: Mongo,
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
      this.locked(async () => {
        await this.answerDoor();
        await this.sendWantedBasics();
      }, DOOR_LOCK_KEY)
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
        message: 'SampConnect is not connected yet. Paste its code in SampConnect → Settings & log.',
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
            newsAdults: false,
            newsTeens: false,
            shutHash: '',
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

  private async scope(s: Setting, c?: ConnectClient): Promise<ConnectScope> {
    const dataMode = await this.dataMode();
    const segments = await this.segments();
    return {
      dataMode,
      segments: new Map(segments.map((x) => [x.key, `g${x.no}`])),
      minors: new Set(segments.filter((x) => x.minors).map((x) => x.key)),
      access: await this.access(),
      exceptions: await this.exceptions(dataMode),
      nameStyle: s.nameStyle === 'full' ? 'full' : 'initial',
      doors: await this.doors(dataMode),
      emailSalt: c ? await this.emailSalt(c) : null,
    };
  }
  /** SampConnect makes this key once. Asked again now and then, because the connection can be changed. */
  private salt = { at: 0, of: '', value: null as string | null };
  private async emailSalt(c: ConnectClient): Promise<string | null> {
    if (this.salt.of !== c.address || Date.now() - this.salt.at > SALT_MS) {
      const value = await c.admin<{ salt: string }>(CONNECT_ACTOR, 'GET', 'email-salt').then(
        (r) => r.salt || null,
        (e) => {
          if (isUnknownRoute(e)) return null;
          throw e;
        },
      );
      this.salt = { at: Date.now(), of: c.address, value };
    }
    return this.salt.value;
  }

  // ---- one panel opens it ----------------------------------------------------------------------------------------
  /** What admins picked, by panel account. */
  async doors(dataMode: DataMode): Promise<Map<string, number>> {
    const rows = await this.db.select().from(connectDoors).where(eq(connectDoors.dataMode, dataMode));
    return new Map(rows.map((r) => [r.sourceIdentityId, r.chosenAt.getTime()]));
  }
  /** Members, by panel, who open SampConnect from another panel of theirs. */
  private async shut(): Promise<Map<string, string[]>> {
    const scope = await this.scope(await this.setting());
    const out = new Map<string, string[]>();
    for (let after = '00000000-0000-0000-0000-000000000000'; ;) {
      const { rows } = await this.db.execute<{ id: string }>(sql`
        select master_person_id as id from source_identity
        where data_mode = ${scope.dataMode} and source_active and master_person_id > ${after}::uuid
        group by 1 having count(*) > 1 order by 1 limit ${BATCH}`);
      if (!rows.length) break;
      const ids = rows.map((r) => r.id);
      const { people } = await readPeople(this.database, this.crypto, scope, { ids }, ids.length);
      for (const x of people.flatMap((p) => p.shut))
        out.set(x.panel, [...(out.get(x.panel) ?? []), x.memberId]);
      after = ids.at(-1)!;
    }
    for (const ids of out.values()) ids.sort();
    return out;
  }
  private shutHash = (ids: string[] = []) =>
    ids.length ? this.crypto.valueHash('connect-shut', ids.join('\n'))! : '';
  /** Tells a panel when other members of it open SampConnect elsewhere now. */
  private async syncDoors(c: ConnectClient) {
    const rows = await this.db.select().from(connectPanels).where(eq(connectPanels.enabled, true));
    if (rows.length < 2 && !rows.some((r) => r.shutHash)) return;
    const shut = await this.shut();
    const stale = rows.filter((r) => r.shutHash !== this.shutHash(shut.get(r.panel)));
    if (!stale.length) return;
    const rules = await c.admin<RemoteRules>(CONNECT_ACTOR, 'GET', 'settings');
    for (const { panel } of stale) await this.push(panel, CONNECT_ACTOR, rules, shut);
  }
  /** For these people: which account opens it now. */
  async doorsOf(ids: string[]): Promise<Map<string, ConnectPerson>> {
    if (!ids.length) return new Map();
    const scope = await this.scope(await this.setting());
    const { people } = await readPeople(this.database, this.crypto, scope, { ids }, ids.length);
    return new Map(people.map((p) => [p.personId, p]));
  }
  /** Sends these people now, for example after two of them became one. */
  async sendNow(ids: string[], actor: string) {
    const c = await this.client();
    const scope = await this.scope(await this.setting(), c);
    const { people } = await readPeople(this.database, this.crypto, scope, { ids }, ids.length);
    const counts = emptyCounts();
    if (people.length) await this.sendBatch(c, actor, scope, people, false, true, counts);
    return counts;
  }

  // ---- who may use it ----------------------------------------------------------------------------------------------
  async dataMode(): Promise<DataMode> {
    return this.modeOf(await this.panelRows());
  }
  /** The access settings as they are live: one place for the accounts, the panels and the counts. */
  async access(): Promise<ConnectAccess> {
    const [s, rows, segments] = [await this.setting(), await this.panelRows(), await this.segments()];
    const mode = this.modeOf(rows);
    return {
      ...CONNECT_ACCESS_DEFAULT,
      ...s.access,
      panelsOff: rows
        .filter((p) => !p.enabled || this.registry.get(p.panel).dataMode !== mode)
        .map((p) => p.panel)
        .sort(),
      segmentsOff: segments
        .filter((x) => !x.enabled && !x.minors)
        .map((x) => x.key)
        .sort(),
    };
  }
  /** Always in or always out, by today's person: an exception follows its member through merges, and "out" wins. */
  async exceptions(dataMode: DataMode): Promise<Map<string, boolean>> {
    const { rows } = await this.db.execute<{ id: string; allow: boolean }>(sql`
      with recursive x(id, allow) as (
        select person_id, allow from connect_access_exception where data_mode = ${dataMode}
        union
        select e.to_person_id, x.allow from x join master_person p on p.id = x.id and p.status = 'merged'
          join identity_link_event e on e.from_person_id = x.id and e.action = 'merge'
      )
      select id, bool_and(allow) as allow from x where id is not null group by id`);
    return new Map(rows.map((r) => [r.id, r.allow]));
  }
  /** Everything the access screen needs to know about panels, types and people. */
  async accessFacts() {
    const [rows, segments] = [await this.panelRows(), await this.segments()];
    const c = this.clientOf(await this.setting());
    return {
      rows,
      segments: new Map(segments.map((x) => [x.key, `g${x.no}`])),
      minors: new Set(segments.filter((x) => x.minors).map((x) => x.key)),
      name: (panel: PanelCode) => this.directory.all().find((x) => x.code === panel)?.name ?? panel,
      supported: (panel: PanelCode) => this.supported(panel, ACCESS_CONTRACT),
      connected: Boolean(c),
      open: c
        ? await c.admin<RemoteRules>(CONNECT_ACTOR, 'GET', 'settings').then(
            (r) => r.enabled,
            () => null,
          )
        : null,
    };
  }
  /** Puts the access settings live: the panels' menus first, then the accounts of the people it changes. */
  async applyAccess(to: ConnectAccess, actor: string): Promise<Record<string, string | null>> {
    const rows = await this.panelRows();
    const on = (p: PanelRow) => !to.panelsOff.includes(p.panel);
    const off = (await this.access()).panelsOff;
    const changed = rows.filter((p) => off.includes(p.panel) === on(p));
    if (changed.length) await this.client();
    for (const p of changed.filter(on)) {
      const why = this.cantSwitchOn(p);
      if (why) throw new ConflictException({ code: 'panel', message: `${p.panel.toUpperCase()}: ${why}` });
    }
    await this.db
      .update(connectSettings)
      .set({
        access: {
          countriesOff: to.countriesOff,
          noCountry: to.noCountry,
          rules: to.rules,
          teensOn: to.teensOn,
        },
      })
      .where(eq(connectSettings.id, 'connect'));
    const known = (await this.segments()).filter((x) => !x.minors).map((x) => x.key);
    for (const key of known)
      await this.db
        .update(connectSegments)
        .set({ enabled: !to.segmentsOff.includes(key), updatedBy: actor, updatedAt: new Date() })
        .where(
          and(eq(connectSegments.segment, key), eq(connectSegments.enabled, to.segmentsOff.includes(key))),
        );
    for (const p of changed)
      await this.savePanel(
        p.panel,
        {
          enabled: on(p),
          listing: p.listing === 'join' ? 'join' : 'notice',
          origins: p.origins,
          notice: { title: p.noticeTitle, message: p.noticeMessage },
          privacyPageUpdated: p.privacyPageUpdated,
          reason: 'Access settings applied',
        },
        actor,
      );
    return this.enforce(actor);
  }
  /** People SampConnect saw in another country than their profile says. Null from a build that does not look yet. */
  async countryChecks(actor: string, page: number) {
    const c = await this.client();
    return c
      .admin<Omit<ConnectCountryChecks, 'supported'>>(actor, 'GET', `country-checks?page=${page}`)
      .catch((e) => {
        if (isUnknownRoute(e)) return null;
        throw e;
      });
  }
  /** Why a panel can't be switched on from the access screen, in words. */
  cantSwitchOn(p: { panel: PanelCode; privacyPageUpdated: boolean; origins: string[] }): string | null {
    if (!this.supported(p.panel)) return 'its build does not know SampConnect yet';
    if (!p.privacyPageUpdated)
      return 'confirm in SampConnect → Members & access → Panels that its privacy page describes SampConnect';
    return p.origins.length ? null : 'its addresses are missing in SampConnect → Members & access → Panels';
  }
  /**
   * After a change of who may use it. The panels hide or show the menu at once; the accounts follow in the background.
   * With automatic accounts off nobody new gets one, but who may not use it any more is closed all the same.
   */
  async enforce(actor: string): Promise<Record<string, string | null>> {
    const c = this.clientOf(await this.setting());
    if (!c) return {};
    const rules = await c.admin<RemoteRules>(actor, 'GET', 'settings').catch(() => null);
    const told = rules ? await this.pushAll(actor, rules) : {};
    this.enforcing = this.enforcing.then(() => this.enforceAccounts()).catch(() => undefined);
    return told;
  }
  /** The accounts' part of the last change; tests wait for it. */
  enforcing: Promise<unknown> = Promise.resolve();
  private async enforceAccounts() {
    // a run that is going on may have read the old settings, so this waits for its own turn
    for (let i = 0; i < 40; i++) {
      const done = await this.locked(async () => {
        await this.provision('provision', null, undefined, !(await this.setting()).auto);
        return true;
      }).catch((e) => {
        this.log.warn(`access: ${messageOf(e)}`); // the next round of the worker does it
        return true;
      });
      if (done) return;
      await new Promise((r) => setTimeout(r, 15_000).unref?.());
    }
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
    if (patch.rankingsOff && !before.rankingsOff)
      throw new ConflictException({
        code: 'connect_version',
        message: 'This SampConnect has no rankings yet. Its new version has to be put live first.',
      });
    const after = await c.admin<RemoteRules>(actor, 'PATCH', 'settings', patch);
    // the panels show the menu entry only while SampConnect is open, and count the same notice days
    const told = await this.pushAll(actor, after);
    const keys = Object.keys(patch) as (keyof ConnectRules)[];
    const pick = (r: RemoteRules) => Object.fromEntries(keys.map((k) => [k, r[k]]));
    return { rules: rulesOf(after), before: pick(before), after: pick(after), panels: told };
  }

  /** The game sections and boards; what is off among the other sections stays off. */
  async saveGames(body: Omit<ConnectGamesSave, 'reason'>, actor: string) {
    const now = await (await this.client()).admin<RemoteRules>(actor, 'GET', 'settings');
    const others = known(now.sectionsOff).filter(
      (x) => !(CONNECT_GAME_SECTIONS as readonly string[]).includes(x),
    );
    return this.saveRules({ ...body, sectionsOff: [...others, ...body.sectionsOff] }, actor);
  }

  /** LIVE NOW only; every other section and rule stays as it is. Nothing of it goes to the panels. */
  async saveLive({ on, ...body }: Omit<ConnectLiveSave, 'reason'>, actor: string) {
    const c = await this.client();
    const now = await c.admin<RemoteRules>(actor, 'GET', 'settings');
    if (!liveOf(now))
      throw new ConflictException({
        code: 'connect_version',
        message: 'This SampConnect has no LIVE NOW yet. Its new version has to be put live first.',
      });
    const others = known(now.sectionsOff).filter((x) => x !== 'live-now');
    const after = await c.admin<RemoteRules>(actor, 'PATCH', 'settings', {
      sectionsOff: on ? others : [...others, 'live-now'],
      liveVisibility: body.visibility,
      liveAwayMinutes: body.awayMinutes,
      requestsPerHour: body.requestsPerHour,
    });
    const view = (r: RemoteRules) => ({ on: !r.sectionsOff.includes('live-now'), ...liveOf(r) });
    return { before: view(now), after: view(after) };
  }

  async notifications(actor: string): Promise<ConnectNotificationsView> {
    const { notifications } = await (await this.client()).admin<RemoteRules>(actor, 'GET', 'settings');
    return { supported: !!notifications, rules: readConnectNotifications(notifications) };
  }

  /** What members are told, and what makes a sound. The panels need not know: SampConnect decides it. */
  async saveNotifications(rules: ConnectNotificationRules, actor: string) {
    const c = await this.client();
    const before = await this.notifications(actor);
    if (!before.supported)
      throw new ConflictException({
        code: 'connect_version',
        message:
          'This SampConnect has no rules for notifications yet. Its new version has to be put live first.',
      });
    const { notifications } = await c.admin<RemoteRules>(actor, 'PATCH', 'settings', {
      notifications: rules,
    });
    return { before: before.rules, after: readConnectNotifications(notifications) };
  }

  async saveSegment(key: string, body: ConnectSegmentSave, actor: string) {
    const c = await this.client();
    // a teen's sections are the same few for everyone (SampConnect: TEEN_CONNECT_SECTIONS)
    const all = (await this.segments()).filter((x) => !x.minors);
    const seg = all.find((x) => x.key === key);
    if (!seg) throw new BadRequestException('Unknown segment');
    await this.db
      .update(connectSegments)
      .set({ sectionsOff: body.sectionsOff, updatedBy: actor, updatedAt: new Date() })
      .where(eq(connectSegments.segment, key));
    const now = await this.segments();
    const rules = await c.admin<RemoteRules>(actor, 'PATCH', 'settings', {
      sectionsOffFor: Object.fromEntries(
        now.filter((x) => x.sectionsOff.length).map((x) => [`g${x.no}`, known(x.sectionsOff)]),
      ),
    });
    const told = await this.pushAll(actor, rules);
    return {
      before: { sectionsOff: seg.sectionsOff },
      after: { sectionsOff: body.sectionsOff },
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
    const news = body.news ?? { adults: cur.newsAdults, teens: cur.newsTeens };
    const needs = news.adults || news.teens ? NEWS_CONTRACT : undefined;
    const checked =
      this.panel.configured(panel) && !this.supported(panel, needs)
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
      privacyPageUpdated: body.privacyPageUpdated,
      newsAdults: news.adults,
      newsTeens: news.teens,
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
      privacyPageUpdated: p.privacyPageUpdated,
      newsAdults: p.newsAdults,
      newsTeens: p.newsTeens,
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

  private supported(panel: PanelCode, since = '1.20.0') {
    const { capabilities, version } = this.registry.contract(panel);
    return (
      this.panel.configured(panel) &&
      capabilities.includes('admin.connect') &&
      (version ?? '').localeCompare(since, 'en', { numeric: true }) >= 0
    );
  }

  private async pushAll(actor: string, rules: PanelRules) {
    const rows = await this.db.select({ panel: connectPanels.panel }).from(connectPanels);
    const out: Record<string, string | null> = {};
    const shut = await this.shut();
    for (const { panel } of rows) out[panel] = await this.push(panel, actor, rules, shut);
    return out;
  }

  /**
   * Who may use it, in the panel's own words: its category values instead of MADP's member types, and only the rules
   * that are about this panel. The panel decides from it for each member, also for one who signed up a minute ago.
   */
  private async panelAccess(panel: PanelCode, elsewhere: string[]) {
    const a = await this.access();
    const rules = await this.db
      .select({ value: segmentRules.sourceValue, segment: segmentRules.segment, minor: segmentRules.minor })
      .from(segmentRules)
      .where(and(eq(segmentRules.panel, panel), eq(segmentRules.status, 'active')));
    const known = new Map((await this.segments()).map((x) => [x.key, x.minors]));
    const values = new Map<string, string[]>();
    for (const r of rules) values.set(r.value, [...(values.get(r.value) ?? []), r.segment]);
    // a value MADP has no type for is not for SampConnect
    for (const r of rules) if (!known.has(r.segment)) values.delete(r.value);
    const teen = new Set(rules.filter((r) => r.minor || known.get(r.segment)).map((r) => r.value));
    // a value for teens counts only as that, never as the type for adults it also belongs to, and only for a build that
    // knows teens are off unless they are named
    const teens = this.supported(panel, ACCESS_CONTRACT);
    for (const v of teen) {
      const minors = teens ? (values.get(v) ?? []).filter((x) => known.get(x)) : [];
      if (minors.length) values.set(v, minors);
      else values.delete(v);
    }
    const named = a.rules.filter((r) => r.allow && (!r.panels.length || r.panels.includes(panel)));
    const mayHave = (v: string, segments: string[]) =>
      !teen.has(v) ||
      segments.some((x) => a.teensOn.includes(x) || named.some((r) => r.segments.includes(x)));
    const of = (keep: (segments: string[], value: string) => boolean) =>
      [...values].flatMap(([v, x]) => (mayHave(v, x) && keep(x, v) ? [v] : [])).sort();
    const { rows } = await this.db.execute<{ id: string; allow: boolean }>(sql`
      select s.source_member_id as id, x.allow from (values ${sql.join(
        [...(await this.exceptions(await this.dataMode()))]
          .map(([id, allow]) => sql`(${id}::uuid, ${allow}::boolean)`)
          .concat(sql`(null::uuid, false)`),
        sql`, `,
      )}) x(person, allow) join source_identity s on s.master_person_id = x.person and s.panel = ${panel}
      order by s.source_member_id limit 20000`);
    const shut = new Set(elsewhere);
    const off = [...new Set([...rows.filter((r) => !r.allow).map((r) => r.id), ...shut])].slice(0, 20_000);
    return {
      categories: of((s, v) =>
        teen.has(v) ? s.every((x) => a.teensOn.includes(x)) : !s.some((x) => a.segmentsOff.includes(x)),
      ),
      // the parent's yes comes first, and the panel asks for it when the teen presses the button
      guardianMails: of((_, v) => teen.has(v)).length > 0,
      access: {
        types: of(() => true),
        countriesOff: a.countriesOff,
        noCountry: a.noCountry,
        rules: accessRulesInOrder(a.rules)
          .filter((r) => !r.panels.length || r.panels.includes(panel))
          .map((r) => ({
            allow: r.allow,
            countries: r.countries,
            categories: r.segments.length ? of((s) => s.some((x) => r.segments.includes(x))) : null,
          }))
          // a rule about types this panel doesn't have fits nobody here
          .filter((r) => r.categories === null || r.categories.length)
          .map((r) => ({ ...r, categories: r.categories ?? [] })),
        members: {
          on: rows.filter((r) => r.allow && !shut.has(r.id)).map((r) => r.id),
          // SampConnect refuses these too, so a panel that has not heard yet opens nothing
          off,
        },
      },
    };
  }

  /** Tells the panel's backend what to show. Its problem is kept and shown, and the worker tries again. */
  private async push(
    panel: PanelCode,
    actor: string,
    rules: PanelRules,
    known?: Map<string, string[]>,
  ): Promise<string | null> {
    const [row] = await this.db.select().from(connectPanels).where(eq(connectPanels.panel, panel));
    const s = await this.setting();
    let problem: string | null = null;
    if (!row) return null;
    let shutHash = row.shutHash;
    try {
      if (!this.supported(panel))
        problem = 'The panel’s build does not know SampConnect yet (Panel API Contract 1.20.0)';
      else {
        const shut = (known ?? (await this.shut())).get(panel) ?? [];
        const { categories, access, guardianMails } = await this.panelAccess(panel, shut);
        await this.panel.call(panel, actor, 'PUT', R.connectSettings, undefined, {
          live: row.enabled && rules.enabled,
          url: s.baseUrl,
          key: this.crypto.decrypt(row.keyEnc),
          listing: row.listing,
          noticeDays: rules.noticeDays,
          notice: { title: row.noticeTitle, message: row.noticeMessage },
          categories,
          access,
          guardianMails,
          // an older build refuses or drops what it does not know, so it is told nothing
          ...(this.supported(panel, NEWS_CONTRACT)
            ? { news: { adults: row.newsAdults, teens: row.newsTeens } }
            : {}),
          reason: 'Set in MADP',
        });
        shutHash = this.shutHash(shut);
        if ((row.newsAdults || row.newsTeens) && !this.supported(panel, NEWS_CONTRACT))
          problem =
            'The panel’s build can’t tell members about new surveys and profiles yet (Panel API Contract 1.22.0). Update it, then press Check contract on Panel connections';
      }
    } catch (e) {
      problem = messageOf(e);
    }
    await this.db.update(connectPanels).set({ problem, shutHash }).where(eq(connectPanels.panel, panel));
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
    await this.syncDoors(c);
    if (!s.auto) return null;
    const counts = await this.provision('provision', null);
    await this.refreshBasics();
    return counts;
  }

  // ---- basic information ------------------------------------------------------------------------------------------
  /**
   * Members who just agreed to SampConnect's terms find their basic profile filled in. SampConnect asks for them by
   * name and nobody else's is sent; there each line is seen by the member only, until they open it themselves; the career of business and
   * healthcare professionals is open from the start (connect-basics.ts).
   */
  async sendWantedBasics(now = Date.now()): Promise<number | null> {
    const s = await this.setting();
    const c = this.clientOf(s);
    if (!c || !s.auto || now < this.basicsUnknownUntil) return null;
    try {
      const { personIds } = await c.admin<{ personIds: string[] }>(CONNECT_ACTOR, 'GET', 'basics/wanted');
      return personIds.length ? await this.sendBasics(c, s, personIds, true) : 0;
    } catch (e) {
      this.basicsUnknownUntil = now + (isUnknownRoute(e) ? DOOR_UNKNOWN_MS : 60_000);
      if (isUnknownRoute(e)) return null;
      throw e;
    }
  }

  /** What changed on a panel since: those looked at longest ago first, some of them every round. */
  async refreshBasics(limit = BASICS_ROUND): Promise<number> {
    const s = await this.setting();
    const c = this.clientOf(s);
    if (!c) return 0;
    const { dataMode } = await this.scope(s);
    const due = await this.db
      .select({ id: connectBasics.personId })
      .from(connectBasics)
      .where(eq(connectBasics.dataMode, dataMode))
      .orderBy(connectBasics.checkedAt)
      .limit(limit);
    return due.length
      ? this.sendBasics(
          c,
          s,
          due.map((d) => d.id),
          false,
        )
      : 0;
  }

  private async sendBasics(c: ConnectClient, s: Setting, ids: string[], everybody: boolean): Promise<number> {
    const { dataMode } = await this.scope(s);
    if (await this.foreignAccounts(dataMode)) return 0;
    const uuids = ids.filter((i) => /^[0-9a-f-]{36}$/i.test(i));
    let saved = 0;
    for (let i = 0; i < uuids.length; i += BATCH) {
      const batch = uuids.slice(i, i + BATCH);
      const open = await this.db
        .select({ personId: connectAccounts.personId, accounts: connectAccounts.accounts })
        .from(connectAccounts)
        .where(
          and(
            inArray(connectAccounts.personId, batch),
            eq(connectAccounts.dataMode, dataMode),
            eq(connectAccounts.active, true),
            eq(connectAccounts.audience, 'adult'),
          ),
        );
      // one panel opens it, but the profile is of the person: what they filled in on any panel that may have it
      const all = await this.doorsOf(open.map((o) => o.personId));
      const basics = await readBasics(
        this.database,
        this.mongo,
        this.crypto,
        dataMode,
        open.map((o) => ({ ...o, accounts: [...o.accounts, ...(all.get(o.personId)?.shut ?? [])] })),
      );
      const had = new Map(
        (await this.db.select().from(connectBasics).where(inArray(connectBasics.personId, batch))).map(
          (r) => [r.personId, r.sentHash],
        ),
      );
      const at = new Date();
      const hashes = new Map(
        [...basics].map(([id, f]) => [id, this.crypto.valueHash('connect-basics', JSON.stringify(f))!]),
      );
      const send = [...basics].filter(([id]) => everybody || hashes.get(id) !== had.get(id));
      const gone = new Set(batch.filter((id) => !basics.has(id)));
      if (send.length) {
        const { outcomes } = await c.admin<{ outcomes: { personId: string; result: string }[] }>(
          CONNECT_ACTOR,
          'POST',
          'basics',
          { people: send.map(([personId, fields]) => ({ personId, fields })) },
        );
        const done = outcomes.filter((o) => o.result !== 'not_joined' && hashes.has(o.personId));
        for (const o of outcomes) if (o.result === 'not_joined') gone.add(o.personId);
        saved += outcomes.filter((o) => o.result === 'saved').length;
        if (done.length)
          await this.db
            .insert(connectBasics)
            .values(
              done.map((o) => ({
                personId: o.personId,
                dataMode,
                sentHash: hashes.get(o.personId)!,
                sentAt: at,
                checkedAt: at,
              })),
            )
            .onConflictDoUpdate({
              target: connectBasics.personId,
              set: { sentHash: sql`excluded.sent_hash`, sentAt: at, checkedAt: at },
            });
      }
      // left, closed or a teen: nothing more goes there
      if (gone.size) await this.db.delete(connectBasics).where(inArray(connectBasics.personId, [...gone]));
      await this.db
        .update(connectBasics)
        .set({ checkedAt: at })
        .where(inArray(connectBasics.personId, batch));
    }
    return saved;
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
    const scope = await this.scope(s, c);
    if (await this.foreignAccounts(scope.dataMode)) return null;
    const codes = new Map(
      (await this.panelRows())
        .filter((p) => !scope.access.panelsOff.includes(p.panel))
        .map((p) => [connectPanelId(p.panel), p.panel]),
    );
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
    if (!(await this.panelRows()).some((p) => !scope.access.panelsOff.includes(p.panel)))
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
  private async provision(
    kind: 'dry_run' | 'provision',
    actor: string | null,
    runId?: string,
    knownOnly = false,
  ) {
    const s = await this.setting();
    const c = await this.client();
    const scope = await this.scope(s, c);
    const counts = emptyCounts();
    const by = actor ?? CONNECT_ACTOR;
    const startedAt = new Date();
    if (!actor && (await this.foreignAccounts(scope.dataMode))) return counts;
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
          await this.sendBatch(c, by, scope, people, kind === 'dry_run', Boolean(actor), counts, knownOnly);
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
    knownOnly = false,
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
      if ((p.held && !p.accounts.length) || (knownOnly && !sent)) continue;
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
                  askedAt: date(x.askedAt ?? null),
                  guardianConsentAt: date(x.guardianConsentAt),
                  guardianDeclinedAt: date(x.guardianDeclinedAt),
                  parentJoinAt: date(x.parentJoinAt ?? null),
                  changedAt: new Date(x.changedAt),
                })),
              )
              .onConflictDoUpdate({
                target: [connectAnswers.dataMode, connectAnswers.panel, connectAnswers.memberId],
                set: {
                  noticeAt: sql`excluded.notice_at`,
                  optedOutAt: sql`excluded.opted_out_at`,
                  askedAt: sql`excluded.asked_at`,
                  guardianConsentAt: sql`excluded.guardian_consent_at`,
                  guardianDeclinedAt: sql`excluded.guardian_declined_at`,
                  parentJoinAt: sql`excluded.parent_join_at`,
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
  /** Opens SampConnect for an admin, with an account made on the spot. */
  async openForStaff(adminId: string) {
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
        message: 'SampConnect is closed for everyone. Open it in SampConnect → Settings & log.',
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
      people: [this.staffPerson(admin.id, admin.displayName, true)],
    });
    if (outcomes[0]?.result === 'failed')
      throw new ConflictException(outcomes[0].error ?? 'No account could be made');
    await this.db.execute(
      sql`update connect_setting set staff = array_append(staff, ${admin.id}::uuid) where not (${admin.id}::uuid = any(staff))`,
    );
    return c.launch(this.crypto.decrypt(s.staffKeyEnc)!, admin.id);
  }
  private staffPerson(id: string, name: string, active: boolean) {
    return {
      personId: `staff-${id}`,
      displayName: name.replace(/@.*$/, '').trim().slice(0, 80) || 'Team',
      audience: 'adult',
      active,
      accounts: [{ panel: STAFF_PANEL, externalUserId: id }],
      host: false,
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
      people: left.map((id) => this.staffPerson(id, 'Team', false)),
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
        sql`select sync as k, count(*)::int as n from connect_account where data_mode = ${dataMode} and (audience = 'adult' or active) group by 1`,
      ),
      n(
        sql`select coalesce(state, '') as k, count(*)::int as n from connect_account where data_mode = ${dataMode} and (audience = 'adult' or active) group by 1`,
      ),
      n(sql`select 'provisioned' as k, count(*) filter (where sent_hash is not null and active)::int as n from connect_account where data_mode = ${dataMode} and (audience = 'adult' or active)
        union all select 'eligible', count(*) filter (where active)::int from connect_account where data_mode = ${dataMode} and (audience = 'adult' or active)
        union all select 'matched', count(*) filter (where active and sent_hash is not null and
          (select count(*) from source_identity i where i.master_person_id = person_id and i.source_active) > 1)::int from connect_account where data_mode = ${dataMode} and (audience = 'adult' or active)
        union all select 'duplicates', count(*)::int from identity_match_candidate where data_mode = ${dataMode} and status = 'pending'`),
      n(sql`select a->>'panel' as k, count(distinct person_id)::int as n from connect_account, jsonb_array_elements(accounts) a
        where data_mode = ${dataMode} and (audience = 'adult' or active) and active and sent_hash is not null group by 1`),
      n(
        sql`select x as k, count(*)::int as n from connect_account, unnest(segments) x where data_mode = ${dataMode} and (audience = 'adult' or active) and active group by 1`,
      ),
      this.db.execute<{ panel: string; noticed: number; out: number }>(sql`
        select panel, count(notice_at)::int as noticed, count(opted_out_at)::int as out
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
        CONNECT_ACCOUNT_STATES.map((k) => [k, counts?.byState[k] ?? states.get(k) ?? 0]),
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
          privacyPageUpdated: p.privacyPageUpdated,
          news: { adults: p.newsAdults, teens: p.newsTeens },
          newsSupported: this.supported(p.panel, NEWS_CONTRACT),
          keySet: Boolean(p.keyEnc),
          people: byPanel.get(p.panel) ?? 0,
          noticed: a?.noticed ?? 0,
          optedOut: a?.out ?? 0,
          readAt: p.readAt?.toISOString() ?? null,
          problem: p.problem,
        };
      }),
      segments: segments
        .filter((x) => !x.minors)
        .map((x) => ({
          key: x.key,
          label: x.label,
          enabled: x.enabled,
          sectionsOff: known(x.sectionsOff),
          people: bySegment.get(x.key) ?? 0,
        })),
      rules: remote ? rulesOf(remote) : null,
      live: remote ? liveOf(remote) : null,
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
      // a closed account of a teen is not shown
      or(eq(connectAccounts.audience, 'adult'), eq(connectAccounts.active, true)),
      q.show === 'all'
        ? undefined
        : ['failed', 'held', 'pending'].includes(q.show)
          ? eq(connectAccounts.sync, q.show)
          : eq(connectAccounts.state, q.show),
      !q.q
        ? undefined
        : uuid
          ? eq(connectAccounts.personId, q.q)
          : // also by the member id of a panel that doesn't open it
            sql`(${connectAccounts.accounts} @> ${JSON.stringify([{ memberId: q.q }])}::jsonb
              or ${connectAccounts.personId} in (select master_person_id from source_identity
                where data_mode = ${dataMode} and source_member_id = ${q.q}))`,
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

  /** SampConnect's name of each panel the admin works in now, with MADP's own. */
  supportPanels(brand: BrandSelection): Map<string, PanelCode> {
    const all = this.directory.all().map((p) => p.code);
    return new Map(all.filter((c) => brand === 'all' || c === brand).map((c) => [connectPanelId(c), c]));
  }

  // ---- complaints to the Grievance Officer (docs of SampConnect: panel-network.md → Complaints) -------------------
  private grievance({ externalUserId, ...g }: RemoteGrievance): ConnectGrievance {
    const { ticket, displayName, kind, text, state, createdAt, ackDueAt, dueAt } = g;
    const { acknowledgedAt, resolvedAt, overdue, replies } = g;
    return {
      ticket,
      panel: this.supportPanels('all').get(g.panel) ?? g.panel,
      memberId: externalUserId,
      displayName,
      kind,
      text,
      state,
      createdAt,
      ackDueAt,
      dueAt,
      acknowledgedAt,
      resolvedAt,
      overdue,
      replies,
    };
  }

  async grievances(
    actor: string,
    brand: BrandSelection,
    q: ConnectGrievanceList,
  ): Promise<ConnectGrievancePage> {
    const query = new URLSearchParams({
      state: q.state,
      page: String(q.page),
      panels: [...this.supportPanels(brand).keys()].join(','),
      ...(q.q ? { q: q.q } : {}),
    });
    const r = await (
      await this.client()
    ).admin<Omit<ConnectGrievancePage, 'items'> & { items: RemoteGrievance[] }>(
      actor,
      'GET',
      `grievances?${query}`,
    );
    return { ...r, items: r.items.map((g) => this.grievance(g)) };
  }

  /** One complaint with the names of the admins who answered. */
  async openGrievance(actor: string, ticket: string): Promise<ConnectGrievance> {
    return this.withNames(
      await (await this.client()).admin<RemoteGrievance>(actor, 'GET', `grievances/${ticket}`),
    );
  }

  async answerGrievance(actor: string, ticket: string, body: ConnectGrievanceAnswer) {
    return this.withNames(
      await (await this.client()).admin<RemoteGrievance>(actor, 'POST', `grievances/${ticket}/answers`, body),
    );
  }

  private async withNames(r: RemoteGrievance): Promise<ConnectGrievance> {
    const g = this.grievance(r);
    const names = await this.adminNames(g.replies.map((x) => x.by));
    return { ...g, replies: g.replies.map((x) => ({ ...x, by: names.get(idOf(x.by)) ?? 'Team' })) };
  }

  /** SampConnect knows MADP's admins by id only; their names are put back here. */
  async adminNames(by: (string | null)[]): Promise<Map<string, string>> {
    const ids = [...new Set(by.map((x) => idOf(x ?? '')).filter((x) => /^[0-9a-f-]{36}$/i.test(x)))];
    if (!ids.length) return new Map();
    const rows = await this.db
      .select({ id: adminUsers.id, name: adminUsers.displayName })
      .from(adminUsers)
      .where(inArray(adminUsers.id, ids));
    return new Map(rows.map((a) => [a.id, a.name]));
  }

  // ---- moderation, log, numbers ----------------------------------------------------------------------------------
  private async queue(actor: string, status: string) {
    return (await this.client()).admin<{ reports: RemoteReport[]; counts: Record<string, number> }>(
      actor,
      'GET',
      `reports?status=${status}`,
    );
  }
  async reports(actor: string, status: string): Promise<ConnectReportQueue> {
    const r = await this.queue(actor, status);
    return {
      counts: r.counts,
      reports: r.reports.map((x) => ({
        ...x,
        automatic: x.automatic ?? false,
        removedBefore: x.removedBefore ?? 0,
        // the link opens the file for anyone who has it: it stays here
        media: x.media ? { mimeType: x.media.mimeType } : null,
      })),
    };
  }
  /** The photo or video of a reported status, for MADP's own screen, which loads nothing from other sites. */
  async reportMedia(actor: string, id: string, status: string) {
    const media = (await this.queue(actor, status)).reports.find((x) => x.reportId === id)?.media;
    const path = /\/v1\/files\/[\w-]+\/[\w-]+\?exp=\d+&sig=[\w-]+$/.exec(media?.url ?? '')?.[0];
    const f = path ? await (await this.client()).reviewFile(path) : null;
    if (!f || !/^(image\/(png|jpeg|webp|gif)|video\/(mp4|webm|quicktime))$/.test(f.type))
      throw new NotFoundException('This photo or video is not available any more');
    return f;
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
    const names = await this.adminNames(r.items.map((x) => x.by));
    names.set(CONNECT_ACTOR, 'MADP, by itself');
    return { ...r, items: r.items.map((x) => ({ ...x, by: names.get(idOf(x.by ?? '')) ?? x.by })) };
  }
  async analytics(actor: string) {
    return (await this.client()).admin<ConnectAnalytics>(actor, 'GET', 'analytics');
  }

  // ---- profiles ----------------------------------------------------------------------------------------------------
  /** An installation of an older build has no such list: that is said, not shown as an error of MADP. */
  private async newer<T>(work: Promise<T>): Promise<T> {
    try {
      return await work;
    } catch (e) {
      if (!isUnknownRoute(e)) throw e;
      throw older();
    }
  }
  async profileOptions(actor: string): Promise<ConnectProfileOptions> {
    return this.newer((await this.client()).admin(actor, 'GET', 'profile-options'));
  }
  async saveProfileOptions(actor: string, patch: Partial<ConnectProfileOptions>): Promise<void> {
    await this.newer((await this.client()).admin(actor, 'PATCH', 'profile-options', patch));
  }
  async titleChecks(actor: string): Promise<{ items: ConnectTitleCheck[] }> {
    const { items } = await this.newer(
      (await this.client()).admin<{ items: ConnectTitleCheck[] }>(actor, 'GET', 'verifications'),
    );
    const names = await this.adminNames(items.map((i) => i.decidedBy ?? ''));
    return {
      items: items.map(({ id, displayName, label, note, askedAt, state, decidedAt, decidedBy, answer }) => ({
        id,
        displayName,
        label,
        note,
        askedAt,
        state,
        decidedAt,
        decidedBy: decidedBy ? (names.get(idOf(decidedBy)) ?? 'An admin') : null,
        answer,
      })),
    };
  }
  async decideTitle(actor: string, id: string, b: { verified: boolean; note?: string }): Promise<void> {
    await (await this.client()).admin(actor, 'POST', `verifications/${encodeURIComponent(id)}`, b);
  }

  /** One call to SampConnect for a section with a service of its own (connect-posts.service.ts). */
  async ask<T>(actor: string, method: string, path: string, body?: unknown, wait?: number): Promise<T> {
    return this.newer((await this.client()).admin<T>(actor, method, path, body, wait));
  }
  /** Member type -> its neutral code in SampConnect. Teens' types are left out: they have no such sections. */
  async segmentCodes(): Promise<Map<string, string>> {
    return new Map((await this.segments()).filter((x) => !x.minors).map((x) => [x.key, `g${x.no}`]));
  }
  /**
   * Member types a reward can be offered to. Left out: teens, patients and caregivers, and any other type a health panel
   * fills, because an offer only they get would tell something about their health.
   */
  async offerSegments(): Promise<{ key: string; label: string; code: string }[]> {
    const health = this.directory
      .all()
      .filter((p) => p.sensitive)
      .map((p) => p.code);
    const rules = health.length
      ? await this.db
          .select({ segment: segmentRules.segment })
          .from(segmentRules)
          .where(and(inArray(segmentRules.panel, health), eq(segmentRules.status, 'active')))
      : [];
    const hidden = new Set(['patient', 'caregiver', ...rules.map((r) => r.segment)]);
    // A profession, not a condition.
    hidden.delete('healthcare_professional');
    return (await this.segments())
      .filter((x) => !x.minors && !hidden.has(x.key))
      .map((x) => ({ key: x.key, label: x.label, code: `g${x.no}` }));
  }
  async file(actor: string, path: string, range?: string): Promise<Response | null> {
    return (await this.client()).file(actor, path, range);
  }

  async jobSettings(actor: string): Promise<ConnectJobSettings> {
    const r = ConnectJobSettings.safeParse(
      await this.newer((await this.client()).admin(actor, 'GET', 'jobs/settings')),
    );
    if (!r.success) throw older();
    return r.data;
  }
  async saveJobSettings(actor: string, patch: Partial<ConnectJobSettings>): Promise<void> {
    await this.newer((await this.client()).admin(actor, 'PATCH', 'jobs/settings', patch));
  }
  async jobs(actor: string, q: ConnectJobsQuery): Promise<ConnectJobsPage> {
    const query = new URLSearchParams({ q: q.q, status: q.status, page: String(q.page) });
    const r = await this.newer(
      (await this.client()).admin<
        Omit<ConnectJobsPage, 'items'> & { items: (ConnectJob & { by: { name: string } })[] }
      >(actor, 'GET', `jobs?${query}`),
    );
    return {
      total: r.total,
      counts: r.counts,
      items: r.items.map((j) => ({
        jobId: j.jobId,
        title: j.title,
        company: j.company,
        place: j.place,
        postedBy: j.by.name,
        status: j.status,
        postedAt: j.postedAt,
        deadline: j.deadline,
        applications: j.applications,
        comments: j.comments,
        reports: j.reports,
        removedReason: j.removedReason,
        marks: j.marks,
        featured: j.featured,
        verified: j.verified,
      })),
    };
  }
  async removeJob(actor: string, id: string, reason: string): Promise<void> {
    await (await this.client()).admin(actor, 'POST', `jobs/${id}/remove`, { reason });
  }
  async restoreJob(actor: string, id: string): Promise<void> {
    await (await this.client()).admin(actor, 'POST', `jobs/${id}/restore`, {});
  }
  async releaseJob(actor: string, id: string): Promise<void> {
    await (await this.client()).admin(actor, 'POST', `jobs/${id}/release`, {});
  }
  async featureJob(actor: string, id: string, on: boolean): Promise<void> {
    await (await this.client()).admin(actor, 'POST', `jobs/${id}/feature`, { on });
  }
  async jobCompanies(actor: string, q: ConnectJobCompaniesQuery): Promise<ConnectJobCompaniesPage> {
    const query = new URLSearchParams({
      q: q.q,
      page: String(q.page),
      ...(q.verified ? { verified: q.verified } : {}),
    });
    const r = await this.newer(
      (await this.client()).admin<{
        items: (ConnectJobCompany & { by: { name: string } })[];
        total: number;
      }>(actor, 'GET', `jobs/companies?${query}`),
    );
    return {
      total: r.total,
      items: r.items.map((c) => ({
        companyId: c.companyId,
        name: c.name,
        website: c.website,
        addedBy: c.by.name,
        openJobs: c.openJobs,
        verified: c.verified,
        createdAt: c.createdAt,
      })),
    };
  }
  async verifyJobCompany(actor: string, id: string, on: boolean): Promise<void> {
    await (await this.client()).admin(actor, 'POST', `jobs/companies/${id}/verify`, { on });
  }
}

const older = () =>
  new ConflictException({
    code: 'connect_older',
    message: 'This needs the newest build of SampConnect. Update it first.',
  });

/** The Learning Hub became two sections; a switch saved before that is for both. */
const known = (s: string[]) => [
  ...new Set(
    s
      .flatMap((x) => (x === 'learning-hub' ? ['knowledge-hub', 'discovery-hub'] : [x]))
      .filter((x): x is ConnectSection => x in CONNECT_SECTIONS),
  ),
];
/** `madp:<id>` and a bare id are the same admin. */
export const idOf = (by: string) => by.replace(/^madp:/, '');

function liveOf(r: RemoteRules): ConnectLive | null {
  if (!r.liveVisibility || !r.liveAwayMinutes || !r.requestsPerHour) return null;
  return {
    visibility: r.liveVisibility,
    awayMinutes: r.liveAwayMinutes,
    requestsPerHour: r.requestsPerHour,
  };
}

function rulesOf(r: RemoteRules): ConnectRules {
  return {
    enabled: r.enabled,
    // an older SampConnect still names sections that are gone
    sectionsOff: known(r.sectionsOff),
    // a SampConnect from before the rankings says nothing of them
    rankingsOff: r.rankingsOff ?? [],
    connectionRequests: r.connectionRequests,
    messaging: r.messaging,
    maxFileBytes: r.maxFileBytes,
    noticeDays: r.noticeDays,
  };
}
