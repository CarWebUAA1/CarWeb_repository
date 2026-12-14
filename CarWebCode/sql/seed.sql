-- =====================================================================
-- CarWeb: test data. Run after schema.sql ("Execute All").
--
-- Staff password hashes are bcrypt (cost 12) of the development password
-- "DevPassword123!". Never use these accounts or this password in production.
--
-- Rows: 2 staff (1 Manager, 1 Employee), 50 cars, 5 spare parts,
-- 5 stock movements, 10 appointments of 4 customers, 2 test drives,
-- 3 inspections, 3 trades, 9 documents, 2 contracts, 2 receipts,
-- 3 price breakdowns (one per trade: trade_id is UNIQUE) and 2 counters.
--
-- Story told by the data:
--   * Laura (3 appointments): viewed car 1, bought car 5 -> trade 1 (Purchase, Completed);
--     asked to test drive car 10, not scheduled yet
--   * Carlos (3 appointments): test drove car 2 -> test drive 1; will view car 3;
--     cancelled his visit to see car 20
--   * Sofia (2 appointments): sold her Jetta (car 7) -> trade 2 (Sale, Completed);
--     will view car 12
--   * Diego (2 appointments): is buying car 4 -> trade 3 (Purchase, In progress);
--     will test drive car 9 -> test drive 2
--   * Car 8 is used for spare parts. Car 50 is in the workshop.
--
-- The integration tests (backend/tests) and checks.sql use cars 1-8, staff 1-2,
-- appointments 1-5 and trade 1: keep their ids. Also keep car 1 as the only
-- Toyota Corolla 2020, because the tests use its price for an estimate.
-- =====================================================================

USE carweb;

-- Upcoming and recent dates are calculated when this file runs, so they never expire.
-- @next_monday is always 1 to 7 days ahead; @next_monday - 11 days (a Thursday) is always past.
SET @next_monday = CURDATE() + INTERVAL (7 - WEEKDAY(CURDATE())) DAY;

-- ---------------------------------------------------------------------
-- Staff: 1 Manager and 1 Employee
-- ---------------------------------------------------------------------
INSERT INTO staff (staff_id, name, phone, email, password_hash, role) VALUES
(1, 'Maria Lopez', '4491000001', 'maria.lopez@carweb.test',
 '$2b$12$jc5u0B53sRZL92wib3OY0OrVgJ.tvzycyocZgHJlRFiK4IwcwLiLe', 'Manager'),
(2, 'Ana Torres',  '4491000002', 'ana.torres@carweb.test',
 '$2b$12$uvSGutGx4TYF/704Hk6cE.1D75ccHdnaLGnH8sF5fPaOUDRUSxKVK', 'Employee');

-- ---------------------------------------------------------------------
-- Cars: 50 cars. Cars 1-8 are in different states; 9-49 are for sale.
-- ---------------------------------------------------------------------
INSERT INTO cars (car_id, vin, plates, brand, model, year, version, series, mileage, fuel_type, transmission,
                  color, status, tire_condition, service_history, purchase_price, base_price, sale_price,
                  test_drive_authorized, photos, inventory_status) VALUES
(1, '3TMCZ5AN1LM000001', 'AGS-101-A', 'Toyota', 'Corolla', 2020, 'LE', 'E210', 45200, 'Gasoline', 'Automatic',
 'White', 'Available', 'Good', 'Oil change every 10,000 km at an official dealer.', 210000.00, 245000.00, 255000.00,
 TRUE, '["https://example.com/corolla-1.jpg", "https://example.com/corolla-2.jpg"]', 'In stock'),
(2, '2HGFC2F59KH000002', 'AGS-102-B', 'Honda', 'Civic', 2019, 'EX', 'FC', 61000, 'Gasoline', 'Automatic',
 'Black', 'Available', 'Good', NULL, 230000.00, 260000.00, 268000.00,
 TRUE, '["https://example.com/civic-1.jpg"]', 'In stock'),
(3, 'JM3KFBCM1M0000003', 'AGS-103-C', 'Mazda', 'CX-5', 2021, 'i Sport', 'KF', 38800, 'Gasoline', 'Automatic',
 'Soul Red', 'Available', 'Good', 'Major service at 30,000 km.', 300000.00, 340000.00, 355000.00,
 TRUE, '["https://example.com/cx5-1.jpg", "https://example.com/cx5-2.jpg"]', 'In stock'),
(4, '3N1CN8DV7NL000004', 'AGS-104-D', 'Nissan', 'Versa', 2022, 'Advance', 'N18', 18900, 'Gasoline', 'Manual',
 'Red', 'Reserved', 'Good', NULL, 215000.00, 240000.00, 249000.00,
 TRUE, '["https://example.com/versa-1.jpg"]', 'In stock'),
(5, '3G1TA5AF8JL000005', 'AGS-105-E', 'Chevrolet', 'Aveo', 2018, 'LT', 'T300', 80200, 'Gasoline', 'Manual',
 'Blue', 'Sold', 'Fair', NULL, 120000.00, 150000.00, 150000.00,
 TRUE, '["https://example.com/aveo-1.jpg"]', 'Out of stock'),
(6, '1FMCU0GD4LU000006', 'AGS-106-F', 'Ford', 'Escape', 2020, 'SE', 'CX482', 29800, 'Hybrid', 'Automatic',
 'Gray', 'In test drive', 'Good', NULL, 400000.00, 445000.00, 455000.00,
 TRUE, '["https://example.com/escape-1.jpg"]', 'In stock'),
(7, '3VWDB7AJ9HM000007', 'AGS-107-G', 'Volkswagen', 'Jetta', 2017, 'Comfortline', 'A6', 98500, 'Gasoline', 'Automatic',
 'Silver', 'Pending evaluation', 'Poor', 'Unknown service history.', 180000.00, NULL, NULL,
 FALSE, NULL, 'In stock'),
(8, 'KL1CD6S54CC000008', NULL, 'Chevrolet', 'Spark', 2012, 'LT', 'M300', 160000, 'Gasoline', 'Manual',
 'Green', 'Spare parts', 'Poor', NULL, 30000.00, NULL, NULL,
 FALSE, NULL, 'In stock'),
(9, '3TMCW1A50ML000009', 'AGS-109-K', 'Toyota', 'Yaris', 2021, 'S', 'XP150', 32500, 'Gasoline', 'Automatic',
 'Silver', 'Available', 'Good', 'Oil change every 10,000 km.', 204000.00, 235000.00, 242000.00,
 TRUE, '["https://example.com/yaris-1.jpg"]', 'In stock'),
(10, '3TMCW1A50NL000010', 'AGS-110-A', 'Toyota', 'RAV4', 2022, 'XLE', 'XA50', 28700, 'Hybrid', 'Automatic',
 'Blue', 'Available', 'Good', 'One owner; services up to date.', 452000.00, 520000.00, 536000.00,
 TRUE, '["https://example.com/rav4-1.jpg"]', 'In stock'),
(11, '3TMCW1A50LL000011', 'AGS-111-B', 'Toyota', 'Hilux', 2020, 'SR', 'AN120', 76400, 'Diesel', 'Manual',
 'White', 'Available', 'Fair', NULL, 374000.00, 430000.00, 443000.00,
 TRUE, '["https://example.com/hilux-1.jpg"]', 'In stock'),
(12, '3TMCW1A50KL000012', 'AGS-112-C', 'Toyota', 'Prius', 2019, 'Premium', 'XW50', 68900, 'Hybrid', 'Automatic',
 'Gray', 'Available', 'Good', 'Major service done.', 291000.00, 335000.00, 345000.00,
 TRUE, '["https://example.com/prius-1.jpg"]', 'In stock'),
(13, '3HGCW1A50ML000013', 'AGS-113-D', 'Honda', 'CR-V', 2021, 'Turbo Plus', 'RW', 41200, 'Gasoline', 'Automatic',
 'White', 'Available', 'Good', 'Oil change every 10,000 km.', 422000.00, 485000.00, 500000.00,
 TRUE, '["https://example.com/crv-1.jpg"]', 'In stock'),
(14, '3HGCW1A50LL000014', 'AGS-114-E', 'Honda', 'HR-V', 2020, 'Touring', 'RU', 52300, 'Gasoline', 'Automatic',
 'Red', 'Available', 'Good', 'One owner; services up to date.', 318000.00, 365000.00, 376000.00,
 TRUE, '["https://example.com/hrv-1.jpg"]', 'In stock'),
(15, '3HGCW1A50NL000015', 'AGS-115-F', 'Honda', 'City', 2022, 'Prime', 'GN', 21800, 'Gasoline', 'Automatic',
 'Gray', 'Available', 'Good', NULL, 270000.00, 310000.00, 319000.00,
 TRUE, '["https://example.com/city-1.jpg"]', 'In stock'),
(16, '3HGCW1A50JL000016', 'AGS-116-G', 'Honda', 'Accord', 2018, 'EXL', 'CV', 88600, 'Gasoline', 'Automatic',
 'Black', 'Available', 'Fair', 'Major service done.', 287000.00, 330000.00, 340000.00,
 TRUE, '["https://example.com/accord-1.jpg"]', 'In stock'),
(17, '3MZCW1A50LL000017', 'AGS-117-H', 'Mazda', 'Mazda3', 2020, 'i Grand Touring', 'BP', 47100, 'Gasoline', 'Automatic',
 'Soul Red', 'Available', 'Good', 'Oil change every 10,000 km.', 300000.00, 345000.00, 355000.00,
 TRUE, '["https://example.com/mazda3-1.jpg"]', 'In stock'),
(18, '3MZCW1A50ML000018', 'AGS-118-J', 'Mazda', 'Mazda2', 2021, 'i Sport', 'DJ', 35600, 'Gasoline', 'Manual',
 'White', 'Available', 'Good', 'One owner; services up to date.', 222000.00, 255000.00, 263000.00,
 TRUE, '["https://example.com/mazda2-1.jpg"]', 'In stock'),
(19, '3MZCW1A50NL000019', 'AGS-119-K', 'Mazda', 'CX-30', 2022, 's Grand Touring', 'DM', 24900, 'Gasoline', 'Automatic',
 'Gray', 'Available', 'Good', NULL, 374000.00, 430000.00, 443000.00,
 TRUE, '["https://example.com/cx30-1.jpg"]', 'In stock'),
(20, '3N1CW1A50ML000020', 'AGS-120-A', 'Nissan', 'Sentra', 2021, 'Advance', 'B18', 39800, 'Gasoline', 'Automatic',
 'Silver', 'Available', 'Good', 'Major service done.', 265000.00, 305000.00, 314000.00,
 TRUE, '["https://example.com/sentra-1.jpg"]', 'In stock'),
(21, '3N1CW1A50LL000021', 'AGS-121-B', 'Nissan', 'March', 2020, 'Advance', 'K13', 58200, 'Gasoline', 'Manual',
 'Orange', 'Available', 'Fair', 'Oil change every 10,000 km.', 157000.00, 180000.00, 185000.00,
 TRUE, '["https://example.com/march-1.jpg"]', 'In stock'),
(22, '3N1CW1A50PL000022', 'AGS-122-C', 'Nissan', 'Kicks', 2023, 'Exclusive', 'P15', 16400, 'Gasoline', 'Automatic',
 'Blue', 'Available', 'Good', 'One owner; services up to date.', 335000.00, 385000.00, 397000.00,
 TRUE, '["https://example.com/kicks-1.jpg"]', 'In stock'),
(23, '3N1CW1A50KL000023', 'AGS-123-D', 'Nissan', 'X-Trail', 2019, 'Sense', 'T32', 79500, 'Gasoline', 'Automatic',
 'White', 'Available', 'Good', NULL, 296000.00, 340000.00, 350000.00,
 TRUE, '["https://example.com/xtrail-1.jpg"]', 'In stock'),
(24, '3N1CW1A50ML000024', 'AGS-124-E', 'Nissan', 'NP300', 2021, 'SE', 'D23', 64700, 'Gasoline', 'Manual',
 'White', 'Available', 'Fair', 'Major service done.', 313000.00, 360000.00, 371000.00,
 TRUE, '["https://example.com/np300-1.jpg"]', 'In stock'),
(25, '3N1CW1A50KL000025', 'AGS-125-F', 'Nissan', 'Leaf', 2019, 'SL', 'ZE1', 37200, 'Electric', 'Automatic',
 'Blue', 'Available', 'Good', 'Oil change every 10,000 km.', 305000.00, 350000.00, 361000.00,
 TRUE, '["https://example.com/leaf-1.jpg"]', 'In stock'),
(26, '3G1CW1A50NL000026', 'AGS-126-G', 'Chevrolet', 'Onix', 2022, 'Premier', 'GEM', 23600, 'Gasoline', 'Automatic',
 'Red', 'Available', 'Good', 'One owner; services up to date.', 248000.00, 285000.00, 294000.00,
 TRUE, '["https://example.com/onix-1.jpg"]', 'In stock'),
(27, '3G1CW1A50ML000027', 'AGS-127-H', 'Chevrolet', 'Trax', 2021, 'LT', 'U200', 44800, 'Gasoline', 'Automatic',
 'Gray', 'Available', 'Good', NULL, 274000.00, 315000.00, 324000.00,
 TRUE, '["https://example.com/trax-1.jpg"]', 'In stock'),
(28, '3G1CW1A50LL000028', 'AGS-128-J', 'Chevrolet', 'Cavalier', 2020, 'LS', 'D2SC', 57400, 'Gasoline', 'Manual',
 'Black', 'Available', 'Good', 'Major service done.', 204000.00, 235000.00, 242000.00,
 TRUE, '["https://example.com/cavalier-1.jpg"]', 'In stock'),
(29, '3G1CW1A50KL000029', 'AGS-129-K', 'Chevrolet', 'Equinox', 2019, 'LT', 'D2UX', 82100, 'Gasoline', 'Automatic',
 'White', 'Available', 'Fair', 'Oil change every 10,000 km.', 300000.00, 345000.00, 355000.00,
 TRUE, '["https://example.com/equinox-1.jpg"]', 'In stock'),
(30, '3G1CW1A50LL000030', 'AGS-130-A', 'Chevrolet', 'Silverado', 2020, 'LT', 'T1XX', 71300, 'Gasoline', 'Automatic',
 'Black', 'Available', 'Good', 'One owner; services up to date.', 539000.00, 620000.00, 639000.00,
 TRUE, '["https://example.com/silverado-1.jpg"]', 'In stock'),
(31, '3FACW1A50LL000031', 'AGS-131-B', 'Ford', 'Figo', 2020, 'Energy', 'B562', 49900, 'Gasoline', 'Manual',
 'Silver', 'Available', 'Good', NULL, 161000.00, 185000.00, 191000.00,
 TRUE, '["https://example.com/figo-1.jpg"]', 'In stock'),
(32, '3FACW1A50ML000032', 'AGS-132-C', 'Ford', 'Ranger', 2021, 'XLT', 'P375', 60800, 'Diesel', 'Automatic',
 'Gray', 'Available', 'Good', 'Major service done.', 444000.00, 510000.00, 525000.00,
 TRUE, '["https://example.com/ranger-1.jpg"]', 'In stock'),
(33, '3FACW1A50KL000033', 'AGS-133-D', 'Ford', 'Mustang', 2019, 'EcoBoost', 'S550', 45500, 'Gasoline', 'Automatic',
 'Yellow', 'Available', 'Good', 'Oil change every 10,000 km.', 470000.00, 540000.00, 556000.00,
 TRUE, '["https://example.com/mustang-1.jpg"]', 'In stock'),
(34, '3FACW1A50JL000034', 'AGS-134-E', 'Ford', 'Explorer', 2018, 'Limited', 'U502', 97200, 'Gasoline', 'Automatic',
 'Blue', 'Available', 'Fair', 'One owner; services up to date.', 357000.00, 410000.00, 422000.00,
 TRUE, '["https://example.com/explorer-1.jpg"]', 'In stock'),
(35, '3VWCW1A50ML000035', 'AGS-135-F', 'Volkswagen', 'Vento', 2021, 'Comfortline', 'A05', 42600, 'Gasoline', 'Manual',
 'White', 'Available', 'Good', NULL, 218000.00, 250000.00, 258000.00,
 TRUE, '["https://example.com/vento-1.jpg"]', 'In stock'),
(36, '3VWCW1A50NL000036', 'AGS-136-G', 'Volkswagen', 'Polo', 2022, 'Comfortline Plus', 'MQB', 26300, 'Gasoline', 'Automatic',
 'Red', 'Available', 'Good', 'Major service done.', 252000.00, 290000.00, 299000.00,
 TRUE, '["https://example.com/polo-1.jpg"]', 'In stock'),
(37, '3VWCW1A50LL000037', 'AGS-137-H', 'Volkswagen', 'Tiguan', 2020, 'Comfortline', 'AD1', 62700, 'Gasoline', 'Automatic',
 'Gray', 'Available', 'Good', 'Oil change every 10,000 km.', 374000.00, 430000.00, 443000.00,
 TRUE, '["https://example.com/tiguan-1.jpg"]', 'In stock'),
(38, '3VWCW1A50NL000038', 'AGS-138-J', 'Volkswagen', 'Taos', 2022, 'Highline', 'CP', 27500, 'Gasoline', 'Automatic',
 'Black', 'Available', 'Good', 'One owner; services up to date.', 413000.00, 475000.00, 489000.00,
 TRUE, '["https://example.com/taos-1.jpg"]', 'In stock'),
(39, '3KPCW1A50ML000039', 'AGS-139-K', 'Kia', 'Rio', 2021, 'LX', 'YB', 38400, 'Gasoline', 'Manual',
 'White', 'Available', 'Good', NULL, 213000.00, 245000.00, 252000.00,
 TRUE, '["https://example.com/rio-1.jpg"]', 'In stock'),
(40, '3KPCW1A50LL000040', 'AGS-140-A', 'Kia', 'Forte', 2020, 'GT Line', 'BD', 53900, 'Gasoline', 'Automatic',
 'Red', 'Available', 'Good', 'Major service done.', 252000.00, 290000.00, 299000.00,
 TRUE, '["https://example.com/forte-1.jpg"]', 'In stock'),
(41, '3KPCW1A50NL000041', 'AGS-141-B', 'Kia', 'Sportage', 2022, 'EX', 'QL', 29600, 'Gasoline', 'Automatic',
 'Silver', 'Available', 'Good', 'Oil change every 10,000 km.', 392000.00, 450000.00, 464000.00,
 TRUE, '["https://example.com/sportage-1.jpg"]', 'In stock'),
(42, '3KPCW1A50PL000042', 'AGS-142-C', 'Kia', 'Seltos', 2023, 'SX', 'SP2', 14800, 'Gasoline', 'Automatic',
 'Orange', 'Available', 'Good', 'One owner; services up to date.', 378000.00, 435000.00, 448000.00,
 TRUE, '["https://example.com/seltos-1.jpg"]', 'In stock'),
(43, 'KMHCW1A50KL000043', 'AGS-143-D', 'Hyundai', 'Accent', 2019, 'GL', 'HC', 73500, 'Gasoline', 'Manual',
 'Gray', 'Available', 'Fair', NULL, 178000.00, 205000.00, 211000.00,
 TRUE, '["https://example.com/accent-1.jpg"]', 'In stock'),
(44, 'KMHCW1A50ML000044', 'AGS-144-E', 'Hyundai', 'Elantra', 2021, 'Limited', 'CN7', 36700, 'Gasoline', 'Automatic',
 'Blue', 'Available', 'Good', 'Major service done.', 296000.00, 340000.00, 350000.00,
 TRUE, '["https://example.com/elantra-1.jpg"]', 'In stock'),
(45, 'KMHCW1A50NL000045', 'AGS-145-F', 'Hyundai', 'Tucson', 2022, 'GLS', 'NX4', 25400, 'Gasoline', 'Automatic',
 'White', 'Available', 'Good', 'Oil change every 10,000 km.', 431000.00, 495000.00, 510000.00,
 TRUE, '["https://example.com/tucson-1.jpg"]', 'In stock'),
(46, 'KMHCW1A50LL000046', 'AGS-146-G', 'Hyundai', 'Creta', 2020, 'GLS', 'GS', 55100, 'Gasoline', 'Automatic',
 'Black', 'Available', 'Good', 'One owner; services up to date.', 270000.00, 310000.00, 319000.00,
 TRUE, '["https://example.com/creta-1.jpg"]', 'In stock'),
(47, '93YCW1A50NL000047', 'AGS-147-H', 'Renault', 'Kwid', 2022, 'Intens', 'BBA', 22700, 'Gasoline', 'Manual',
 'Green', 'Available', 'Good', NULL, 161000.00, 185000.00, 191000.00,
 TRUE, '["https://example.com/kwid-1.jpg"]', 'In stock'),
(48, '93YCW1A50ML000048', 'AGS-148-J', 'Renault', 'Duster', 2021, 'Iconic', 'HM', 46900, 'Gasoline', 'Automatic',
 'Brown', 'Available', 'Good', 'Major service done.', 278000.00, 320000.00, 330000.00,
 TRUE, '["https://example.com/duster-1.jpg"]', 'In stock'),
(49, 'VSSCW1A50LL000049', 'AGS-149-K', 'SEAT', 'Ibiza', 2020, 'Style', 'KJ1', 51600, 'Gasoline', 'Manual',
 'Red', 'Available', 'Good', 'Oil change every 10,000 km.', 226000.00, 260000.00, 268000.00,
 TRUE, '["https://example.com/ibiza-1.jpg"]', 'In stock'),
(50, '3C4CW1A50KL000050', 'AGS-150-A', 'Jeep', 'Compass', 2019, 'Limited', 'MP', 84300, 'Gasoline', 'Automatic',
 'Gray', 'Out of service', 'Poor', 'One owner; services up to date.', 305000.00, 350000.00, 361000.00,
 FALSE, '["https://example.com/compass-1.jpg"]', 'In stock');

-- ---------------------------------------------------------------------
-- Spare parts: three taken from car 8, two bought separately (no car)
-- ---------------------------------------------------------------------
INSERT INTO spare_parts (part_id, car_id, brand, model, status, price, inventory_status) VALUES
(1, 8,    'Chevrolet', 'Spark',   'Available', 3500.00, 'In stock'),   -- alternator
(2, 8,    'Chevrolet', 'Spark',   'Available', 1800.00, 'In stock'),   -- left headlight
(3, NULL, 'Nissan',    'Versa',   'Available', 2200.00, 'In stock'),   -- brake pads
(4, 8,    'Chevrolet', 'Spark',   'Available', 2600.00, 'In stock'),   -- radiator
(5, NULL, 'Toyota',    'Corolla', 'Available', 1500.00, 'In stock');   -- side mirror

-- ---------------------------------------------------------------------
-- Stock movements (append-only)
-- ---------------------------------------------------------------------
INSERT INTO stock_movements (movement_id, car_id, spare_part_id, manager_id, movement_type, reason, movement_date) VALUES
(1, 5,    NULL, 1, 'Out', 'Sale',        '2026-10-10 13:00:00'),  -- car 5 sold to Laura (trade 1)
(2, 7,    NULL, 1, 'In',  'Purchase',    '2026-10-15 12:30:00'),  -- car 7 bought from Sofia (trade 2)
(3, NULL, 1,    1, 'In',  'Spare parts', '2026-10-20 09:00:00'),  -- alternator taken from car 8
(4, NULL, 2,    1, 'In',  'Spare parts', '2026-10-20 09:15:00'),  -- left headlight taken from car 8
(5, NULL, 3,    1, 'In',  'Purchase',    '2026-10-21 10:00:00');  -- brake pads bought

-- ---------------------------------------------------------------------
-- Appointments: 10 appointments of 4 customers, all in business hours.
-- manage_token_hash = SHA-256 (64 hex chars) of the token in the customer's link.
-- ---------------------------------------------------------------------
INSERT INTO appointments (appointment_id, client_name, client_phone, client_email, manage_token_hash,
                          employee_id, car_id, decision_by, appointment_type, appointment_datetime, status, cancel_reason) VALUES
(1, 'Laura Rios',   '4492001001', 'laura.rios@example.com',   SHA2('seed-token-appointment-1', 256),
 2, 1, 2, 'Viewing',         '2026-10-05 10:00:00', 'Completed', NULL),
(2, 'Laura Rios',   '4492001001', 'laura.rios@example.com',   SHA2('seed-token-appointment-2', 256),
 2, 5, 2, 'Purchase',        '2026-10-08 11:00:00', 'Completed', NULL),
(3, 'Carlos Vega',  '4492002002', 'carlos.vega@example.com',  SHA2('seed-token-appointment-3', 256),
 2, 2, 2, 'Test drive',      '2026-10-12 16:00:00', 'Completed', NULL),
(4, 'Sofia Mendez', '4492003003', 'sofia.mendez@example.com', SHA2('seed-token-appointment-4', 256),
 2, NULL, 2, 'Sale evaluation', '2026-10-14 09:30:00', 'Completed', NULL),  -- her car was not registered yet
(5, 'Carlos Vega',  '4492002002', 'carlos.vega@example.com',  SHA2('seed-token-appointment-5', 256),
 NULL, 3, NULL, 'Viewing',   TIMESTAMP(@next_monday + INTERVAL 2 DAY, '12:00:00'), 'Pending', NULL),
-- Completed: the 72-hour job never cancels a trade whose appointment was attended.
(6, 'Diego Navarro', '4492004004', 'diego.navarro@example.com', SHA2('seed-token-appointment-6', 256),
 2, 4, 2, 'Purchase',        TIMESTAMP(@next_monday - INTERVAL 11 DAY, '11:00:00'), 'Completed', NULL),
(7, 'Sofia Mendez', '4492003003', 'sofia.mendez@example.com', SHA2('seed-token-appointment-7', 256),
 2, 12, 2, 'Viewing',        TIMESTAMP(@next_monday + INTERVAL 1 DAY, '10:00:00'), 'Confirmed', NULL),
(8, 'Diego Navarro', '4492004004', 'diego.navarro@example.com', SHA2('seed-token-appointment-8', 256),
 2, 9, 2, 'Test drive',      TIMESTAMP(@next_monday + INTERVAL 3 DAY, '16:00:00'), 'Confirmed', NULL),
-- Without a test drive yet, so it can be scheduled from the portal.
(9, 'Laura Rios',   '4492001001', 'laura.rios@example.com',   SHA2('seed-token-appointment-9', 256),
 2, 10, 2, 'Test drive',     TIMESTAMP(@next_monday + INTERVAL 4 DAY, '11:00:00'), 'Confirmed', NULL),
(10, 'Carlos Vega', '4492002002', 'carlos.vega@example.com',  SHA2('seed-token-appointment-10', 256),
 2, 20, 2, 'Viewing',        TIMESTAMP(@next_monday - INTERVAL 13 DAY, '13:00:00'), 'Cancelled', 'I found another car.');

-- ---------------------------------------------------------------------
-- Test drives: one finished (appointment 3) and one upcoming (appointment 8)
-- ---------------------------------------------------------------------
INSERT INTO test_drives (test_drive_id, appointment_id, employee_id, car_id, schedule_start, schedule_end,
                         start_time, end_time, observations) VALUES
(1, 3, 2, 2, '2026-10-12 16:00:00', '2026-10-12 16:45:00',
 '2026-10-12 16:05:00', '2026-10-12 16:40:00', 'Smooth drive. Customer asked about the timing belt.'),
(2, 8, 2, 9, TIMESTAMP(@next_monday + INTERVAL 3 DAY, '16:00:00'), TIMESTAMP(@next_monday + INTERVAL 3 DAY, '16:45:00'),
 NULL, NULL, NULL);

-- ---------------------------------------------------------------------
-- Inspections: one per trade, made after the trade started (required to register it)
-- ---------------------------------------------------------------------
INSERT INTO inspections (inspection_id, car_id, inspection_date, mechanical_condition, exterior_condition,
                         interior_condition, faults, damage, observations, photos, result) VALUES
(1, 5, '2026-10-08 12:00:00', 'Good', 'Fair', 'Good',
 NULL, 'Small dent on the left door.', 'Checked before the sale.',
 '["https://example.com/inspection-aveo-1.jpg"]', 'Fit for sale'),
(2, 7, '2026-10-14 10:45:00', 'Fair', 'Fair', 'Good',
 'Worn brake pads; check engine light on.', 'Scratch on the rear bumper.', 'Bought from a customer.',
 '["https://example.com/inspection-jetta-1.jpg", "https://example.com/inspection-jetta-2.jpg"]', 'Needs repair'),
(3, 4, TIMESTAMP(@next_monday - INTERVAL 11 DAY, '11:30:00'), 'Good', 'Good', 'Good',
 NULL, NULL, 'Ready to be delivered.', NULL, 'Fit for sale');

-- ---------------------------------------------------------------------
-- Trades: 2 completed (inactive, so the cars are free for new trades)
-- and 1 in progress, which keeps car 4 Reserved.
-- ---------------------------------------------------------------------
INSERT INTO trades (trade_id, appointment_id, employee_id, manager_id, car_id, spare_part_id, trade_type,
                    payment_method, payment_reference, status, price, estimated_price, listing_price,
                    trade_date, last_price_edit, reserved_until, registered_at, decided_at, is_active) VALUES
-- Laura buys car 5 from the agency.
(1, 2, 2, 1, 5, NULL, 'Purchase', 'Cash', 'REF-SEED-0001', 'Completed', 145000.00, 150000.00, 150000.00,
 '2026-10-08 11:30:00', '2026-10-09 10:00:00', NULL, '2026-10-10 12:00:00', '2026-10-10 13:00:00', FALSE),
-- Sofia sells car 7 to the agency.
(2, 4, 2, 1, 7, NULL, 'Sale', 'Bank transfer', 'REF-SEED-0002', 'Completed', 180000.00, 185000.00, NULL,
 '2026-10-14 10:30:00', NULL, NULL, '2026-10-15 12:00:00', '2026-10-15 12:30:00', FALSE),
-- Diego is buying car 4: only his proof of address is missing to register the trade.
(3, 6, 2, NULL, 4, NULL, 'Purchase', 'Financing', NULL, 'In progress', 248300.00, NULL, 249000.00,
 TIMESTAMP(@next_monday - INTERVAL 12 DAY, '10:15:00'), NULL,
 TIMESTAMP(@next_monday - INTERVAL 9 DAY, '10:15:00'), NULL, NULL, TRUE);

-- Documents: 2 for a purchase, 5 for a sale
INSERT INTO documents (trade_id, document_type, status, received_date, file_path) VALUES
(1, 'Official ID',       'Received', '2026-10-08 11:40:00', 'documents/trade-1/official-id.pdf'),
(1, 'Proof of address',  'Received', '2026-10-08 11:40:00', 'documents/trade-1/proof-of-address.pdf'),
(2, 'Official ID',       'Received', '2026-10-14 10:40:00', 'documents/trade-2/official-id.pdf'),
(2, 'Proof of address',  'Received', '2026-10-14 10:40:00', 'documents/trade-2/proof-of-address.pdf'),
(2, 'Invoice or title',  'Received', '2026-10-14 10:45:00', 'documents/trade-2/invoice.pdf'),
(2, 'Registration card', 'Received', '2026-10-14 10:45:00', 'documents/trade-2/registration-card.pdf'),
(2, 'No-debt proof',     'Received', '2026-10-14 10:50:00', 'documents/trade-2/no-debt-proof.pdf'),
(3, 'Official ID',       'Received', TIMESTAMP(@next_monday - INTERVAL 11 DAY, '11:10:00'), NULL),
(3, 'Proof of address',  'Pending',  NULL, NULL);

-- Contracts (trade 3 gets its contract when it is registered)
INSERT INTO contracts (contract_number, trade_id, generated_at, pdf_path) VALUES
('CT-2026-0001', 1, '2026-10-10 12:00:00', 'contracts/CT-2026-0001.pdf'),
('CT-2026-0002', 2, '2026-10-15 12:00:00', 'contracts/CT-2026-0002.pdf');

-- Receipts (amount = final trade price)
INSERT INTO receipts (receipt_number, trade_id, issue_date, amount) VALUES
('RC-2026-0001', 1, '2026-10-10 13:00:00', 145000.00),
('RC-2026-0002', 2, '2026-10-15 12:30:00', 180000.00);

-- Counters: the next contract is CT-2026-0003 and the next receipt RC-2026-0003.
INSERT INTO document_counters (counter_name, counter_year, last_number) VALUES
('contract', 2026, 2),
('receipt',  2026, 2);

-- Price breakdowns: one per trade.
-- Convention: final_price = base_price + mileage_adjustment + damage_adjustment + charges - discounts
-- (adjustments are negative when they lower the price).
INSERT INTO price_breakdowns (trade_id, base_price, mileage_adjustment, damage_adjustment, charges, discounts, final_price) VALUES
(1, 150000.00, -3000.00, -2000.00, 1500.00, 1500.00, 145000.00),  -- 150000 - 3000 - 2000 + 1500 - 1500
(2, 195000.00, -8000.00, -5000.00,    0.00, 2000.00, 180000.00),  -- 195000 - 8000 - 5000 + 0 - 2000
(3, 240000.00,     0.00,     0.00, 8300.00,    0.00, 248300.00);  -- 240000 + 3500 (fee) + 4800 (2 % financing)
