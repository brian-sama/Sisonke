CREATE TABLE programme_counsellors (
  programme_id uuid NOT NULL REFERENCES programmes(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (programme_id,user_id)
);
--> statement-breakpoint
CREATE TABLE programme_referrals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  programme_id uuid NOT NULL REFERENCES programmes(id) ON DELETE CASCADE,
  participant_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  counsellor_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  requested_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  withdrawn_at timestamptz
);
--> statement-breakpoint
CREATE UNIQUE INDEX programme_referrals_open ON programme_referrals(programme_id,participant_id)
WHERE completed_at IS NULL AND withdrawn_at IS NULL;

--> statement-breakpoint
ALTER TABLE programmes ADD COLUMN reporting_hash text UNIQUE;
