-- Remove the inventory feature: stock movement ledger, movement enum, and stock columns.

DROP TABLE IF EXISTS "inventory_stock_movements";

DROP TYPE IF EXISTS "InventoryMovementType";

ALTER TABLE "products"
  DROP COLUMN IF EXISTS "stockTracked",
  DROP COLUMN IF EXISTS "stockQuantity",
  DROP COLUMN IF EXISTS "lowStockThreshold";

ALTER TABLE "orders"
  DROP COLUMN IF EXISTS "stockDeducted";
