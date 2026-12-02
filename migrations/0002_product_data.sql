-- Complementa o catálogo para preservar todos os campos do produto da loja.
ALTER TABLE products ADD COLUMN data_json TEXT;
CREATE INDEX IF NOT EXISTS idx_products_active ON products(active);
CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at);
