-- ROLLBACK of 0003_postmill_v2_delta.sql. NOT a migration: kept out of services/postmill/db/migrations/ and out of the guard on purpose
-- (it drops objects, which the guard forbids). Admin-only, reviewed by hand, and ONLY safe while the v2 tables and columns hold no data
-- (every postmill table is empty today). Run as postmill_migrator (owner of every object) in one transaction:
--   psql -v ON_ERROR_STOP=1 -X -f 0003_rollback_while_empty.sql
-- If any v2 table or column has data, take a backup first: this DELETES it. SET NOT NULL fails (and rolls everything back) if rows were
-- written with NULL in Post.publishDate / Post.integrationId / UsedCodes.orgId / AuditLog.organizationId, which is upstream's own rollback caveat.
-- The enum label "CreationMethod"."IMPORT" CANNOT be removed (PostgreSQL has no DROP VALUE); the unused label is harmless to the pin code.
-- Rehearsed: evidence/v2-db-delta/rehearsal-0003.txt, section "rollback" (catalog after rollback equals the catalog before 0003, except that label; 0003 then re-applies cleanly).
BEGIN;
SET LOCAL search_path = postmill, extensions;

-- 1. Restore NOT NULL (fails if NULLs exist)
ALTER TABLE postmill."UsedCodes" ALTER COLUMN "orgId" SET NOT NULL;
ALTER TABLE postmill."Post" ALTER COLUMN "publishDate" SET NOT NULL;
ALTER TABLE postmill."Post" ALTER COLUMN "integrationId" SET NOT NULL;
ALTER TABLE postmill."AuditLog" ALTER COLUMN "organizationId" SET NOT NULL;

-- 2. Drop the indexes that 0003 created on pre-existing tables (IF EXISTS: dropping a column in step 3 also removes indexes that contain it)
DROP INDEX IF EXISTS postmill."AIOrgProviderConfig_organizationId_active_key";
DROP INDEX IF EXISTS postmill."MediaProviderConfig_organizationId_active_key";
DROP INDEX IF EXISTS postmill."OrgShortLinkConfig_organizationId_active_key";
DROP INDEX IF EXISTS postmill."AppRole_system_key_unique";
DROP INDEX IF EXISTS postmill."Post_integrationId_releaseId_key";
DROP INDEX IF EXISTS postmill."User_providerName_providerId_key";
DROP INDEX IF EXISTS postmill."File_readyNoticePending_createdAt_idx";
DROP INDEX IF EXISTS postmill."File_storageIdentityKeys_v5_current_idx";
DROP INDEX IF EXISTS postmill."UsedCodes_code_key";
DROP INDEX IF EXISTS postmill."File_path_idx";
DROP INDEX IF EXISTS postmill."File_thumbnail_idx";
DROP INDEX IF EXISTS postmill."File_storageIdentityKeys_idx";
DROP INDEX IF EXISTS postmill."File_organizationId_lastUsedAt_idx";
DROP INDEX IF EXISTS postmill."File_organizationId_usageCount_idx";
DROP INDEX IF EXISTS postmill."File_storageProviderId_idx";
DROP INDEX IF EXISTS postmill."File_organizationId_saveAttemptKey_key";
DROP INDEX IF EXISTS postmill."Credits_jobId_type_key";
DROP INDEX IF EXISTS postmill."Subscription_trialEndsAt_idx";
DROP INDEX IF EXISTS postmill."Subscription_currentPeriodEnd_idx";
DROP INDEX IF EXISTS postmill."Subscription_scheduleCheckedAt_idx";
DROP INDEX IF EXISTS postmill."Subscription_staleStripeCheckedAt_idx";
DROP INDEX IF EXISTS postmill."Subscription_expiryCheckedAt_idx";
DROP INDEX IF EXISTS postmill."Integration_commentsRefreshNeeded_idx";
DROP INDEX IF EXISTS postmill."Post_pausedAt_idx";
DROP INDEX IF EXISTS postmill."SocialComment_platformCommentId_idx";
DROP INDEX IF EXISTS postmill."SocialComment_handledById_idx";
DROP INDEX IF EXISTS postmill."Notifications_organizationId_targetUserId_createdAt_idx";
DROP INDEX IF EXISTS postmill."NotificationDigestQueue_deliveryId_idx";
DROP INDEX IF EXISTS postmill."OAuthAuthorization_previousRefreshToken_idx";
DROP INDEX IF EXISTS postmill."InstanceIdentity_singletonKey_key";
DROP INDEX IF EXISTS postmill."AIMediaJob_organizationId_designId_createdAt_idx";
DROP INDEX IF EXISTS postmill."AIMediaJob_extraBatchPending_updatedAt_idx";
DROP INDEX IF EXISTS postmill."AIMediaJob_postCompletionState_updatedAt_idx";
DROP INDEX IF EXISTS postmill."AIMediaJob_status_creditDueAt_idx";
DROP INDEX IF EXISTS postmill."AIMediaJob_organizationId_idempotencyKey_key";
DROP INDEX IF EXISTS postmill."Campaign_brandId_idx";
DROP INDEX IF EXISTS postmill."Campaign_organizationId_copyIdempotencyKey_key";
DROP INDEX IF EXISTS postmill."Design_folderId_idx";
DROP INDEX IF EXISTS postmill."EmailLog_provider_providerMessageId_toAddress_key";

-- 3a. Drop the two new foreign keys that sit on PRE-EXISTING columns (AnalyticsShare / AnalyticsAlertRule -> Organization)
ALTER TABLE postmill."AnalyticsAlertRule" DROP CONSTRAINT IF EXISTS "AnalyticsAlertRule_organizationId_fkey";
ALTER TABLE postmill."AnalyticsShare" DROP CONSTRAINT IF EXISTS "AnalyticsShare_organizationId_fkey";

-- 3b. Drop the 15 new tables (one statement: they reference each other) and the 68 added columns (their foreign keys and indexes go with them)
DROP TABLE postmill."RedeemedLifetimeCode", postmill."FileUsageEvent", postmill."SubscriptionGrantIntent", postmill."OrganizationDeletionIntent", postmill."SubscriptionCancellationFeedback", postmill."PaymentEventEffect", postmill."PaymentRefundDecision", postmill."InboxSavedReply", postmill."NotificationDelivery", postmill."NotificationDigestDelivery", postmill."AIBudgetReservation", postmill."StorageCleanupTask", postmill."BrandHashtagSet", postmill."AIRagSourceVersion", postmill."CalendarShare";
ALTER TABLE postmill."Organization" DROP COLUMN "commentDigestLastNotifiedAt", DROP COLUMN "pausedAt", DROP COLUMN "pausedById", DROP COLUMN "resumeDispatchClaimedAt", DROP COLUMN "resumeDispatchPausedAt", DROP COLUMN "resumeDispatchPendingAt";
ALTER TABLE postmill."User" DROP COLUMN "emailVerified";
ALTER TABLE postmill."File" DROP COLUMN "lastUsedAt", DROP COLUMN "purgeClaimedAt", DROP COLUMN "saveAttemptKey", DROP COLUMN "storageIdentityKeys", DROP COLUMN "storageProviderId", DROP COLUMN "usageCount";
ALTER TABLE postmill."Credits" DROP COLUMN "jobId";
ALTER TABLE postmill."Subscription" DROP COLUMN "currentPeriodEnd", DROP COLUMN "expiryCheckedAt", DROP COLUMN "pendingApprovalPeriod", DROP COLUMN "pendingApprovalTier", DROP COLUMN "pendingPeriod", DROP COLUMN "providerSubscriptionRef", DROP COLUMN "scheduleCheckedAt", DROP COLUMN "staleStripeCheckedAt", DROP COLUMN "trialEndsAt";
ALTER TABLE postmill."StripeEvent" DROP COLUMN "appliedAt", DROP COLUMN "leaseUntil";
ALTER TABLE postmill."Integration" DROP COLUMN "commentsRefreshNeeded";
ALTER TABLE postmill."Post" DROP COLUMN "additionalReleases", DROP COLUMN "clientApprovedAt", DROP COLUMN "clientApprovedBy", DROP COLUMN "clientChangeNote", DROP COLUMN "clientChangesRequestedAt", DROP COLUMN "clientChangesRequestedBy", DROP COLUMN "lastRepeatOccurrence", DROP COLUMN "pausedAt", DROP COLUMN "publishAttemptedAt", DROP COLUMN "publishClaimedAt", DROP COLUMN "publishRunId", DROP COLUMN "repeatGeneration";
ALTER TABLE postmill."SocialComment" DROP COLUMN "handledAt", DROP COLUMN "handledById";
ALTER TABLE postmill."Notifications" DROP COLUMN "recipientScoped", DROP COLUMN "targetUserId";
ALTER TABLE postmill."NotificationRead" DROP COLUMN "deletedAt";
ALTER TABLE postmill."NotificationDigestQueue" DROP COLUMN "deliveryClaimToken", DROP COLUMN "deliveryEnqueuedAt", DROP COLUMN "deliveryId", DROP COLUMN "deliveryLeaseUntil";
ALTER TABLE postmill."OAuthAuthorization" DROP COLUMN "previousRefreshToken";
ALTER TABLE postmill."InstanceIdentity" DROP COLUMN "singletonKey";
ALTER TABLE postmill."TemplateStoreSubmission" DROP COLUMN "cleanupErrorCode", DROP COLUMN "reservedBytes", DROP COLUMN "storeAccountId", DROP COLUMN "storeOrigin";
ALTER TABLE postmill."AIBrandProfile" DROP COLUMN "timezone";
ALTER TABLE postmill."AIMediaJob" DROP COLUMN "creditDueAt", DROP COLUMN "designId", DROP COLUMN "designTarget", DROP COLUMN "extraArtifactsJson", DROP COLUMN "extraBatchPending", DROP COLUMN "idempotencyKey", DROP COLUMN "postCompletionState";
ALTER TABLE postmill."Campaign" DROP COLUMN "brandId", DROP COLUMN "copyCompletedAt", DROP COLUMN "copyIdempotencyKey";
ALTER TABLE postmill."Design" DROP COLUMN "folderId", DROP COLUMN "isUserNamed";
ALTER TABLE postmill."DesignTemplate" DROP COLUMN "previewRevision";
ALTER TABLE postmill."OrgPortabilityJob" DROP COLUMN "claimToken";

-- 4. Drop the new enum type, then recreate the two non-unique indexes that 0003 replaced
DROP TYPE postmill."CalendarShareScope";
CREATE INDEX "UsedCodes_code_idx" ON postmill."UsedCodes"("code");
CREATE INDEX "EmailLog_provider_providerMessageId_idx" ON postmill."EmailLog"("provider", "providerMessageId");

COMMIT;
