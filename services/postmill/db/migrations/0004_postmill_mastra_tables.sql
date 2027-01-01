-- Postmill v2.0.0 agent-memory storage (Mastra, @mastra/pg 1.22.0) for the shared SmartVideo database, `postmill` schema (DDL only, no data statements).
-- WHY: v2 Mastra (libraries/nestjs-libraries/src/chat/mastra.store.ts) creates its `mastra_*` tables lazily at runtime. The runtime role
--   (postmill_runtime) correctly has no CREATE anywhere (and `public` must never be touched), so the thread list and agent memory failed with
--   "permission denied for schema public" (defect U1). Patch 0013 points the store at the `postmill` schema and disables its runtime init;
--   THIS file creates, once and as postmill_migrator, exactly what that init would have created.
-- DERIVED, NOT HAND-WRITTEN: upstream's own PostgresStore.init() was run as postmill_migrator (schemaName 'postmill') on a scratch database that had
--   0001..0003 applied; the resulting catalog was dumped (pg_dump --schema-only) and diffed against the pre-init dump by
--   services/postmill/db/derive/derive-0004.mjs. Result: 38 CREATE TABLE, 6 ADD COLUMN (all on mastra_scorers, a table 0001 created from the older
--   Prisma shape), 38 ADD CONSTRAINT (37 primary keys, 1 UNIQUE on mastra_workflow_snapshot), 58 CREATE [UNIQUE] INDEX (11 UNIQUE; 5 of them on the six
--   pre-existing tables, named postmill_mastra_* like the library names them, next to Prisma's public_mastra_* ones). No foreign keys, no enums, no sequences (ids are text).
-- NOT included on purpose (the guard allows none of them; see docs/postmill/DATABASE_MIGRATIONS.md, section "0004"):
--   * the function postmill.trigger_set_timestamps() and the trigger mastra_ai_spans_timestamps: observability storage, which Postmill does not use
--     (no Mastra observability is configured, nothing writes mastra_ai_spans), so no CREATE FUNCTION / CREATE TRIGGER has to be approved.
--   * ALTER TABLE mastra_workflow_snapshot REPLICA IDENTITY USING INDEX ...: only matters for logical replication, which this schema does not use.
--   * CREATE SCHEMA / GRANT: the schema exists (admin step) and postmill_runtime receives SELECT/INSERT/UPDATE/DELETE on every table the migrator creates
--     through the ALTER DEFAULT PRIVILEGES already in admin/00_prepare_postmill.sql (the guard forbids GRANT in a migration, exactly as for 0003).
-- Failure mode: one transaction. Any error rolls back every statement. Re-running after success fails at the first statement
--   (relation "mastra_agent_versions" already exists) and changes nothing.
-- Review with: node services/postmill/db/cli.mjs sql services/postmill/db/migrations/0004_postmill_mastra_tables.sql
BEGIN;
SET LOCAL search_path = postmill, extensions;

-- New tables created by @mastra/pg init() (38)
CREATE TABLE postmill.mastra_agent_versions (
    id text NOT NULL,
    "agentId" text NOT NULL,
    "versionNumber" integer NOT NULL,
    name text NOT NULL,
    description text,
    instructions text NOT NULL,
    model jsonb NOT NULL,
    tools jsonb,
    "defaultOptions" jsonb,
    workflows jsonb,
    agents jsonb,
    "integrationTools" jsonb,
    "toolProviders" jsonb,
    "inputProcessors" jsonb,
    "outputProcessors" jsonb,
    memory jsonb,
    scorers jsonb,
    "mcpClients" jsonb,
    "requestContextSchema" jsonb,
    workspace jsonb,
    skills jsonb,
    "skillsFormat" text,
    durable jsonb,
    browser jsonb,
    "changedFields" jsonb,
    "changeMessage" text,
    "createdAt" timestamp without time zone NOT NULL,
    "createdAtZ" timestamp with time zone DEFAULT now()
);

CREATE TABLE postmill.mastra_agents (
    id text NOT NULL,
    status text NOT NULL,
    "activeVersionId" text,
    "authorId" text,
    visibility text,
    metadata jsonb,
    "favoriteCount" integer,
    "createdAt" timestamp without time zone NOT NULL,
    "updatedAt" timestamp without time zone NOT NULL,
    "createdAtZ" timestamp with time zone DEFAULT now(),
    "updatedAtZ" timestamp with time zone DEFAULT now()
);

CREATE TABLE postmill.mastra_ai_spans (
    "traceId" text NOT NULL,
    "spanId" text NOT NULL,
    name text NOT NULL,
    "spanType" text NOT NULL,
    "isEvent" boolean NOT NULL,
    "startedAt" timestamp without time zone NOT NULL,
    "parentSpanId" text,
    "entityType" text,
    "entityId" text,
    "entityName" text,
    "parentEntityType" text,
    "parentEntityId" text,
    "parentEntityName" text,
    "rootEntityType" text,
    "rootEntityId" text,
    "rootEntityName" text,
    "userId" text,
    "organizationId" text,
    "resourceId" text,
    "runId" text,
    "sessionId" text,
    "threadId" text,
    "requestId" text,
    environment text,
    "serviceName" text,
    scope jsonb,
    "entityVersionId" text,
    "parentEntityVersionId" text,
    "rootEntityVersionId" text,
    "experimentId" text,
    source text,
    metadata jsonb,
    tags jsonb,
    attributes jsonb,
    links jsonb,
    input jsonb,
    output jsonb,
    error jsonb,
    "endedAt" timestamp without time zone,
    "requestContext" jsonb,
    "createdAt" timestamp without time zone NOT NULL,
    "updatedAt" timestamp without time zone,
    "startedAtZ" timestamp with time zone DEFAULT now(),
    "endedAtZ" timestamp with time zone DEFAULT now(),
    "createdAtZ" timestamp with time zone DEFAULT now(),
    "updatedAtZ" timestamp with time zone DEFAULT now()
);

CREATE TABLE postmill.mastra_background_tasks (
    id text NOT NULL,
    tool_call_id text NOT NULL,
    tool_name text NOT NULL,
    agent_id text NOT NULL,
    run_id text NOT NULL,
    thread_id text,
    resource_id text,
    status text NOT NULL,
    args jsonb NOT NULL,
    result jsonb,
    error jsonb,
    suspend_payload jsonb,
    retry_count integer NOT NULL,
    max_retries integer NOT NULL,
    timeout_ms integer NOT NULL,
    "createdAt" timestamp without time zone NOT NULL,
    "startedAt" timestamp without time zone,
    "suspendedAt" timestamp without time zone,
    "completedAt" timestamp without time zone,
    "createdAtZ" timestamp with time zone DEFAULT now(),
    "startedAtZ" timestamp with time zone DEFAULT now(),
    "suspendedAtZ" timestamp with time zone DEFAULT now(),
    "completedAtZ" timestamp with time zone DEFAULT now()
);

CREATE TABLE postmill.mastra_channel_config (
    platform text NOT NULL,
    data jsonb NOT NULL,
    "updatedAt" timestamp without time zone NOT NULL,
    "updatedAtZ" timestamp with time zone DEFAULT now()
);

CREATE TABLE postmill.mastra_channel_installations (
    id text NOT NULL,
    platform text NOT NULL,
    "agentId" text NOT NULL,
    status text NOT NULL,
    "webhookId" text,
    data jsonb NOT NULL,
    "configHash" text,
    error text,
    "createdAt" timestamp without time zone NOT NULL,
    "updatedAt" timestamp without time zone NOT NULL,
    "createdAtZ" timestamp with time zone DEFAULT now(),
    "updatedAtZ" timestamp with time zone DEFAULT now()
);

CREATE TABLE postmill.mastra_dataset_items (
    id text NOT NULL,
    "datasetId" text NOT NULL,
    "datasetVersion" integer NOT NULL,
    "externalId" text,
    "organizationId" text,
    "projectId" text,
    "validTo" integer,
    "isDeleted" boolean NOT NULL,
    input jsonb NOT NULL,
    "groundTruth" jsonb,
    "requestContext" jsonb,
    metadata jsonb,
    source jsonb,
    "expectedTrajectory" jsonb,
    "toolMocks" jsonb,
    "unmockedToolPolicy" text,
    "scorerIds" jsonb,
    "createdAt" timestamp without time zone NOT NULL,
    "updatedAt" timestamp without time zone NOT NULL,
    "createdAtZ" timestamp with time zone DEFAULT now(),
    "updatedAtZ" timestamp with time zone DEFAULT now()
);

CREATE TABLE postmill.mastra_dataset_versions (
    id text NOT NULL,
    "datasetId" text NOT NULL,
    version integer NOT NULL,
    "createdAt" timestamp without time zone NOT NULL,
    "createdAtZ" timestamp with time zone DEFAULT now()
);

CREATE TABLE postmill.mastra_datasets (
    id text NOT NULL,
    name text NOT NULL,
    description text,
    metadata jsonb,
    "inputSchema" jsonb,
    "groundTruthSchema" jsonb,
    "requestContextSchema" jsonb,
    tags jsonb,
    "targetType" text,
    "targetIds" jsonb,
    "scorerIds" jsonb,
    "organizationId" text,
    "projectId" text,
    "candidateKey" text,
    "candidateId" text,
    version integer NOT NULL,
    "createdAt" timestamp without time zone NOT NULL,
    "updatedAt" timestamp without time zone NOT NULL,
    "createdAtZ" timestamp with time zone DEFAULT now(),
    "updatedAtZ" timestamp with time zone DEFAULT now()
);

CREATE TABLE postmill.mastra_experiment_results (
    id text NOT NULL,
    "experimentId" text NOT NULL,
    "itemId" text NOT NULL,
    "itemDatasetVersion" integer,
    input jsonb NOT NULL,
    output jsonb,
    "groundTruth" jsonb,
    metadata jsonb,
    error jsonb,
    "startedAt" timestamp without time zone NOT NULL,
    "completedAt" timestamp without time zone NOT NULL,
    "retryCount" integer NOT NULL,
    attempt integer,
    "traceId" text,
    status text,
    tags jsonb,
    comment text,
    "toolMockReport" jsonb,
    "organizationId" text,
    "projectId" text,
    "createdAt" timestamp without time zone NOT NULL,
    "startedAtZ" timestamp with time zone DEFAULT now(),
    "completedAtZ" timestamp with time zone DEFAULT now(),
    "createdAtZ" timestamp with time zone DEFAULT now()
);

CREATE TABLE postmill.mastra_experiments (
    id text NOT NULL,
    name text,
    description text,
    metadata jsonb,
    provenance jsonb,
    "runnerAttestation" jsonb,
    "experimentSetId" text,
    "comparisonId" text,
    "variantId" text,
    "trialIndex" integer,
    "datasetId" text,
    "datasetVersion" integer,
    "targetType" text,
    "targetId" text,
    "scorerIds" jsonb,
    status text NOT NULL,
    "totalItems" integer NOT NULL,
    "succeededCount" integer NOT NULL,
    "failedCount" integer NOT NULL,
    "skippedCount" integer NOT NULL,
    "startedAt" timestamp without time zone,
    "completedAt" timestamp without time zone,
    "agentVersion" text,
    "organizationId" text,
    "projectId" text,
    "createdAt" timestamp without time zone NOT NULL,
    "updatedAt" timestamp without time zone NOT NULL,
    "startedAtZ" timestamp with time zone DEFAULT now(),
    "completedAtZ" timestamp with time zone DEFAULT now(),
    "createdAtZ" timestamp with time zone DEFAULT now(),
    "updatedAtZ" timestamp with time zone DEFAULT now()
);

CREATE TABLE postmill.mastra_favorites (
    "userId" text NOT NULL,
    "entityType" text NOT NULL,
    "entityId" text NOT NULL,
    "createdAt" timestamp without time zone NOT NULL,
    "createdAtZ" timestamp with time zone DEFAULT now()
);

CREATE TABLE postmill.mastra_knowledge_activity (
    id text NOT NULL,
    action text NOT NULL,
    "recordType" text NOT NULL,
    "recordId" text NOT NULL,
    scope jsonb NOT NULL,
    "scopeKey" text NOT NULL,
    "sourceThreadId" text,
    "createdAt" timestamp without time zone NOT NULL,
    "createdAtZ" timestamp with time zone DEFAULT now()
);

CREATE TABLE postmill.mastra_knowledge_cursors (
    "sourceThreadId" text NOT NULL,
    agent text NOT NULL,
    "lastKnowledgeId" text NOT NULL,
    "updatedAt" timestamp without time zone NOT NULL,
    "updatedAtZ" timestamp with time zone DEFAULT now()
);

CREATE TABLE postmill.mastra_knowledge_mentions (
    "sourceType" text NOT NULL,
    "sourceId" text NOT NULL,
    "recordId" text NOT NULL
);

CREATE TABLE postmill.mastra_knowledge_nodes (
    id text NOT NULL,
    type text NOT NULL,
    name text NOT NULL,
    "canonicalName" text NOT NULL,
    kind text,
    content text,
    scope jsonb NOT NULL,
    "scopeKey" text NOT NULL,
    version integer NOT NULL,
    "mergedInto" text,
    "createdAt" timestamp without time zone NOT NULL,
    "updatedAt" timestamp without time zone NOT NULL,
    "createdAtZ" timestamp with time zone DEFAULT now(),
    "updatedAtZ" timestamp with time zone DEFAULT now()
);

CREATE TABLE postmill.mastra_knowledge_records (
    id text NOT NULL,
    node text NOT NULL,
    text text NOT NULL,
    scope jsonb NOT NULL,
    "scopeKey" text NOT NULL,
    "sourceThreadId" text NOT NULL,
    "capturedAt" timestamp without time zone NOT NULL,
    "when" timestamp without time zone,
    "maxScope" text,
    metadata jsonb,
    "deletedAt" timestamp without time zone,
    "deletedBy" text,
    "capturedAtZ" timestamp with time zone DEFAULT now(),
    "whenZ" timestamp with time zone DEFAULT now(),
    "deletedAtZ" timestamp with time zone DEFAULT now()
);

CREATE TABLE postmill.mastra_knowledge_semantic_outbox (
    id text NOT NULL,
    "idempotencyKey" text NOT NULL,
    "documentId" text NOT NULL,
    "documentType" text NOT NULL,
    operation text NOT NULL,
    scope jsonb NOT NULL,
    "scopeKey" text NOT NULL,
    status text NOT NULL,
    attempts integer NOT NULL,
    "availableAt" timestamp without time zone NOT NULL,
    "claimedAt" timestamp without time zone,
    "claimedBy" text,
    "createdAt" timestamp without time zone NOT NULL,
    "completedAt" timestamp without time zone,
    "availableAtZ" timestamp with time zone DEFAULT now(),
    "claimedAtZ" timestamp with time zone DEFAULT now(),
    "createdAtZ" timestamp with time zone DEFAULT now(),
    "completedAtZ" timestamp with time zone DEFAULT now()
);

CREATE TABLE postmill.mastra_mcp_client_versions (
    id text NOT NULL,
    "mcpClientId" text NOT NULL,
    "versionNumber" integer NOT NULL,
    name text NOT NULL,
    description text,
    servers jsonb NOT NULL,
    "changedFields" jsonb,
    "changeMessage" text,
    "createdAt" timestamp without time zone NOT NULL,
    "createdAtZ" timestamp with time zone DEFAULT now()
);

CREATE TABLE postmill.mastra_mcp_clients (
    id text NOT NULL,
    status text NOT NULL,
    "activeVersionId" text,
    "authorId" text,
    metadata jsonb,
    "createdAt" timestamp without time zone NOT NULL,
    "updatedAt" timestamp without time zone NOT NULL,
    "createdAtZ" timestamp with time zone DEFAULT now(),
    "updatedAtZ" timestamp with time zone DEFAULT now()
);

CREATE TABLE postmill.mastra_mcp_server_versions (
    id text NOT NULL,
    "mcpServerId" text NOT NULL,
    "versionNumber" integer NOT NULL,
    name text NOT NULL,
    version text NOT NULL,
    description text,
    instructions text,
    repository jsonb,
    "releaseDate" text,
    "isLatest" boolean,
    "packageCanonical" text,
    tools jsonb,
    agents jsonb,
    workflows jsonb,
    "changedFields" jsonb,
    "changeMessage" text,
    "createdAt" timestamp without time zone NOT NULL,
    "createdAtZ" timestamp with time zone DEFAULT now()
);

CREATE TABLE postmill.mastra_mcp_servers (
    id text NOT NULL,
    status text NOT NULL,
    "activeVersionId" text,
    "authorId" text,
    metadata jsonb,
    "createdAt" timestamp without time zone NOT NULL,
    "updatedAt" timestamp without time zone NOT NULL,
    "createdAtZ" timestamp with time zone DEFAULT now(),
    "updatedAtZ" timestamp with time zone DEFAULT now()
);

CREATE TABLE postmill.mastra_notifications (
    id text NOT NULL,
    "threadId" text NOT NULL,
    source text NOT NULL,
    kind text NOT NULL,
    priority text NOT NULL,
    status text NOT NULL,
    summary text NOT NULL,
    payload jsonb,
    "resourceId" text,
    "agentId" text,
    "sourceId" text,
    "dedupeKey" text,
    "coalesceKey" text,
    "coalescedCount" integer NOT NULL,
    attributes jsonb,
    "createdAt" timestamp without time zone NOT NULL,
    "updatedAt" timestamp without time zone NOT NULL,
    "deliveredAt" timestamp without time zone,
    "seenAt" timestamp without time zone,
    "dismissedAt" timestamp without time zone,
    "archivedAt" timestamp without time zone,
    "discardedAt" timestamp without time zone,
    "deliverAt" timestamp without time zone,
    "summaryAt" timestamp without time zone,
    "deliveryReason" text,
    "deliveryAttempts" integer NOT NULL,
    "lastDeliveryAttemptAt" timestamp without time zone,
    "lastDeliveryError" text,
    "deliveredSignalId" text,
    "summarySignalId" text,
    metadata jsonb,
    "createdAtZ" timestamp with time zone DEFAULT now(),
    "updatedAtZ" timestamp with time zone DEFAULT now(),
    "deliveredAtZ" timestamp with time zone DEFAULT now(),
    "seenAtZ" timestamp with time zone DEFAULT now(),
    "dismissedAtZ" timestamp with time zone DEFAULT now(),
    "archivedAtZ" timestamp with time zone DEFAULT now(),
    "discardedAtZ" timestamp with time zone DEFAULT now(),
    "deliverAtZ" timestamp with time zone DEFAULT now(),
    "summaryAtZ" timestamp with time zone DEFAULT now(),
    "lastDeliveryAttemptAtZ" timestamp with time zone DEFAULT now()
);

CREATE TABLE postmill.mastra_observational_memory (
    id text NOT NULL,
    "lookupKey" text NOT NULL,
    scope text NOT NULL,
    "resourceId" text,
    "threadId" text,
    "activeObservations" text NOT NULL,
    "activeObservationsPendingUpdate" text,
    "originType" text NOT NULL,
    config text NOT NULL,
    "generationCount" integer NOT NULL,
    "lastObservedAt" timestamp without time zone,
    "lastReflectionAt" timestamp without time zone,
    "pendingMessageTokens" integer NOT NULL,
    "totalTokensObserved" integer NOT NULL,
    "observationTokenCount" integer NOT NULL,
    "isObserving" boolean NOT NULL,
    "isReflecting" boolean NOT NULL,
    "observedMessageIds" jsonb,
    "observedTimezone" text,
    "bufferedObservations" text,
    "bufferedObservationTokens" integer,
    "bufferedMessageIds" jsonb,
    "bufferedReflection" text,
    "bufferedReflectionTokens" integer,
    "bufferedReflectionInputTokens" integer,
    "reflectedObservationLineCount" integer,
    "bufferedObservationChunks" jsonb,
    "isBufferingObservation" boolean NOT NULL,
    "isBufferingReflection" boolean NOT NULL,
    "lastBufferedAtTokens" integer NOT NULL,
    "lastBufferedAtTime" timestamp without time zone,
    metadata jsonb,
    "createdAt" timestamp without time zone NOT NULL,
    "updatedAt" timestamp without time zone NOT NULL,
    "lastObservedAtZ" timestamp with time zone DEFAULT now(),
    "lastReflectionAtZ" timestamp with time zone DEFAULT now(),
    "lastBufferedAtTimeZ" timestamp with time zone DEFAULT now(),
    "createdAtZ" timestamp with time zone DEFAULT now(),
    "updatedAtZ" timestamp with time zone DEFAULT now()
);

CREATE TABLE postmill.mastra_prompt_block_versions (
    id text NOT NULL,
    "blockId" text NOT NULL,
    "versionNumber" integer NOT NULL,
    name text NOT NULL,
    description text,
    content text NOT NULL,
    rules jsonb,
    "requestContextSchema" jsonb,
    "changedFields" jsonb,
    "changeMessage" text,
    "createdAt" timestamp without time zone NOT NULL,
    "createdAtZ" timestamp with time zone DEFAULT now()
);

CREATE TABLE postmill.mastra_prompt_blocks (
    id text NOT NULL,
    status text NOT NULL,
    "activeVersionId" text,
    "authorId" text,
    metadata jsonb,
    "createdAt" timestamp without time zone NOT NULL,
    "updatedAt" timestamp without time zone NOT NULL,
    "createdAtZ" timestamp with time zone DEFAULT now(),
    "updatedAtZ" timestamp with time zone DEFAULT now()
);

CREATE TABLE postmill.mastra_schedule_triggers (
    id text NOT NULL,
    schedule_id text NOT NULL,
    run_id text,
    scheduled_fire_at bigint NOT NULL,
    actual_fire_at bigint NOT NULL,
    outcome text NOT NULL,
    error text,
    trigger_kind text NOT NULL,
    parent_trigger_id text,
    metadata jsonb
);

CREATE TABLE postmill.mastra_schedules (
    id text NOT NULL,
    target jsonb NOT NULL,
    cron text NOT NULL,
    timezone text,
    status text NOT NULL,
    next_fire_at bigint NOT NULL,
    last_fire_at bigint,
    last_run_id text,
    created_at bigint NOT NULL,
    updated_at bigint NOT NULL,
    metadata jsonb,
    owner_type text,
    owner_id text
);

CREATE TABLE postmill.mastra_scorer_definition_versions (
    id text NOT NULL,
    "scorerDefinitionId" text NOT NULL,
    "versionNumber" integer NOT NULL,
    name text NOT NULL,
    description text,
    type text NOT NULL,
    model jsonb,
    instructions text,
    "scoreRange" jsonb,
    "presetConfig" jsonb,
    "defaultSampling" jsonb,
    "changedFields" jsonb,
    "changeMessage" text,
    "createdAt" timestamp without time zone NOT NULL,
    "createdAtZ" timestamp with time zone DEFAULT now()
);

CREATE TABLE postmill.mastra_scorer_definitions (
    id text NOT NULL,
    status text NOT NULL,
    "activeVersionId" text,
    "authorId" text,
    "organizationId" text,
    "projectId" text,
    metadata jsonb,
    "createdAt" timestamp without time zone NOT NULL,
    "updatedAt" timestamp without time zone NOT NULL,
    "createdAtZ" timestamp with time zone DEFAULT now(),
    "updatedAtZ" timestamp with time zone DEFAULT now()
);

CREATE TABLE postmill.mastra_skill_blobs (
    hash text NOT NULL,
    content text NOT NULL,
    size integer NOT NULL,
    "mimeType" text,
    "createdAt" timestamp without time zone NOT NULL,
    "createdAtZ" timestamp with time zone DEFAULT now()
);

CREATE TABLE postmill.mastra_skill_versions (
    id text NOT NULL,
    "skillId" text NOT NULL,
    "versionNumber" integer NOT NULL,
    name text NOT NULL,
    description text NOT NULL,
    instructions text NOT NULL,
    license text,
    compatibility jsonb,
    source jsonb,
    "references" jsonb,
    scripts jsonb,
    assets jsonb,
    files jsonb,
    metadata jsonb,
    tree jsonb,
    "changedFields" jsonb,
    "changeMessage" text,
    "createdAt" timestamp without time zone NOT NULL,
    "createdAtZ" timestamp with time zone DEFAULT now()
);

CREATE TABLE postmill.mastra_skills (
    id text NOT NULL,
    status text NOT NULL,
    "activeVersionId" text,
    "authorId" text,
    visibility text,
    "favoriteCount" integer,
    "createdAt" timestamp without time zone NOT NULL,
    "updatedAt" timestamp without time zone NOT NULL,
    "createdAtZ" timestamp with time zone DEFAULT now(),
    "updatedAtZ" timestamp with time zone DEFAULT now()
);

CREATE TABLE postmill.mastra_thread_state (
    "threadId" text NOT NULL,
    type text NOT NULL,
    value jsonb NOT NULL,
    "createdAt" timestamp without time zone NOT NULL,
    "updatedAt" timestamp without time zone NOT NULL,
    "createdAtZ" timestamp with time zone DEFAULT now(),
    "updatedAtZ" timestamp with time zone DEFAULT now()
);

CREATE TABLE postmill.mastra_tool_provider_connections (
    "authorId" text NOT NULL,
    "providerId" text NOT NULL,
    "connectionId" text NOT NULL,
    toolkit text NOT NULL,
    label text,
    scope text NOT NULL,
    "createdAt" timestamp without time zone NOT NULL,
    "updatedAt" timestamp without time zone NOT NULL,
    "createdAtZ" timestamp with time zone DEFAULT now(),
    "updatedAtZ" timestamp with time zone DEFAULT now()
);

CREATE TABLE postmill.mastra_workflow_definitions (
    id text NOT NULL,
    description text,
    metadata jsonb,
    "inputSchema" jsonb NOT NULL,
    "outputSchema" jsonb NOT NULL,
    "stateSchema" jsonb,
    "requestContextSchema" jsonb,
    graph jsonb NOT NULL,
    status text NOT NULL,
    source text NOT NULL,
    "authorId" text,
    "createdAt" timestamp without time zone NOT NULL,
    "updatedAt" timestamp without time zone NOT NULL,
    "createdAtZ" timestamp with time zone DEFAULT now(),
    "updatedAtZ" timestamp with time zone DEFAULT now()
);

CREATE TABLE postmill.mastra_workspace_versions (
    id text NOT NULL,
    "workspaceId" text NOT NULL,
    "versionNumber" integer NOT NULL,
    name text NOT NULL,
    description text,
    filesystem jsonb,
    sandbox jsonb,
    mounts jsonb,
    search jsonb,
    skills jsonb,
    tools jsonb,
    "autoSync" boolean,
    "operationTimeout" integer,
    "changedFields" jsonb,
    "changeMessage" text,
    "createdAt" timestamp without time zone NOT NULL,
    "createdAtZ" timestamp with time zone DEFAULT now()
);

CREATE TABLE postmill.mastra_workspaces (
    id text NOT NULL,
    status text NOT NULL,
    "activeVersionId" text,
    "authorId" text,
    metadata jsonb,
    "createdAt" timestamp without time zone NOT NULL,
    "updatedAt" timestamp without time zone NOT NULL,
    "createdAtZ" timestamp with time zone DEFAULT now(),
    "updatedAtZ" timestamp with time zone DEFAULT now()
);

-- New columns on the tables 0001 already created (6)
ALTER TABLE postmill.mastra_scorers ADD COLUMN "batchId" text;

ALTER TABLE postmill.mastra_scorers ADD COLUMN "datasetId" text;

ALTER TABLE postmill.mastra_scorers ADD COLUMN "datasetItemId" text;

ALTER TABLE postmill.mastra_scorers ADD COLUMN "organizationId" text;

ALTER TABLE postmill.mastra_scorers ADD COLUMN "projectId" text;

ALTER TABLE postmill.mastra_scorers ADD COLUMN "requestContext" jsonb;

-- Primary keys and unique constraints (38)
ALTER TABLE ONLY postmill.mastra_agent_versions
    ADD CONSTRAINT mastra_agent_versions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY postmill.mastra_agents
    ADD CONSTRAINT mastra_agents_pkey PRIMARY KEY (id);

ALTER TABLE ONLY postmill.mastra_background_tasks
    ADD CONSTRAINT mastra_background_tasks_pkey PRIMARY KEY (id);

ALTER TABLE ONLY postmill.mastra_channel_config
    ADD CONSTRAINT mastra_channel_config_pkey PRIMARY KEY (platform);

ALTER TABLE ONLY postmill.mastra_channel_installations
    ADD CONSTRAINT mastra_channel_installations_pkey PRIMARY KEY (id);

ALTER TABLE ONLY postmill.mastra_dataset_items
    ADD CONSTRAINT mastra_dataset_items_pkey PRIMARY KEY (id, "datasetVersion");

ALTER TABLE ONLY postmill.mastra_dataset_versions
    ADD CONSTRAINT mastra_dataset_versions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY postmill.mastra_datasets
    ADD CONSTRAINT mastra_datasets_pkey PRIMARY KEY (id);

ALTER TABLE ONLY postmill.mastra_experiment_results
    ADD CONSTRAINT mastra_experiment_results_pkey PRIMARY KEY (id);

ALTER TABLE ONLY postmill.mastra_experiments
    ADD CONSTRAINT mastra_experiments_pkey PRIMARY KEY (id);

ALTER TABLE ONLY postmill.mastra_favorites
    ADD CONSTRAINT mastra_favorites_pkey PRIMARY KEY ("userId", "entityType", "entityId");

ALTER TABLE ONLY postmill.mastra_knowledge_activity
    ADD CONSTRAINT mastra_knowledge_activity_pkey PRIMARY KEY (id);

ALTER TABLE ONLY postmill.mastra_knowledge_cursors
    ADD CONSTRAINT mastra_knowledge_cursors_pkey PRIMARY KEY ("sourceThreadId", agent);

ALTER TABLE ONLY postmill.mastra_knowledge_mentions
    ADD CONSTRAINT mastra_knowledge_mentions_pkey PRIMARY KEY ("sourceType", "sourceId", "recordId");

ALTER TABLE ONLY postmill.mastra_knowledge_nodes
    ADD CONSTRAINT mastra_knowledge_nodes_pkey PRIMARY KEY (id);

ALTER TABLE ONLY postmill.mastra_knowledge_records
    ADD CONSTRAINT mastra_knowledge_records_pkey PRIMARY KEY (id);

ALTER TABLE ONLY postmill.mastra_knowledge_semantic_outbox
    ADD CONSTRAINT mastra_knowledge_semantic_outbox_pkey PRIMARY KEY (id);

ALTER TABLE ONLY postmill.mastra_mcp_client_versions
    ADD CONSTRAINT mastra_mcp_client_versions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY postmill.mastra_mcp_clients
    ADD CONSTRAINT mastra_mcp_clients_pkey PRIMARY KEY (id);

ALTER TABLE ONLY postmill.mastra_mcp_server_versions
    ADD CONSTRAINT mastra_mcp_server_versions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY postmill.mastra_mcp_servers
    ADD CONSTRAINT mastra_mcp_servers_pkey PRIMARY KEY (id);

ALTER TABLE ONLY postmill.mastra_observational_memory
    ADD CONSTRAINT mastra_observational_memory_pkey PRIMARY KEY (id);

ALTER TABLE ONLY postmill.mastra_prompt_block_versions
    ADD CONSTRAINT mastra_prompt_block_versions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY postmill.mastra_prompt_blocks
    ADD CONSTRAINT mastra_prompt_blocks_pkey PRIMARY KEY (id);

ALTER TABLE ONLY postmill.mastra_schedule_triggers
    ADD CONSTRAINT mastra_schedule_triggers_pkey PRIMARY KEY (id);

ALTER TABLE ONLY postmill.mastra_schedules
    ADD CONSTRAINT mastra_schedules_pkey PRIMARY KEY (id);

ALTER TABLE ONLY postmill.mastra_scorer_definition_versions
    ADD CONSTRAINT mastra_scorer_definition_versions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY postmill.mastra_scorer_definitions
    ADD CONSTRAINT mastra_scorer_definitions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY postmill.mastra_skill_blobs
    ADD CONSTRAINT mastra_skill_blobs_pkey PRIMARY KEY (hash);

ALTER TABLE ONLY postmill.mastra_skill_versions
    ADD CONSTRAINT mastra_skill_versions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY postmill.mastra_skills
    ADD CONSTRAINT mastra_skills_pkey PRIMARY KEY (id);

ALTER TABLE ONLY postmill.mastra_thread_state
    ADD CONSTRAINT mastra_thread_state_pkey PRIMARY KEY ("threadId", type);

ALTER TABLE ONLY postmill.mastra_tool_provider_connections
    ADD CONSTRAINT mastra_tool_provider_connections_pkey PRIMARY KEY ("authorId", "providerId", "connectionId");

ALTER TABLE ONLY postmill.mastra_workflow_definitions
    ADD CONSTRAINT mastra_workflow_definitions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY postmill.mastra_workspace_versions
    ADD CONSTRAINT mastra_workspace_versions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY postmill.mastra_workspaces
    ADD CONSTRAINT mastra_workspaces_pkey PRIMARY KEY (id);

ALTER TABLE ONLY postmill.mastra_ai_spans
    ADD CONSTRAINT postmill_mastra_ai_spans_traceid_spanid_pk PRIMARY KEY ("traceId", "spanId");

ALTER TABLE ONLY postmill.mastra_workflow_snapshot
    ADD CONSTRAINT postmill_mastra_workflow_snapshot_workflow_name_run_id_key UNIQUE (workflow_name, run_id);

-- Indexes (58)
CREATE INDEX idx_dataset_items_dataset_validto ON postmill.mastra_dataset_items USING btree ("datasetId", "validTo");

CREATE INDEX idx_dataset_items_dataset_validto_deleted ON postmill.mastra_dataset_items USING btree ("datasetId", "validTo", "isDeleted");

CREATE INDEX idx_dataset_items_dataset_version ON postmill.mastra_dataset_items USING btree ("datasetId", "datasetVersion");

CREATE INDEX idx_dataset_items_external_id_history ON postmill.mastra_dataset_items USING btree ("datasetId", "externalId", "datasetVersion");

CREATE INDEX idx_dataset_items_org_project ON postmill.mastra_dataset_items USING btree ("organizationId", "projectId");

CREATE INDEX idx_dataset_versions_dataset_version ON postmill.mastra_dataset_versions USING btree ("datasetId", version);

CREATE UNIQUE INDEX idx_dataset_versions_dataset_version_unique ON postmill.mastra_dataset_versions USING btree ("datasetId", version);

CREATE INDEX idx_datasets_candidate ON postmill.mastra_datasets USING btree ("candidateKey", "candidateId");

CREATE INDEX idx_datasets_org_project ON postmill.mastra_datasets USING btree ("organizationId", "projectId");

CREATE UNIQUE INDEX idx_experiment_results_exp_item_attempt ON postmill.mastra_experiment_results USING btree ("experimentId", "itemId", attempt);

CREATE INDEX idx_experiment_results_experimentid ON postmill.mastra_experiment_results USING btree ("experimentId");

CREATE INDEX idx_experiment_results_org_project ON postmill.mastra_experiment_results USING btree ("organizationId", "projectId");

CREATE INDEX idx_experiments_datasetid ON postmill.mastra_experiments USING btree ("datasetId");

CREATE INDEX idx_experiments_grouping ON postmill.mastra_experiments USING btree ("experimentSetId", "comparisonId", "variantId", "trialIndex");

CREATE INDEX idx_experiments_org_project ON postmill.mastra_experiments USING btree ("organizationId", "projectId");

CREATE INDEX idx_favorites_entity ON postmill.mastra_favorites USING btree ("entityType", "entityId");

CREATE INDEX idx_knowledge_activity_latest ON postmill.mastra_knowledge_activity USING btree (id DESC);

CREATE INDEX idx_knowledge_mentions_record ON postmill.mastra_knowledge_mentions USING btree ("recordId", "sourceType", "sourceId");

CREATE UNIQUE INDEX idx_knowledge_nodes_identity ON postmill.mastra_knowledge_nodes USING btree (type, "scopeKey", "canonicalName");

CREATE INDEX idx_knowledge_nodes_scope ON postmill.mastra_knowledge_nodes USING btree ("scopeKey", type);

CREATE INDEX idx_knowledge_outbox_claim ON postmill.mastra_knowledge_semantic_outbox USING btree (status, "availableAt", "createdAt");

CREATE UNIQUE INDEX idx_knowledge_outbox_idempotency ON postmill.mastra_knowledge_semantic_outbox USING btree ("idempotencyKey");

CREATE INDEX idx_knowledge_records_node_latest ON postmill.mastra_knowledge_records USING btree (node, id DESC);

CREATE INDEX idx_knowledge_records_thread_latest ON postmill.mastra_knowledge_records USING btree ("sourceThreadId", id DESC);

CREATE INDEX idx_om_lookup_key ON postmill.mastra_observational_memory USING btree ("lookupKey");

CREATE INDEX postmill_idx_channel_installations_platform_agent ON postmill.mastra_channel_installations USING btree (platform, "agentId");

CREATE UNIQUE INDEX postmill_idx_channel_installations_webhook ON postmill.mastra_channel_installations USING btree ("webhookId");

CREATE INDEX postmill_idx_mastra_schedule_triggers_schedule_fire ON postmill.mastra_schedule_triggers USING btree (schedule_id, actual_fire_at DESC);

CREATE INDEX postmill_idx_mastra_schedules_status_next_fire ON postmill.mastra_schedules USING btree (status, next_fire_at);

CREATE UNIQUE INDEX postmill_idx_mcp_client_versions_client_version ON postmill.mastra_mcp_client_versions USING btree ("mcpClientId", "versionNumber");

CREATE UNIQUE INDEX postmill_idx_mcp_server_versions_server_version ON postmill.mastra_mcp_server_versions USING btree ("mcpServerId", "versionNumber");

CREATE INDEX postmill_idx_notifications_coalescing ON postmill.mastra_notifications USING btree ("threadId", source, kind, status, "agentId", "resourceId", "dedupeKey", "coalesceKey");

CREATE INDEX postmill_idx_notifications_due ON postmill.mastra_notifications USING btree (status, "deliverAt", "summaryAt");

CREATE INDEX postmill_idx_notifications_thread_status_updated ON postmill.mastra_notifications USING btree ("threadId", status, "updatedAt");

CREATE UNIQUE INDEX postmill_idx_prompt_block_versions_block_version ON postmill.mastra_prompt_block_versions USING btree ("blockId", "versionNumber");

CREATE UNIQUE INDEX postmill_idx_scorer_definition_versions_def_version ON postmill.mastra_scorer_definition_versions USING btree ("scorerDefinitionId", "versionNumber");

CREATE UNIQUE INDEX postmill_idx_skill_versions_skill_version ON postmill.mastra_skill_versions USING btree ("skillId", "versionNumber");

CREATE INDEX postmill_idx_tool_provider_connections_author ON postmill.mastra_tool_provider_connections USING btree ("authorId", "providerId", toolkit);

CREATE INDEX postmill_idx_workflow_definitions_status ON postmill.mastra_workflow_definitions USING btree (status);

CREATE UNIQUE INDEX postmill_idx_workspace_versions_workspace_version ON postmill.mastra_workspace_versions USING btree ("workspaceId", "versionNumber");

CREATE INDEX postmill_mastra_ai_spans_entitytype_entityid_idx ON postmill.mastra_ai_spans USING btree ("entityType", "entityId");

CREATE INDEX postmill_mastra_ai_spans_entitytype_entityname_idx ON postmill.mastra_ai_spans USING btree ("entityType", "entityName");

CREATE INDEX postmill_mastra_ai_spans_metadata_gin_idx ON postmill.mastra_ai_spans USING gin (metadata);

CREATE INDEX postmill_mastra_ai_spans_name_idx ON postmill.mastra_ai_spans USING btree (name);

CREATE INDEX postmill_mastra_ai_spans_orgid_userid_idx ON postmill.mastra_ai_spans USING btree ("organizationId", "userId");

CREATE INDEX postmill_mastra_ai_spans_parentspanid_startedat_idx ON postmill.mastra_ai_spans USING btree ("parentSpanId", "startedAt" DESC);

CREATE INDEX postmill_mastra_ai_spans_root_spans_idx ON postmill.mastra_ai_spans USING btree ("startedAt" DESC) WHERE "parentSpanId" IS NULL;

CREATE INDEX postmill_mastra_ai_spans_spantype_startedat_idx ON postmill.mastra_ai_spans USING btree ("spanType", "startedAt" DESC);

CREATE INDEX postmill_mastra_ai_spans_tags_gin_idx ON postmill.mastra_ai_spans USING gin (tags);

CREATE INDEX postmill_mastra_ai_spans_traceid_startedat_idx ON postmill.mastra_ai_spans USING btree ("traceId", "startedAt" DESC);

CREATE INDEX postmill_mastra_bg_tasks_agent_status_idx ON postmill.mastra_background_tasks USING btree (agent_id, status);

CREATE INDEX postmill_mastra_bg_tasks_status_created_at_idx ON postmill.mastra_background_tasks USING btree (status, "createdAt");

CREATE INDEX postmill_mastra_bg_tasks_thread_idx ON postmill.mastra_background_tasks USING btree (thread_id, "createdAt");

CREATE INDEX postmill_mastra_bg_tasks_tool_call_idx ON postmill.mastra_background_tasks USING btree (tool_call_id);

CREATE INDEX postmill_mastra_messages_thread_id_createdat_idx ON postmill.mastra_messages USING btree (thread_id, "createdAt" DESC);

CREATE INDEX postmill_mastra_scores_trace_id_span_id_created_at_idx ON postmill.mastra_scorers USING btree ("traceId", "spanId", "createdAt" DESC);

CREATE INDEX postmill_mastra_threads_resourceid_createdat_idx ON postmill.mastra_threads USING btree ("resourceId", "createdAt" DESC);

CREATE INDEX postmill_mastra_workflow_snapshot_name_createdat_idx ON postmill.mastra_workflow_snapshot USING btree (workflow_name, "createdAt" DESC);

COMMIT;
