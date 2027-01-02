import { Body, Controller, Delete, Get, Headers, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, UseGuards } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import {
  ConsentCheck,
  InvitationAuthorize,
  InvitationSend,
  MatchRequest,
  ParticipationEvents,
  ProjectStateSet,
  ReservationCreate,
  RewardDecisions,
  ServiceClientCreate,
  ServiceClientDelivery,
  ServiceCountsRequest,
  Supply360MembersQuery,
  Supply360ProjectsQuery,
  Supply360Release,
  SurveyQuestionAnswer,
} from '@madp/contracts';
import { CurrentPrincipal, Public, RequirePermissions } from '../auth/decorators.js';
import type { Principal } from '../auth/auth.types.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { AudienceService } from '../audience/audience.service.js';
import { ConnectorRegistry } from '../connectors/connector-registry.js';
import { CurrentService, RequireScope, ServiceAuthGuard, type ServicePrincipal } from './service-auth.guard.js';
import { SurveyCards } from './survey-cards.js';
import { SurveyInvites } from './survey-invites.js';
import { SurveyQuestions } from './survey-questions.js';
import { Supply360Service } from './supply360.service.js';

/** Reasons that pass: the same call is worth repeating later. */
const ASK_AGAIN = ['sending_off', 'teen_survey_waiting', 'panel_update_needed'];

/**
 * The service API Supply360 calls (spec §12). Not an admin route: the admin session guard is skipped and every
 * request is checked by ServiceAuthGuard (signature, nonce, scope, rate limit) instead.
 */
@Public()
@SkipThrottle()
@UseGuards(ServiceAuthGuard)
@Controller('supply360')
export class Supply360Controller {
  constructor(
    private readonly s360: Supply360Service,
    private readonly invites: SurveyInvites,
    private readonly cards: SurveyCards,
    private readonly registry: ConnectorRegistry,
    private readonly questions: SurveyQuestions,
  ) {}

  @RequireScope('attributes.read')
  @Get('attributes')
  attributes(@CurrentService() svc: ServicePrincipal) {
    return this.s360.attributes(svc);
  }

  @RequireScope('audience.counts')
  @Post('counts')
  @HttpCode(200)
  counts(@CurrentService() svc: ServicePrincipal, @Body(new ZodPipe(ServiceCountsRequest)) b: ServiceCountsRequest) {
    return this.s360.counts(svc, b);
  }

  @RequireScope('audience.match')
  @Post('match')
  @HttpCode(200)
  match(@CurrentService() svc: ServicePrincipal, @Body(new ZodPipe(MatchRequest)) b: MatchRequest) {
    return this.s360.match(svc, b);
  }

  @RequireScope('reservations.write')
  @Post('reservations')
  reserve(
    @CurrentService() svc: ServicePrincipal,
    @Body(new ZodPipe(ReservationCreate)) b: ReservationCreate,
    @Headers('idempotency-key') key?: string,
  ) {
    return this.s360.idempotent(svc, key, 'reservations', b, () => this.s360.reserve(svc, b));
  }

  @RequireScope('reservations.write')
  @Get('reservations/:id')
  reservation(@CurrentService() svc: ServicePrincipal, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.s360.getReservation(svc, id);
  }

  @RequireScope('reservations.write')
  @Delete('reservations/:id')
  release(@CurrentService() svc: ServicePrincipal, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.s360.release(svc, id);
  }

  @RequireScope('invitations.authorize')
  @Post('invitations/authorize')
  @HttpCode(200)
  authorize(
    @CurrentService() svc: ServicePrincipal,
    @Body(new ZodPipe(InvitationAuthorize)) b: InvitationAuthorize,
    @Headers('idempotency-key') key?: string,
  ) {
    return this.s360.idempotent(svc, key, 'invitations.authorize', b, () => this.s360.authorize(svc, b));
  }

  /** E-mails authorised members their survey link. Takes nothing while a sending switch is off. */
  @RequireScope('invitations.send')
  @Post('invitations/send')
  @HttpCode(200)
  send(
    @CurrentService() svc: ServicePrincipal,
    @Body(new ZodPipe(InvitationSend)) b: InvitationSend,
    @Headers('idempotency-key') key?: string,
  ) {
    // An answer that says "off for now" is not kept: Supply360 repeats the same call once sending is on.
    return this.s360.idempotent(svc, key, 'invitations.send', b, () => this.invites.send(svc, b), (r) =>
      !r.paused && !r.results.some((x) => x.reason && ASK_AGAIN.includes(x.reason)),
    );
  }

  @RequireScope('participation.write')
  @Post('participation/events')
  @HttpCode(200)
  participation(
    @CurrentService() svc: ServicePrincipal,
    @Body(new ZodPipe(ParticipationEvents)) b: ParticipationEvents,
    @Headers('idempotency-key') key?: string,
  ) {
    return this.s360.idempotent(svc, key, 'participation.events', b, () => this.s360.participation(svc, b));
  }

  /** Points for completes: added only on Supply360's decision, and never more than the member was shown. */
  @RequireScope('invitations.send')
  @Post('rewards')
  @HttpCode(200)
  rewards(@CurrentService() svc: ServicePrincipal, @Body(new ZodPipe(RewardDecisions)) b: RewardDecisions) {
    return this.cards.rewards(svc, b);
  }

  /** Supply360's answer to a member's survey question: a draft reply on the ticket, for a MADP agent to send. */
  @RequireScope('invitations.send')
  @Post('questions/:id/answer')
  @HttpCode(200)
  answerQuestion(
    @CurrentService() svc: ServicePrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodPipe(SurveyQuestionAnswer)) b: SurveyQuestionAnswer,
  ) {
    return this.questions.answer(svc, id, b);
  }

  /** Supply360 renamed, held, resumed or closed a project: cards and waiting mails follow. */
  @RequireScope('invitations.send')
  @Post('projects/state')
  @HttpCode(200)
  projectState(@CurrentService() svc: ServicePrincipal, @Body(new ZodPipe(ProjectStateSet)) b: ProjectStateSet) {
    return this.cards.setState(svc, b);
  }

  @RequireScope('consent.check')
  @Post('consent/check')
  @HttpCode(200)
  consent(@CurrentService() svc: ServicePrincipal, @Body(new ZodPipe(ConsentCheck)) b: ConsentCheck) {
    return this.s360.consentCheck(svc, b);
  }

  /** Status of the panels this client may read: no panel data, no counts. */
  @RequireScope('integrations.health')
  @Get('integrations/health')
  async health(@CurrentService() svc: ServicePrincipal) {
    const slots = this.registry.all().filter((s) => svc.panels.includes(s.panel));
    const panels = await Promise.all(slots.map((s) => s.connector.health()));
    return { checkedAt: new Date().toISOString(), panels };
  }
}

/** MADP admins manage the Supply360 service clients. The secret is shown once, at creation. */
@Controller('service-clients')
export class ServiceClientsController {
  constructor(
    private readonly s360: Supply360Service,
    private readonly audience: AudienceService,
    private readonly registry: ConnectorRegistry,
  ) {}

  /**
   * What a client created now would read: its data mode is fixed at creation, so the console warns before a DEMO
   * client is handed to Supply360, and shows which panels hold live data.
   */
  @RequirePermissions('service_clients.manage')
  @Get('setup')
  setup() {
    return {
      newClientDataMode: this.audience.defaultMode(),
      panels: this.registry.all().map((s) => ({ panel: s.panel, dataMode: s.dataMode, reason: s.reason })),
      apiPath: '/api/v1/supply360',
    };
  }

  @RequirePermissions('service_clients.manage')
  @Post()
  create(@Body(new ZodPipe(ServiceClientCreate)) b: ServiceClientCreate, @CurrentPrincipal() p: Principal) {
    return this.s360.createClient(this.audience.defaultMode(), b, p.id);
  }

  @RequirePermissions('service_clients.manage')
  @Get()
  list() {
    return this.s360.listClients();
  }

  @RequirePermissions('service_clients.manage')
  @Post(':id/revoke')
  @HttpCode(200)
  revoke(@Param('id', new ParseUUIDPipe()) id: string, @CurrentPrincipal() p: Principal) {
    return this.s360.revokeClient(id, p.id);
  }

  /** Whether this client may send invitations, and Supply360's Delivery reports URL. */
  @RequirePermissions('service_clients.manage')
  @Put(':id/delivery')
  delivery(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodPipe(ServiceClientDelivery)) b: ServiceClientDelivery,
    @CurrentPrincipal() p: Principal,
  ) {
    return this.s360.setDelivery(id, b, p.id);
  }
}

/** Who each Supply360 project's survey went to, for MADP admins. Supply360 itself never gets this. */
@Controller('supply360-projects')
export class Supply360ProjectsController {
  constructor(
    private readonly invites: SurveyInvites,
    private readonly cards: SurveyCards,
  ) {}

  @RequirePermissions('service_clients.manage')
  @Get()
  projects(@Query(new ZodPipe(Supply360ProjectsQuery)) q: Supply360ProjectsQuery) {
    return this.invites.projects(undefined, q.panel);
  }

  @RequirePermissions('service_clients.manage', 'panellists.read')
  @Get('members')
  members(@Query(new ZodPipe(Supply360MembersQuery)) q: Supply360MembersQuery, @CurrentPrincipal() p: Principal) {
    return this.invites.members(q, { id: p.id, pii: p.permissions.includes('panellists.pii.read') });
  }

  /** Lets go of mails an old "only members I choose" setting still holds. Nothing else can be changed here. */
  @RequirePermissions('service_clients.manage')
  @Post('release')
  @HttpCode(200)
  release(@Body(new ZodPipe(Supply360Release)) b: Supply360Release, @CurrentPrincipal() p: Principal) {
    return this.cards.release(b, p);
  }
}
