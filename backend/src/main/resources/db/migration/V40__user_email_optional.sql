-- EyeOn V40: a user no longer needs an email (owner, 2026-12-26: parents have a mobile number,
-- not an email). An account must have one of the two, since that is what its owner signs in with.
-- The UNIQUE on email stays: PostgreSQL allows any number of NULLs in a unique column.
--
-- Rollback: give every user without an email one, then
--   ALTER TABLE users DROP CONSTRAINT users_email_or_phone;
--   ALTER TABLE users ALTER COLUMN email SET NOT NULL;

ALTER TABLE users ALTER COLUMN email DROP NOT NULL;

ALTER TABLE users ADD CONSTRAINT users_email_or_phone
    CHECK (email IS NOT NULL OR (phone IS NOT NULL AND btrim(phone) <> ''));
