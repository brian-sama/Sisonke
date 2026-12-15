-- Existing history is untouched. Future rows require explicit opt-in.
ALTER TABLE "chatbot_sessions" ALTER COLUMN "storage_consent" SET DEFAULT false;
