-- =====================================================================
-- Login lockout (LogIn user story): 3 consecutive failed logins lock the
-- staff account for 15 minutes. staff had nowhere to count the failures.
--
-- Run once on databases created with the previous schema.sql. Databases
-- created from the current schema.sql already have the columns.
-- =====================================================================
USE carweb;

ALTER TABLE staff
  ADD COLUMN failed_attempts TINYINT UNSIGNED NOT NULL DEFAULT 0 AFTER role,
  ADD COLUMN locked_until    DATETIME NULL AFTER failed_attempts;
