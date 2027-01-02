import { Module, type DynamicModule } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import type { ApiEnv } from '@madp/config';
import { API_ENV } from './common/tokens.js';
import { Database } from './db/database.js';
import { Mongo } from './mongo/mongo.js';
import { FieldCrypto } from './crypto/field-crypto.js';
import { AuditService } from './audit/audit.service.js';
import { AuditController } from './audit/audit.controller.js';
import { AuthService } from './auth/auth.service.js';
import { AuthController } from './auth/auth.controller.js';
import { SessionsController } from './auth/sessions.controller.js';
import { AuthGuard } from './auth/auth.guard.js';
import { ConnectorRegistry } from './connectors/connector-registry.js';
import { ContractCheck } from './connectors/contract-check.js';
import { TokenRenewer } from './connectors/token-renewer.js';
import { PanelDirectory } from './panels/panel-directory.js';
import { PanelsController } from './panels/panels.controller.js';
import { SegmentDirectory } from './segments/segment-directory.js';
import { InboxService } from './networks/inbox.service.js';
import { NetworksController } from './networks/networks.controller.js';
import { AudienceSegmentsController } from './segments/segments.controller.js';
import { PanelConnectionsController } from './connectors/panel-connections.controller.js';
import { ConnectorsController } from './connectors/connectors.controller.js';
import { IngestionService } from './ingestion/ingestion.service.js';
import { SyncScheduler } from './ingestion/sync-scheduler.js';
import { AudienceService } from './audience/audience.service.js';
import { AudienceController } from './audience/audience.controller.js';
import { RegistryController } from './registry/registry.controller.js';
import { WorkbenchController } from './registry/workbench.controller.js';
import { PanellistsController } from './panellists/panellists.controller.js';
import { NewMembersController } from './new-members/new-members.controller.js';
import { FraudAlertsController } from './new-members/fraud-alerts.controller.js';
import { MemberViewsController } from './new-members/member-views.controller.js';
import { ActivityController } from './new-members/activity.controller.js';
import { DailySummaryController } from './new-members/daily-summary.controller.js';
import { AlertRulesController } from './new-members/alert-rules.controller.js';
import { DashboardController } from './dashboard/dashboard.controller.js';
import { IdentityService } from './identity/identity.service.js';
import { IdentityController } from './identity/identity.controller.js';
import { KeyRotationService } from './crypto/key-rotation.service.js';
import { WebhookService } from './webhooks/webhook.service.js';
import { WebhookController } from './webhooks/webhook.controller.js';
import { EngagementService } from './engagement/engagement.service.js';
import { EngagementController } from './engagement/engagement.controller.js';
import { AutomationService } from './engagement/automation.service.js';
import { AutomationController } from './engagement/automation.controller.js';
import { MailSender } from './engagement/mail-sender.js';
import { MailWorker } from './engagement/mail-worker.js';
import { SentMailsController } from './engagement/sent-mails.controller.js';
import { SentMails } from './engagement/sent-mails.service.js';
import { MailController, UnsubscribeController } from './engagement/mail.controller.js';
import { LoyaltyService } from './loyalty/loyalty.service.js';
import { LoyaltyController } from './loyalty/loyalty.controller.js';
import { ParticipationController } from './loyalty/participation.controller.js';
import { ParticipationService } from './loyalty/participation.service.js';
import { ConnectParentInvites } from './connect/connect-parents.service.js';
import { FamilyService } from './family/family.service.js';
import { StudentsService } from './students/students.service.js';
import { StudentsController } from './students/students.controller.js';
import { FamilyController, ParentSurveysController } from './family/family.controller.js';
import { SurveyCards } from './supply360/survey-cards.js';
import { SurveyInvites } from './supply360/survey-invites.js';
import { SurveyQuestions } from './supply360/survey-questions.js';
import { Supply360Service } from './supply360/supply360.service.js';
import { ConsentService } from './consent/consent.service.js';
import { ConsentController } from './consent/consent.controller.js';
import { PrivacyService } from './privacy/privacy.service.js';
import { PrivacyController } from './privacy/privacy.controller.js';
import { FreshnessService } from './profiles/freshness.service.js';
import { FreshnessController } from './profiles/freshness.controller.js';
import { VerificationService } from './verification/verification.service.js';
import { QualityService } from './verification/quality.service.js';
import { QualityController } from './verification/quality.controller.js';
import { QualityThresholdsController } from './verification/quality-thresholds.controller.js';
import { QualityThresholdsService } from './verification/quality-thresholds.service.js';
import { VerificationController } from './verification/verification.controller.js';
import { SpecialEventsController } from './special-events/special-events.controller.js';
import { SpecialEvents } from './special-events/special-events.service.js';
import { BusinessChecksController } from './verification/business-checks.controller.js';
import { BusinessChecks } from './verification/business-checks.service.js';
import { ReportsService } from './reports/reports.service.js';
import { ReportsController } from './reports/reports.controller.js';
import { FilesController } from './exports/files.controller.js';
import { DownloadsController } from './exports/downloads.controller.js';
import { DownloadApprovals } from './exports/download-approvals.js';
import { InsightsService } from './insights/insights.service.js';
import { InsightsController } from './insights/insights.controller.js';
import { MailersService } from './mailers/mailers.service.js';
import { ProfileRecoveryDrafts } from './mailers/profile-recovery.js';
import { MailersController } from './mailers/mailers.controller.js';
import { ServiceAuthGuard } from './supply360/service-auth.guard.js';
import {
  ServiceClientsController,
  Supply360Controller,
  Supply360ProjectsController,
} from './supply360/supply360.controller.js';
import { AdminsController } from './admins/admins.controller.js';
import { AdminsService } from './admins/admins.service.js';
import { InvitesController } from './admins/invites.controller.js';
import { InvitesService } from './admins/invites.service.js';
import { BrandsController } from './brands/brands.controller.js';
import { AbuseService } from './common/abuse.service.js';
import { PanelAdminService } from './panel-admin/panel-admin.service.js';
import { AccountActions } from './panel-admin/account-actions.js';
import { GuardianReminders } from './panel-admin/guardian-reminders.js';
import {
  GuardianRemindersController,
  GuardianStopController,
} from './panel-admin/guardian-reminders.controller.js';
import { MembersController } from './panel-admin/members.controller.js';
import { MemberCopy } from './panel-admin/member-copy.js';
import { PanelCopy } from './panel-admin/panel-copy.js';
import { MemberTypes } from './panel-admin/member-types.js';
import { MemberTagStore } from './panel-admin/member-tags.js';
import { MemberBulkController } from './panel-admin/member-bulk.controller.js';
import { MemberNotesController, MemberTagsController } from './panel-admin/member-notes.controller.js';
import { DuplicatesController } from './panel-admin/duplicates.controller.js';
import { TrashController } from './panel-admin/trash.controller.js';
import { RemindersController } from './panel-admin/reminders.controller.js';
import { QuestionBankController } from './panel-admin/question-bank.controller.js';
import { QuestionnaireController } from './panel-admin/questionnaire.controller.js';
import { QuestionnaireService } from './panel-admin/questionnaire.service.js';
import {
  PointsQualityController,
  SegmentsController,
  SurveysController,
} from './panel-admin/engagement-admin.controller.js';
import { SupportAdminController } from './panel-admin/support-admin.controller.js';
import { SocialFollowsController } from './panel-admin/social-follows.controller.js';
import { SocialLinkCheck } from './panel-admin/social-link-check.js';
import { SocialRewardsController } from './panel-admin/social-rewards.controller.js';
import { ConnectController } from './connect/connect.controller.js';
import { ConnectAccessController } from './connect/connect-access.controller.js';
import { ConnectAccessControl } from './connect/connect-access.service.js';
import { ConnectGrievanceController } from './connect/connect-grievance.controller.js';
import { ConnectJobsController } from './connect/connect-jobs.controller.js';
import { ConnectDuplicatesController } from './connect/connect-duplicates.controller.js';
import { ConnectDuplicates } from './connect/connect-duplicates.service.js';
import { ConnectSecurityController } from './connect/connect-security.controller.js';
import { ConnectNewsController } from './connect/connect-news.controller.js';
import { ConnectNews } from './connect/connect-news.service.js';
import { ConnectLegalController } from './connect/connect-legal.controller.js';
import { ConnectLegal } from './connect/connect-legal.service.js';
import { ConnectReadyController } from './connect/connect-ready.controller.js';
import { ConnectReady } from './connect/connect-ready.service.js';
import { ConnectPostsController } from './connect/connect-posts.controller.js';
import { ConnectPosts } from './connect/connect-posts.service.js';
import { ConnectProfilesController } from './connect/connect-profiles.controller.js';
import {
  ConnectBroadcastController,
  ConnectSupportController,
} from './connect/connect-support.controller.js';
import { ConnectSupport } from './connect/connect-support.service.js';
import { Connect } from './connect/connect.service.js';
import { LibraryController } from './connect/library.controller.js';
import { Library } from './connect/library.service.js';
import { LanguagesController } from './connect/languages.controller.js';
import { Languages } from './connect/languages.service.js';
import { BenefitsController } from './connect/benefits.controller.js';
import { Benefits } from './connect/benefits.service.js';
import { SocialRewards } from './panel-admin/social-rewards.service.js';
import { RatingsController } from './panel-admin/ratings.controller.js';
import { ChatController } from './panel-admin/chat.controller.js';
import { ContentAdminController } from './panel-admin/content-admin.controller.js';
import { SiteVideosController } from './panel-admin/site-videos.controller.js';
import { RewardsAdminController } from './panel-admin/rewards-admin.controller.js';
import { SupportStore } from './support/support-store.js';
import { SupportPanelGateway } from './support/panel-gateway.js';
import { SupportEngine } from './support/support-engine.js';
import { SupportTickets } from './support/support-tickets.js';
import { SupportMailer } from './support/support-mailer.js';
import { SupportReports } from './support/support-reports.js';
import { SupportWorker } from './support/support-worker.js';
import { SupportLinker } from './support/support-link.js';
import { SupportImporter } from './support/support-import.js';
import { IntakeAuth } from './support/intake-auth.js';
import { SupportIntakeController } from './support/support-intake.controller.js';
import { SupportDeskController } from './support/support-desk.controller.js';
import { SupportConfigController } from './support/support-config.controller.js';
import { SupportAlertsController } from './support/support-alerts.controller.js';
import { HealthController } from './common/health.controller.js';
import { MetaController } from './common/meta.controller.js';

@Module({})
export class AppModule {
  static forRoot(env: ApiEnv): DynamicModule {
    return {
      module: AppModule,
      imports: [
        ThrottlerModule.forRoot([{ name: 'default', ttl: 60_000, limit: env.RATE_LIMIT_PER_MINUTE ?? 300 }]),
      ],
      controllers: [
        HealthController,
        MetaController,
        AuthController,
        SessionsController,
        AudienceController,
        ConnectorsController,
        RegistryController,
        WorkbenchController,
        PanellistsController,
        NewMembersController,
        FraudAlertsController,
        MemberViewsController,
        ActivityController,
        DailySummaryController,
        AlertRulesController,
        DashboardController,
        AuditController,
        AdminsController,
        InvitesController,
        BrandsController,
        MembersController,
        MemberNotesController,
        MemberTagsController,
        MemberBulkController,
        DuplicatesController,
        TrashController,
        RemindersController,
        QuestionBankController,
        QuestionnaireController,
        SegmentsController,
        SurveysController,
        PointsQualityController,
        SupportAdminController,
        ContentAdminController,
        SiteVideosController,
        RewardsAdminController,
        IdentityController,
        WebhookController,
        EngagementController,
        AutomationController,
        MailController,
        SentMailsController,
        UnsubscribeController,
        FamilyController,
        StudentsController,
        ParentSurveysController,
        GuardianRemindersController,
        GuardianStopController,
        LoyaltyController,
        ParticipationController,
        Supply360Controller,
        ServiceClientsController,
        Supply360ProjectsController,
        ConsentController,
        PrivacyController,
        FreshnessController,
        VerificationController,
        BusinessChecksController,
        SpecialEventsController,
        QualityController,
        QualityThresholdsController,
        SocialFollowsController,
        SocialRewardsController,
        ConnectAccessController,
        ConnectGrievanceController,
        ConnectProfilesController,
        ConnectJobsController,
        ConnectSecurityController,
        ConnectDuplicatesController,
        ConnectPostsController,
        ConnectNewsController,
        ConnectLegalController,
        ConnectReadyController,
        ConnectSupportController,
        ConnectBroadcastController,
        ConnectController,
        LibraryController,
        LanguagesController,
        BenefitsController,
        RatingsController,
        ChatController,
        ReportsController,
        FilesController,
        DownloadsController,
        InsightsController,
        MailersController,
        PanelConnectionsController,
        PanelsController,
        AudienceSegmentsController,
        NetworksController,
        SupportIntakeController,
        SupportDeskController,
        SupportConfigController,
        SupportAlertsController,
      ],
      providers: [
        { provide: API_ENV, useValue: env },
        Database,
        MemberCopy,
        PanelCopy,
        PanelDirectory,
        SegmentDirectory,
        InboxService,
        Mongo,
        FieldCrypto,
        AuditService,
        AuthService,
        AdminsService,
        InvitesService,
        PanelAdminService,
        AccountActions,
        SocialLinkCheck,
        SocialRewards,
        Connect,
        ConnectPosts,
        ConnectNews,
        ConnectLegal,
        ConnectReady,
        ConnectSupport,
        ConnectAccessControl,
        ConnectDuplicates,
        Library,
        Languages,
        Benefits,
        GuardianReminders,
        MemberTypes,
        MemberTagStore,
        AbuseService,
        QuestionnaireService,
        ConnectorRegistry,
        ContractCheck,
        TokenRenewer,
        IngestionService,
        SyncScheduler,
        AudienceService,
        IdentityService,
        KeyRotationService,
        DownloadApprovals,
        WebhookService,
        EngagementService,
        AutomationService,
        MailSender,
        MailWorker,
        LoyaltyService,
        ParticipationService,
        SurveyCards,
        SentMails,
        FamilyService,
        StudentsService,
        ConnectParentInvites,
        SurveyInvites,
        SurveyQuestions,
        Supply360Service,
        ServiceAuthGuard,
        ConsentService,
        PrivacyService,
        FreshnessService,
        VerificationService,
        BusinessChecks,
        SpecialEvents,
        QualityService,
        QualityThresholdsService,
        ReportsService,
        InsightsService,
        MailersService,
        ProfileRecoveryDrafts,
        SupportStore,
        SupportPanelGateway,
        SupportEngine,
        SupportTickets,
        SupportMailer,
        SupportReports,
        SupportWorker,
        SupportLinker,
        SupportImporter,
        IntakeAuth,
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        { provide: APP_GUARD, useClass: AuthGuard },
      ],
      exports: [AuthService, IngestionService, Database, Mongo],
    };
  }
}
