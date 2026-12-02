-- M7.1: manual retailer catalog. Maps internal ingredients to shoppable
-- retailer items. Seeded per environment (never hardcode customer data).
-- Verified entries only: every row must correspond to a real, purchasable
-- product verified in a real browser (see docs/M7_WALMART_FEASIBILITY.md).
CREATE TABLE IF NOT EXISTS retailer_items (
  provider TEXT NOT NULL,
  ingredient_id UUID NOT NULL REFERENCES ingredients(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL,
  per_unit_qty NUMERIC NOT NULL CHECK (per_unit_qty > 0),
  per_unit TEXT NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (provider, ingredient_id)
);
CREATE INDEX IF NOT EXISTS retailer_items_provider_idx ON retailer_items(provider) WHERE enabled;
