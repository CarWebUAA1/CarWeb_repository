// Cars (sql/schema.sql: table cars). Internal fields (VIN, plates, purchase price)
// are never part of a public catalog response.

export const CAR_STATUSES = [
  "Available", "Reserved", "Sold", "In test drive", "Out of service", "Pending evaluation", "Spare parts",
] as const;
export const FUEL_TYPES = ["Gasoline", "Diesel", "Hybrid", "Electric"] as const;
export const TRANSMISSIONS = ["Manual", "Automatic"] as const;
export const CONDITIONS = ["Good", "Fair", "Poor"] as const;

export type CarStatus = (typeof CAR_STATUSES)[number];
export type Condition = (typeof CONDITIONS)[number];

export interface CarFilters {
  /** Free text: every word must appear in the brand or the model. */
  search?: string | undefined;
  brand?: string | undefined;
  model?: string | undefined;
}

export interface CarSummary {
  id: number;
  brand: string;
  model: string;
  year: number;
  mileage: number;
  price: number;
  photoUrl: string | null;
}

export interface CarDetail {
  id: number;
  brand: string;
  model: string;
  year: number;
  version: string | null;
  series: string | null;
  mileage: number;
  fuelType: string | null;
  transmission: string | null;
  color: string;
  tireCondition: string | null;
  price: number | null;
  status: string;
  isAvailable: boolean;
  photos: { id: number; url: string; isMain: boolean }[];
}

export interface Paginated<T> {
  data: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

/** A car as the manager registers or edits it (RegisterAndUpdateInventory). */
export interface InventoryCar {
  vin: string;
  plates: string | null;
  brand: string;
  model: string;
  year: number;
  version: string | null;
  series: string | null;
  mileage: number;
  fuelType: string;
  transmission: string;
  color: string;
  tireCondition: string | null;
  serviceHistory: string | null;
  purchasePrice: number;
  basePrice: number | null;
  salePrice: number;
  testDriveAuthorized: boolean;
  status: CarStatus;
}

/** A car a customer offers for sale (US-10). */
export interface CarOffer {
  brand: string;
  model: string;
  year: number;
  version: string;
  mileage: number;
  fuelType: string;
  transmission: string;
  color: string;
}
