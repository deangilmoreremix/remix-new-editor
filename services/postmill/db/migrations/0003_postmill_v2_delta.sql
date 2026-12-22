-- Postmill v2.0.0 database delta for the shared SmartVideo Supabase database, `postmill` schema (DDL only, no data statements).
-- Moves the applied baseline (0001 + 0002, upstream postmill-ai/postmill-app @ 21505377e1fdb4560b26856d86c9ab19465953c4) to the
-- schema of upstream tag v2.0.0 (commit 28dbf3bccfe7448d74ab8904d038b664fdd67379).
--
-- Part 1 is Prisma's output from (prisma@6.5.0, offline, no database):
--   prisma migrate diff --from-schema-datamodel <schema.prisma @ pin> --to-schema-datamodel <schema.prisma @ v2.0.0> --script
--   15 CREATE TABLE, 1 CREATE TYPE, 1 ALTER TYPE ... ADD VALUE, 50 ALTER TABLE (68 ADD COLUMN, 4 DROP NOT NULL), 67 CREATE [UNIQUE] INDEX,
--   27 foreign keys, 2 DROP INDEX (each replaced by a stricter UNIQUE index created in the same file).
--   The ONLY edits: the 6 statements that DROP an index, ADD a value or DROP NOT NULL are schema-qualified (postmill."X"), which the guard requires for
--   them, and ADD VALUE carries IF NOT EXISTS (a label cannot be removed again, so this keeps 0003 re-appliable after the documented rollback).
-- Part 2 is DDL that upstream ships only as raw SQL in its migrations (schema.prisma cannot express partial indexes), reduced to plain
--   non-CONCURRENT CREATE INDEX statements: 8 partial indexes (6 UNIQUE). `LIKE` is written as its operator form `~~`, which is what
--   Postgres stores, so the index definition is identical.
--
-- NOT included on purpose (see docs/postmill/DATABASE_MIGRATIONS.md, section "0003"):
--   * upstream's data repairs and backfills (about 21 UPDATE, 7 DELETE and 5 INSERT statements in 17 of its 96 migration files): every postmill table is empty,
--     so there is nothing to repair. If rows exist, run the pre-flight in services/postmill/db/verify/0003_preflight.sql first.
--   * the two lifetime-code legacy-receipt functions and triggers (only for a rolling upgrade with old replicas; we run one version).
--   * CREATE INDEX CONCURRENTLY (not allowed in a transaction; plain CREATE INDEX is fine on empty tables).
--   * upstream's 4 UNIQUE constraints (Campaign, Credits, EmailLog, File) are created by Prisma as UNIQUE INDEXes of the same name; upstream's
--     SQL uses ADD CONSTRAINT ... UNIQUE. Same index, same enforcement, no code refers to the constraint names (verified by grep at v2.0.0).
-- Failure mode: one transaction. Any error rolls back every statement. Re-running after success fails at the first statement
--   (type "CalendarShareScope" already exists) and changes nothing.
-- Review with: node services/postmill/db/cli.mjs sql services/postmill/db/migrations/0003_postmill_v2_delta.sql
BEGIN;
SET LOCAL search_path = postmill, extensions;

-- ======================= Part 1: Prisma schema diff (pin -> v2.0.0); only the 6 reviewed-form statements are schema-qualified =======================

-- CreateEnum
CREATE TYPE "CalendarShareScope" AS ENUM ('CAMPAIGN', 'BRAND', 'ALL');

-- AlterEnum
ALTER TYPE postmill."CreationMethod" ADD VALUE IF NOT EXISTS 'IMPORT';

-- DropIndex
DROP INDEX postmill."UsedCodes_code_idx";

-- DropIndex
DROP INDEX postmill."EmailLog_provider_providerMessageId_idx";

-- AlterTable
ALTER TABLE "Organization" ADD COLUMN     "commentDigestLastNotifiedAt" TIMESTAMP(3),
ADD COLUMN     "pausedAt" TIMESTAMP(3),
ADD COLUMN     "pausedById" TEXT,
ADD COLUMN     "resumeDispatchClaimedAt" TIMESTAMP(3),
ADD COLUMN     "resumeDispatchPausedAt" TIMESTAMP(3),
ADD COLUMN     "resumeDispatchPendingAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "emailVerified" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE postmill."UsedCodes" ALTER COLUMN "orgId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "File" ADD COLUMN     "lastUsedAt" TIMESTAMP(3),
ADD COLUMN     "purgeClaimedAt" TIMESTAMP(3),
ADD COLUMN     "saveAttemptKey" TEXT,
ADD COLUMN     "storageIdentityKeys" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "storageProviderId" TEXT,
ADD COLUMN     "usageCount" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Credits" ADD COLUMN     "jobId" TEXT;

-- AlterTable
ALTER TABLE "Subscription" ADD COLUMN     "currentPeriodEnd" TIMESTAMP(3),
ADD COLUMN     "expiryCheckedAt" TIMESTAMP(3),
ADD COLUMN     "pendingApprovalPeriod" TEXT,
ADD COLUMN     "pendingApprovalTier" "SubscriptionTier",
ADD COLUMN     "pendingPeriod" TEXT,
ADD COLUMN     "providerSubscriptionRef" TEXT,
ADD COLUMN     "scheduleCheckedAt" TIMESTAMP(3),
ADD COLUMN     "staleStripeCheckedAt" TIMESTAMP(3),
ADD COLUMN     "trialEndsAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "StripeEvent" ADD COLUMN     "appliedAt" TIMESTAMP(3),
ADD COLUMN     "leaseUntil" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Integration" ADD COLUMN     "commentsRefreshNeeded" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE postmill."Post" ADD COLUMN     "additionalReleases" JSONB,
ADD COLUMN     "clientApprovedAt" TIMESTAMP(3),
ADD COLUMN     "clientApprovedBy" TEXT,
ADD COLUMN     "clientChangeNote" TEXT,
ADD COLUMN     "clientChangesRequestedAt" TIMESTAMP(3),
ADD COLUMN     "clientChangesRequestedBy" TEXT,
ADD COLUMN     "lastRepeatOccurrence" TIMESTAMP(3),
ADD COLUMN     "pausedAt" TIMESTAMP(3),
ADD COLUMN     "publishAttemptedAt" TIMESTAMP(3),
ADD COLUMN     "publishClaimedAt" TIMESTAMP(3),
ADD COLUMN     "publishRunId" TEXT,
ADD COLUMN     "repeatGeneration" INTEGER NOT NULL DEFAULT 0,
ALTER COLUMN "publishDate" DROP NOT NULL,
ALTER COLUMN "integrationId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "SocialComment" ADD COLUMN     "handledAt" TIMESTAMP(3),
ADD COLUMN     "handledById" TEXT;

-- AlterTable
ALTER TABLE "Notifications" ADD COLUMN     "recipientScoped" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "targetUserId" TEXT;

-- AlterTable
ALTER TABLE "NotificationRead" ADD COLUMN     "deletedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "NotificationDigestQueue" ADD COLUMN     "deliveryClaimToken" TEXT,
ADD COLUMN     "deliveryEnqueuedAt" TIMESTAMP(3),
ADD COLUMN     "deliveryId" TEXT,
ADD COLUMN     "deliveryLeaseUntil" TIMESTAMP(3);

-- AlterTable
ALTER TABLE postmill."AuditLog" ALTER COLUMN "organizationId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "OAuthAuthorization" ADD COLUMN     "previousRefreshToken" TEXT;

-- AlterTable
ALTER TABLE "InstanceIdentity" ADD COLUMN     "singletonKey" TEXT DEFAULT 'instance';

-- AlterTable
ALTER TABLE "TemplateStoreSubmission" ADD COLUMN     "cleanupErrorCode" TEXT,
ADD COLUMN     "reservedBytes" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "storeAccountId" TEXT,
ADD COLUMN     "storeOrigin" TEXT;

-- AlterTable
ALTER TABLE "AIBrandProfile" ADD COLUMN     "timezone" TEXT;

-- AlterTable
ALTER TABLE "AIMediaJob" ADD COLUMN     "creditDueAt" TIMESTAMP(3),
ADD COLUMN     "designId" TEXT,
ADD COLUMN     "designTarget" TEXT,
ADD COLUMN     "extraArtifactsJson" TEXT,
ADD COLUMN     "extraBatchPending" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "idempotencyKey" TEXT,
ADD COLUMN     "postCompletionState" TEXT;

-- AlterTable
ALTER TABLE "Campaign" ADD COLUMN     "brandId" TEXT,
ADD COLUMN     "copyCompletedAt" TIMESTAMP(3),
ADD COLUMN     "copyIdempotencyKey" TEXT;

-- AlterTable
ALTER TABLE "Design" ADD COLUMN     "folderId" TEXT,
ADD COLUMN     "isUserNamed" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "DesignTemplate" ADD COLUMN     "previewRevision" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "OrgPortabilityJob" ADD COLUMN     "claimToken" TEXT;

-- CreateTable
CREATE TABLE "RedeemedLifetimeCode" (
    "code" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RedeemedLifetimeCode_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "FileUsageEvent" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "fileId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "actionId" TEXT NOT NULL,
    "usedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FileUsageEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SubscriptionGrantIntent" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tier" "SubscriptionTier" NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "previousPaymentId" TEXT,
    "previousPaymentProvider" TEXT,
    "previousTier" TEXT,
    "previousProvider" TEXT,
    "vendorProvider" TEXT,
    "vendorCustomerRef" TEXT,
    "vendorCanceledAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SubscriptionGrantIntent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrganizationDeletionIntent" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "requestedByUserId" TEXT,
    "provider" TEXT,
    "customerRef" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "vendorCanceledAt" TIMESTAMP(3),
    "canceledSubscriptionId" TEXT,
    "canceledSubscriptionProvider" TEXT,
    "canceledSubscriptionRef" TEXT,
    "canceledSubscriptionIdentifier" TEXT,
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OrganizationDeletionIntent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SubscriptionCancellationFeedback" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "plan" "SubscriptionTier" NOT NULL,
    "reason" TEXT NOT NULL,
    "feedback" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SubscriptionCancellationFeedback_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentEventEffect" (
    "paymentEventId" TEXT NOT NULL,
    "effectKey" TEXT NOT NULL,
    "result" TEXT,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentEventEffect_pkey" PRIMARY KEY ("paymentEventId","effectKey")
);

-- CreateTable
CREATE TABLE "PaymentRefundDecision" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "chargeId" TEXT NOT NULL,
    "organizationId" TEXT,
    "cancelSubscription" BOOLEAN NOT NULL,
    "pending" BOOLEAN NOT NULL DEFAULT false,
    "attemptId" TEXT,
    "cancelled" BOOLEAN NOT NULL DEFAULT false,
    "cancellationError" TEXT,
    "subscriptionId" TEXT,
    "providerSubscriptionRef" TEXT,
    "subscriptionIdentifier" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PaymentRefundDecision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InboxSavedReply" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "brandId" TEXT,
    "name" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "createdById" TEXT,
    "usageCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "InboxSavedReply_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotificationDelivery" (
    "id" TEXT NOT NULL,
    "notificationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "readAt" TIMESTAMP(3),
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "NotificationDelivery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotificationDigestDelivery" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "html" TEXT,
    "category" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deliveryId" TEXT NOT NULL,
    "deliveryEnqueuedAt" TIMESTAMP(3),
    "deliveryClaimToken" TEXT,
    "deliveryLeaseUntil" TIMESTAMP(3),

    CONSTRAINT "NotificationDigestDelivery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AIBudgetReservation" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "provider" TEXT,
    "scope" TEXT NOT NULL,
    "amountUsd" DOUBLE PRECISION NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AIBudgetReservation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StorageCleanupTask" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "baseStorage" BOOLEAN NOT NULL DEFAULT false,
    "providerType" "StorageProviderType" NOT NULL,
    "providerVersion" TEXT NOT NULL DEFAULT 'v1',
    "credentials" TEXT,
    "region" TEXT,
    "bucket" TEXT,
    "endpoint" TEXT,
    "publicUrl" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StorageCleanupTask_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BrandHashtagSet" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "brandProfileId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "hashtags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BrandHashtagSet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AIRagSourceVersion" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "sourceType" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "version" BIGINT NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AIRagSourceVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CalendarShare" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "scope" "CalendarShareScope" NOT NULL,
    "scopeKey" TEXT NOT NULL,
    "campaignId" TEXT,
    "brandId" TEXT,
    "token" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "approvalsEnabled" BOOLEAN NOT NULL DEFAULT false,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CalendarShare_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FileUsageEvent_organizationId_fileId_idx" ON "FileUsageEvent"("organizationId", "fileId");

-- CreateIndex
CREATE INDEX "FileUsageEvent_fileId_idx" ON "FileUsageEvent"("fileId");

-- CreateIndex
CREATE INDEX "FileUsageEvent_usedAt_idx" ON "FileUsageEvent"("usedAt");

-- CreateIndex
CREATE UNIQUE INDEX "FileUsageEvent_organizationId_actionId_key" ON "FileUsageEvent"("organizationId", "actionId");

-- CreateIndex
CREATE UNIQUE INDEX "SubscriptionGrantIntent_organizationId_key" ON "SubscriptionGrantIntent"("organizationId");

-- CreateIndex
CREATE INDEX "SubscriptionGrantIntent_status_idx" ON "SubscriptionGrantIntent"("status");

-- CreateIndex
CREATE UNIQUE INDEX "OrganizationDeletionIntent_organizationId_key" ON "OrganizationDeletionIntent"("organizationId");

-- CreateIndex
CREATE INDEX "OrganizationDeletionIntent_status_idx" ON "OrganizationDeletionIntent"("status");

-- CreateIndex
CREATE INDEX "SubscriptionCancellationFeedback_organizationId_createdAt_idx" ON "SubscriptionCancellationFeedback"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "SubscriptionCancellationFeedback_userId_idx" ON "SubscriptionCancellationFeedback"("userId");

-- CreateIndex
CREATE INDEX "PaymentRefundDecision_organizationId_idx" ON "PaymentRefundDecision"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentRefundDecision_provider_chargeId_key" ON "PaymentRefundDecision"("provider", "chargeId");

-- CreateIndex
CREATE INDEX "InboxSavedReply_organizationId_idx" ON "InboxSavedReply"("organizationId");

-- CreateIndex
CREATE INDEX "InboxSavedReply_organizationId_brandId_idx" ON "InboxSavedReply"("organizationId", "brandId");

-- CreateIndex
CREATE INDEX "InboxSavedReply_deletedAt_idx" ON "InboxSavedReply"("deletedAt");

-- CreateIndex
CREATE INDEX "NotificationDelivery_userId_readAt_idx" ON "NotificationDelivery"("userId", "readAt");

-- CreateIndex
CREATE INDEX "NotificationDelivery_notificationId_idx" ON "NotificationDelivery"("notificationId");

-- CreateIndex
CREATE UNIQUE INDEX "NotificationDelivery_notificationId_userId_key" ON "NotificationDelivery"("notificationId", "userId");

-- CreateIndex
CREATE INDEX "NotificationDigestDelivery_userId_createdAt_idx" ON "NotificationDigestDelivery"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "NotificationDigestDelivery_organizationId_createdAt_idx" ON "NotificationDigestDelivery"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "NotificationDigestDelivery_deliveryId_idx" ON "NotificationDigestDelivery"("deliveryId");

-- CreateIndex
CREATE INDEX "AIBudgetReservation_organizationId_provider_expiresAt_idx" ON "AIBudgetReservation"("organizationId", "provider", "expiresAt");

-- CreateIndex
CREATE INDEX "AIBudgetReservation_expiresAt_idx" ON "AIBudgetReservation"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "StorageCleanupTask_dedupeKey_key" ON "StorageCleanupTask"("dedupeKey");

-- CreateIndex
CREATE INDEX "StorageCleanupTask_organizationId_idx" ON "StorageCleanupTask"("organizationId");

-- CreateIndex
CREATE INDEX "StorageCleanupTask_nextAttemptAt_idx" ON "StorageCleanupTask"("nextAttemptAt");

-- CreateIndex
CREATE INDEX "BrandHashtagSet_organizationId_brandProfileId_idx" ON "BrandHashtagSet"("organizationId", "brandProfileId");

-- CreateIndex
CREATE UNIQUE INDEX "BrandHashtagSet_brandProfileId_name_key" ON "BrandHashtagSet"("brandProfileId", "name");

-- CreateIndex
CREATE INDEX "AIRagSourceVersion_organizationId_idx" ON "AIRagSourceVersion"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "AIRagSourceVersion_organizationId_sourceType_sourceId_key" ON "AIRagSourceVersion"("organizationId", "sourceType", "sourceId");

-- CreateIndex
CREATE UNIQUE INDEX "CalendarShare_token_key" ON "CalendarShare"("token");

-- CreateIndex
CREATE INDEX "CalendarShare_organizationId_idx" ON "CalendarShare"("organizationId");

-- CreateIndex
CREATE INDEX "CalendarShare_expiresAt_idx" ON "CalendarShare"("expiresAt");

-- CreateIndex
CREATE INDEX "CalendarShare_campaignId_idx" ON "CalendarShare"("campaignId");

-- CreateIndex
CREATE INDEX "CalendarShare_brandId_idx" ON "CalendarShare"("brandId");

-- CreateIndex
CREATE UNIQUE INDEX "CalendarShare_organizationId_scopeKey_key" ON "CalendarShare"("organizationId", "scopeKey");

-- CreateIndex
CREATE UNIQUE INDEX "UsedCodes_code_key" ON "UsedCodes"("code");

-- CreateIndex
CREATE INDEX "File_path_idx" ON "File"("path");

-- CreateIndex
CREATE INDEX "File_thumbnail_idx" ON "File"("thumbnail");

-- CreateIndex
CREATE INDEX "File_storageIdentityKeys_idx" ON "File" USING GIN ("storageIdentityKeys");

-- CreateIndex
CREATE INDEX "File_organizationId_lastUsedAt_idx" ON "File"("organizationId", "lastUsedAt");

-- CreateIndex
CREATE INDEX "File_organizationId_usageCount_idx" ON "File"("organizationId", "usageCount");

-- CreateIndex
CREATE INDEX "File_storageProviderId_idx" ON "File"("storageProviderId");

-- CreateIndex
CREATE UNIQUE INDEX "File_organizationId_saveAttemptKey_key" ON "File"("organizationId", "saveAttemptKey");

-- CreateIndex
CREATE UNIQUE INDEX "Credits_jobId_type_key" ON "Credits"("jobId", "type");

-- CreateIndex
CREATE INDEX "Subscription_trialEndsAt_idx" ON "Subscription"("trialEndsAt");

-- CreateIndex
CREATE INDEX "Subscription_currentPeriodEnd_idx" ON "Subscription"("currentPeriodEnd");

-- CreateIndex
CREATE INDEX "Subscription_scheduleCheckedAt_idx" ON "Subscription"("scheduleCheckedAt");

-- CreateIndex
CREATE INDEX "Subscription_staleStripeCheckedAt_idx" ON "Subscription"("staleStripeCheckedAt");

-- CreateIndex
CREATE INDEX "Subscription_expiryCheckedAt_idx" ON "Subscription"("expiryCheckedAt");

-- CreateIndex
CREATE INDEX "Integration_commentsRefreshNeeded_idx" ON "Integration"("commentsRefreshNeeded");

-- CreateIndex
CREATE INDEX "Post_pausedAt_idx" ON "Post"("pausedAt");

-- CreateIndex
CREATE INDEX "SocialComment_platformCommentId_idx" ON "SocialComment"("platformCommentId");

-- CreateIndex
CREATE INDEX "SocialComment_handledById_idx" ON "SocialComment"("handledById");

-- CreateIndex
CREATE INDEX "Notifications_organizationId_targetUserId_createdAt_idx" ON "Notifications"("organizationId", "targetUserId", "createdAt");

-- CreateIndex
CREATE INDEX "NotificationDigestQueue_deliveryId_idx" ON "NotificationDigestQueue"("deliveryId");

-- CreateIndex
CREATE INDEX "OAuthAuthorization_previousRefreshToken_idx" ON "OAuthAuthorization"("previousRefreshToken");

-- CreateIndex
CREATE UNIQUE INDEX "InstanceIdentity_singletonKey_key" ON "InstanceIdentity"("singletonKey");

-- CreateIndex
CREATE INDEX "AIMediaJob_organizationId_designId_createdAt_idx" ON "AIMediaJob"("organizationId", "designId", "createdAt");

-- CreateIndex
CREATE INDEX "AIMediaJob_extraBatchPending_updatedAt_idx" ON "AIMediaJob"("extraBatchPending", "updatedAt");

-- CreateIndex
CREATE INDEX "AIMediaJob_postCompletionState_updatedAt_idx" ON "AIMediaJob"("postCompletionState", "updatedAt");

-- CreateIndex
CREATE INDEX "AIMediaJob_status_creditDueAt_idx" ON "AIMediaJob"("status", "creditDueAt");

-- CreateIndex
CREATE UNIQUE INDEX "AIMediaJob_organizationId_idempotencyKey_key" ON "AIMediaJob"("organizationId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "Campaign_brandId_idx" ON "Campaign"("brandId");

-- CreateIndex
CREATE UNIQUE INDEX "Campaign_organizationId_copyIdempotencyKey_key" ON "Campaign"("organizationId", "copyIdempotencyKey");

-- CreateIndex
CREATE INDEX "Design_folderId_idx" ON "Design"("folderId");

-- CreateIndex
CREATE UNIQUE INDEX "EmailLog_provider_providerMessageId_toAddress_key" ON "EmailLog"("provider", "providerMessageId", "toAddress");

-- AddForeignKey
ALTER TABLE "Organization" ADD CONSTRAINT "Organization_pausedById_fkey" FOREIGN KEY ("pausedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "File" ADD CONSTRAINT "File_storageProviderId_fkey" FOREIGN KEY ("storageProviderId") REFERENCES "StorageProviderConfig"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FileUsageEvent" ADD CONSTRAINT "FileUsageEvent_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FileUsageEvent" ADD CONSTRAINT "FileUsageEvent_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "File"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubscriptionGrantIntent" ADD CONSTRAINT "SubscriptionGrantIntent_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrganizationDeletionIntent" ADD CONSTRAINT "OrganizationDeletionIntent_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubscriptionCancellationFeedback" ADD CONSTRAINT "SubscriptionCancellationFeedback_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubscriptionCancellationFeedback" ADD CONSTRAINT "SubscriptionCancellationFeedback_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnalyticsAlertRule" ADD CONSTRAINT "AnalyticsAlertRule_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnalyticsShare" ADD CONSTRAINT "AnalyticsShare_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SocialComment" ADD CONSTRAINT "SocialComment_handledById_fkey" FOREIGN KEY ("handledById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InboxSavedReply" ADD CONSTRAINT "InboxSavedReply_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InboxSavedReply" ADD CONSTRAINT "InboxSavedReply_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "AIBrandProfile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InboxSavedReply" ADD CONSTRAINT "InboxSavedReply_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationDelivery" ADD CONSTRAINT "NotificationDelivery_notificationId_fkey" FOREIGN KEY ("notificationId") REFERENCES "Notifications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationDelivery" ADD CONSTRAINT "NotificationDelivery_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationDigestDelivery" ADD CONSTRAINT "NotificationDigestDelivery_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationDigestDelivery" ADD CONSTRAINT "NotificationDigestDelivery_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AIBudgetReservation" ADD CONSTRAINT "AIBudgetReservation_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BrandHashtagSet" ADD CONSTRAINT "BrandHashtagSet_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BrandHashtagSet" ADD CONSTRAINT "BrandHashtagSet_brandProfileId_fkey" FOREIGN KEY ("brandProfileId") REFERENCES "AIBrandProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AIRagSourceVersion" ADD CONSTRAINT "AIRagSourceVersion_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Campaign" ADD CONSTRAINT "Campaign_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "AIBrandProfile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarShare" ADD CONSTRAINT "CalendarShare_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarShare" ADD CONSTRAINT "CalendarShare_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarShare" ADD CONSTRAINT "CalendarShare_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "AIBrandProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Design" ADD CONSTRAINT "Design_folderId_fkey" FOREIGN KEY ("folderId") REFERENCES "FileFolder"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- ======================= Part 2: raw-SQL-only indexes from upstream migrations (not expressible in schema.prisma) =======================

-- 20261212020000_provider_config_single_active: at most one active provider config per organization.
CREATE UNIQUE INDEX "AIOrgProviderConfig_organizationId_active_key" ON "AIOrgProviderConfig" ("organizationId") WHERE "isActive" = true;

CREATE UNIQUE INDEX "MediaProviderConfig_organizationId_active_key" ON "MediaProviderConfig" ("organizationId") WHERE "isActive" = true;

CREATE UNIQUE INDEX "OrgShortLinkConfig_organizationId_active_key" ON "OrgShortLinkConfig" ("organizationId") WHERE "isActive" = true;

-- 20261212000000_reconcile_system_roles: one system role per key (organizationId is NULL for system roles, so the plain unique index does not catch it).
CREATE UNIQUE INDEX "AppRole_system_key_unique" ON "AppRole" ("key") WHERE "organizationId" IS NULL AND "isSystem" = true;

-- 20261207210001_post_integration_release_concurrent_idx: one post row per (channel, release id).
CREATE UNIQUE INDEX "Post_integrationId_releaseId_key" ON "Post" ("integrationId", "releaseId") WHERE "releaseId" IS NOT NULL AND "releaseId" <> 'missing';

-- 20261219120000_user_provider_identity_partial_unique: one Postmill user per real external provider subject (blank subjects ignored).
CREATE UNIQUE INDEX "User_providerName_providerId_key" ON "User" ("providerName", "providerId") WHERE "providerId" IS NOT NULL AND "providerId" <> '';

-- 20261219100000_file_ready_notice_pending_idx (LIKE 'claimed:%' written as its operator form ~~).
CREATE INDEX "File_readyNoticePending_createdAt_idx" ON "File" ("createdAt") WHERE "deletedAt" IS NULL AND ("metadata" -> 'readyNoticePending' = 'true'::jsonb OR "metadata" ->> 'readyNoticePending' ~~ 'claimed:%');

-- 20261220000030_file_storage_identity_keys_v5_idx
CREATE INDEX "File_storageIdentityKeys_v5_current_idx" ON "File" ("id") WHERE NOT ("storageIdentityKeys" @> ARRAY['storage-identity:v5']::text[]);

COMMIT;
