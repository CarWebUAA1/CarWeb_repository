/**
 * Data of the dealership printed on contracts. Each value can be changed with
 * an environment variable, so no document has them fixed in its code.
 */
export const AGENCY = {
  name: process.env["AGENCY_NAME"] ?? "CarWeb",
  address: process.env["AGENCY_ADDRESS"] ?? "Aguascalientes, Ags., Mexico",
  phone: process.env["AGENCY_PHONE"] ?? "449 100 0000",
} as const;
