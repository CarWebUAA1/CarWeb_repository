-- =====================================================================
-- Flow 4 (US-09 Request to buy a car): the customer chooses how to pay.
-- trades had nowhere to store it. Required on Purchase trades (validated in
-- the backend) and NULL on Sale trades.
--
-- Run once on databases created with the previous schema.sql. Databases
-- created from the current schema.sql already have the column.
-- =====================================================================
USE carweb;

ALTER TABLE trades
  ADD COLUMN payment_method ENUM('Cash','Bank transfer','Financing') NULL AFTER trade_type;
