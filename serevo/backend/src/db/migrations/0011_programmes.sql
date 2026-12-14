CREATE TABLE organisations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name varchar(120) NOT NULL,
  owner_id uuid NOT NULL REFERENCES users(id)
);
--> statement-breakpoint
CREATE TABLE programmes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name varchar(120) NOT NULL,
  organisation_id uuid NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  invite_code uuid NOT NULL UNIQUE DEFAULT gen_random_uuid()
);
--> statement-breakpoint
CREATE TABLE programme_enrolments (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  programme_id uuid NOT NULL REFERENCES programmes(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, programme_id)
);
