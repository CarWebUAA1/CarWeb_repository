// Spare parts and their stock movements (sql/schema.sql: spare_parts, stock_movements).

export const MOVEMENT_TYPES = ["In", "Out"] as const;
export const MOVEMENT_REASONS = ["Purchase", "Sale", "Transfer", "Return", "Spare parts"] as const;

export interface NewSparePart {
  carId: number | null;
  brand: string;
  model: string;
  price: number;
}

export interface SparePart extends NewSparePart {
  id: number;
  status: "Available" | "Reserved" | "Sold";
  inventoryStatus: "In stock" | "Out of stock";
}

export interface NewStockMovement {
  movementType: (typeof MOVEMENT_TYPES)[number];
  reason: (typeof MOVEMENT_REASONS)[number];
}
