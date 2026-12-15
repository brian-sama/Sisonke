ALTER TABLE users ADD COLUMN IF NOT EXISTS guest_proof_hash varchar(64);
