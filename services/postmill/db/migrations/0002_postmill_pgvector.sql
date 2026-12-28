-- Postmill pgvector side table (the out-of-band table upstream used to create at runtime with CREATE EXTENSION / CREATE TABLE).
-- Reviewed migration, applied once by postmill_migrator. pgvector already lives in the `extensions` schema; this file does NOT
-- create, move or alter the extension. Every vector reference is schema-qualified because Prisma forces search_path = "postmill".
-- Dimension 1536 = upstream's DEFAULT_EMBEDDING_DIMENSION. Another dimension needs its own reviewed migration.
BEGIN;
SET LOCAL search_path = postmill, extensions;
CREATE TABLE "AIContentEmbedding" (
  "contentIndexId" text PRIMARY KEY REFERENCES "AIContentIndex"(id) ON DELETE CASCADE,
  "organizationId" text NOT NULL,
  "embedding" extensions.vector(1536) NOT NULL
);
CREATE INDEX idx_ai_content_embedding_org ON "AIContentEmbedding"("organizationId");
CREATE INDEX idx_ai_content_embedding_hnsw ON "AIContentEmbedding" USING hnsw ("embedding" extensions.vector_cosine_ops) WITH (m = 16, ef_construction = 200);
COMMIT;
