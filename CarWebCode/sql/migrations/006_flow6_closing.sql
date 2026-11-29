-- =====================================================================
-- Flow 6, closing a trade (US-17, US-18, US-19): payment reference, the
-- negotiated price mark, the manager's comments and reasons, the dates of
-- each step, and the counters that give contract and receipt numbers.
--
-- Run once on databases created with the previous schema.sql. Databases
-- created from the current schema.sql already have these changes.
-- =====================================================================
USE carweb;

ALTER TABLE trades
  ADD COLUMN payment_reference VARCHAR(100) NULL AFTER payment_method,
  ADD COLUMN price_override    BOOLEAN      NOT NULL DEFAULT FALSE AFTER price,
  ADD COLUMN manager_comments  VARCHAR(500) NULL,
  ADD COLUMN rejection_reason  VARCHAR(500) NULL,
  ADD COLUMN cancel_reason     VARCHAR(500) NULL,
  ADD COLUMN registered_at     DATETIME     NULL,
  ADD COLUMN decided_at        DATETIME     NULL;

-- Last number given per document type and year (CT-2026-0001, RC-2026-0001).
CREATE TABLE document_counters (
  counter_name  ENUM('contract','receipt') NOT NULL,
  counter_year  SMALLINT     NOT NULL,
  last_number   INT UNSIGNED NOT NULL DEFAULT 0,
  CONSTRAINT pk_document_counters PRIMARY KEY (counter_name, counter_year)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci
  COMMENT = 'Last contract and receipt number given, per year';

-- The counters start after the numbers already in use, so the next
-- contract or receipt never repeats one (CT-AAAA-NNNN: year at 4-7, number from 9).
INSERT INTO document_counters (counter_name, counter_year, last_number)
SELECT 'contract', CAST(SUBSTRING(contract_number, 4, 4) AS UNSIGNED), MAX(CAST(SUBSTRING(contract_number, 9) AS UNSIGNED))
  FROM contracts GROUP BY CAST(SUBSTRING(contract_number, 4, 4) AS UNSIGNED);
INSERT INTO document_counters (counter_name, counter_year, last_number)
SELECT 'receipt', CAST(SUBSTRING(receipt_number, 4, 4) AS UNSIGNED), MAX(CAST(SUBSTRING(receipt_number, 9) AS UNSIGNED))
  FROM receipts GROUP BY CAST(SUBSTRING(receipt_number, 4, 4) AS UNSIGNED);
