DO $$ BEGIN CREATE TYPE circle_theme AS ENUM('grief','anxiety','exam-stress','loneliness','anger','sobriety'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
--> statement-breakpoint
DO $$ BEGIN CREATE TYPE outreach_segment AS ENUM('all','inactive','high-risk','age-group'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS circles(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),theme circle_theme NOT NULL,description_en text NOT NULL,description_sn text,description_nd text,max_members integer NOT NULL DEFAULT 8,created_at timestamp DEFAULT now());
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS circle_members(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),circle_id uuid NOT NULL REFERENCES circles(id) ON DELETE CASCADE,user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,joined_at timestamp DEFAULT now(),UNIQUE(circle_id,user_id));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS circle_messages(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),circle_id uuid NOT NULL REFERENCES circles(id) ON DELETE CASCADE,content text NOT NULL,created_at timestamp DEFAULT now());
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS trusted_contacts(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,name varchar(120) NOT NULL,phone varchar(50) NOT NULL,updated_at timestamp DEFAULT now());
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS resource_views(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),resource_id uuid NOT NULL REFERENCES resources(id) ON DELETE CASCADE,duration_seconds integer DEFAULT 0,created_at timestamp DEFAULT now());
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS outreach_campaigns(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),title varchar(255) NOT NULL,message text NOT NULL,segment outreach_segment NOT NULL,age_group varchar(20),scheduled_at timestamp,sent_at timestamp,created_by uuid REFERENCES users(id),created_at timestamp DEFAULT now());
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS ix_chat_messages_recent ON chatbot_messages(session_id,created_at DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS ix_case_messages_recent ON counseling_messages(case_id,created_at DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS ix_circle_messages_recent ON circle_messages(circle_id,created_at DESC);
