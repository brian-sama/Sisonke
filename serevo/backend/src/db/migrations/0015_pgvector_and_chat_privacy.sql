-- Migration 0015: Hybrid RAG (pgvector + BGE-M3 embeddings) & encrypted, consent-based chat storage

DO $$
BEGIN
  CREATE EXTENSION IF NOT EXISTS vector;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'pgvector extension is unavailable on this PostgreSQL instance; falling back to jsonb/BM25 retrieval.';
END $$;
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "knowledge_embeddings" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "doc_id" varchar(160) NOT NULL UNIQUE,
  "doc_type" varchar(30) NOT NULL,
  "title" varchar(255) NOT NULL,
  "category" varchar(80) NOT NULL,
  "content" text NOT NULL,
  "tags" varchar(255)[],
  "content_hash" varchar(64) NOT NULL,
  "embedding_model" varchar(80) DEFAULT 'bge-m3' NOT NULL,
  "embedding_json" jsonb,
  "created_at" timestamp DEFAULT now(),
  "updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'vector') THEN
    IF NOT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'knowledge_embeddings' AND column_name = 'embedding'
    ) THEN
      ALTER TABLE "knowledge_embeddings" ADD COLUMN "embedding" vector(1024);
    END IF;
    CREATE INDEX IF NOT EXISTS "knowledge_embeddings_hnsw_idx"
      ON "knowledge_embeddings" USING hnsw ("embedding" vector_cosine_ops);
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Skipped pgvector column/index creation: %', SQLERRM;
END $$;
--> statement-breakpoint

ALTER TABLE "user_profiles" ADD COLUMN IF NOT EXISTS "chat_storage_consent" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "chatbot_sessions" ADD COLUMN IF NOT EXISTS "storage_consent" boolean DEFAULT true NOT NULL;
--> statement-breakpoint
ALTER TABLE "chatbot_sessions" ADD COLUMN IF NOT EXISTS "is_encrypted" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "chatbot_messages" ADD COLUMN IF NOT EXISTS "is_encrypted" boolean DEFAULT false NOT NULL;
