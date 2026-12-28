-- LabaLoop PostgreSQL 16 schema + synthetic seed data
-- Idempotent: safe to run more than once.

-- 1. Master produk & guardrail live marketplace (Core)
CREATE TABLE IF NOT EXISTS products (
  sku VARCHAR(50) PRIMARY KEY,
  name VARCHAR(150) NOT NULL,
  hpp_base NUMERIC(12,2) NOT NULL CHECK (hpp_base >= 0),
  hpp_effective NUMERIC(12,2) NOT NULL CHECK (hpp_effective >= 0),
  current_price NUMERIC(12,2) NOT NULL CHECK (current_price > 0),
  floor_price NUMERIC(12,2) NOT NULL CHECK (floor_price > 0),
  stock INT NOT NULL DEFAULT 0 CHECK (stock >= 0),
  updated_at TIMESTAMP DEFAULT NOW()
);

-- 2. Batch unggahan settlement (Core)
CREATE TABLE IF NOT EXISTS settlement_batches (
  id SERIAL PRIMARY KEY,
  channel VARCHAR(50) NOT NULL,
  filename VARCHAR(255) NOT NULL,
  total_gmv NUMERIC(14,2) NOT NULL DEFAULT 0,
  total_net_profit NUMERIC(14,2) NOT NULL DEFAULT 0,
  total_cash_leak NUMERIC(14,2) NOT NULL DEFAULT 0,
  unknown_skus JSONB DEFAULT '[]'::jsonb,
  created_at TIMESTAMP DEFAULT NOW()
);

-- 3. Detail item audit per SKU dalam 1 batch (Core)
CREATE TABLE IF NOT EXISTS settlement_items (
  id SERIAL PRIMARY KEY,
  batch_id INT NOT NULL REFERENCES settlement_batches(id) ON DELETE CASCADE,
  sku VARCHAR(50) NOT NULL REFERENCES products(sku),
  qty INT NOT NULL CHECK (qty > 0),
  gross_sales NUMERIC(12,2) NOT NULL,
  platform_fee_actual NUMERIC(12,2) NOT NULL,
  platform_fee_expected NUMERIC(12,2) NOT NULL,
  shipping_diff NUMERIC(12,2) NOT NULL DEFAULT 0,
  return_cost NUMERIC(12,2) NOT NULL DEFAULT 0,
  net_profit NUMERIC(12,2) NOT NULL,
  cash_leak NUMERIC(12,2) NOT NULL DEFAULT 0,
  status VARCHAR(20) NOT NULL CHECK (status IN ('MARGIN_SEHAT', 'MARGIN_TIDAK_SEHAT'))
);

-- 4. Antrean proposal kalibrasi & sengketa (gerbang HITL - Core)
CREATE TABLE IF NOT EXISTS recalibration_proposals (
  id SERIAL PRIMARY KEY,
  batch_id INT NOT NULL REFERENCES settlement_batches(id) ON DELETE CASCADE,
  sku VARCHAR(50) NOT NULL REFERENCES products(sku),
  old_floor_price NUMERIC(12,2) NOT NULL,
  proposed_floor_price NUMERIC(12,2) NOT NULL,
  final_floor_price NUMERIC(12,2),
  proposed_bundle TEXT,
  live_talking_points TEXT,
  dispute_draft TEXT,
  dispute_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  dispute_webhook_status VARCHAR(60) DEFAULT 'NOT_SENT',
  live_webhook_status VARCHAR(60) DEFAULT 'NOT_SENT',
  status VARCHAR(30) NOT NULL DEFAULT 'PENDING_APPROVAL'
    CHECK (status IN ('PENDING_APPROVAL', 'APPROVED', 'REJECTED')),
  created_at TIMESTAMP DEFAULT NOW(),
  reviewed_at TIMESTAMP
);

-- 5. Jejak audit permanen append-only (Core)
CREATE TABLE IF NOT EXISTS audit_logs (
  id SERIAL PRIMARY KEY,
  proposal_id INT REFERENCES recalibration_proposals(id) ON DELETE SET NULL,
  actor VARCHAR(50) NOT NULL CHECK (actor IN ('AI_AGENT', 'HUMAN_OWNER', 'SYSTEM')),
  action VARCHAR(100) NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMP DEFAULT NOW()
);

-- 6. Fitur sampingan: editor harga & konten web internal (Side Feature)
CREATE TABLE IF NOT EXISTS internal_web_items (
  id SERIAL PRIMARY KEY,
  sku VARCHAR(50) UNIQUE NOT NULL REFERENCES products(sku) ON DELETE CASCADE,
  display_title VARCHAR(180) NOT NULL,
  web_price NUMERIC(12,2) NOT NULL CHECK (web_price > 0),
  promo_badge VARCHAR(50) DEFAULT '',
  short_description TEXT DEFAULT '',
  is_published BOOLEAN NOT NULL DEFAULT FALSE,
  last_synced_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_proposals_status ON recalibration_proposals(status);
CREATE INDEX IF NOT EXISTS idx_items_batch ON settlement_items(batch_id);
CREATE INDEX IF NOT EXISTS idx_logs_created ON audit_logs(created_at DESC);

-- Seed data sintetis awal (untuk zero-friction demo)
INSERT INTO products (sku, name, hpp_base, hpp_effective, current_price, floor_price, stock) VALUES
('GM-01', 'Gamis Rayon Premium Sage', 75000, 75000, 115000, 100000, 45),
('HJ-02', 'Hijab Voal Motif Eksklusif', 22000, 22000, 55000, 38000, 150),
('KM-03', 'Kemeja Linen Oversize Pria', 65000, 65000, 109000, 92000, 30),
('KR-04', 'Kardigan Rajut Cable Knit', 58000, 58000, 89000, 80000, 60),
('MK-05', 'Mukena Silk Travel Pouch', 95000, 95000, 175000, 140000, 85)
ON CONFLICT (sku) DO NOTHING;

INSERT INTO internal_web_items (sku, display_title, web_price, promo_badge, short_description, is_published) VALUES
('GM-01', 'Gamis Rayon Sage — Edisi Nyaman', 115000, 'Best Seller', 'Bahan rayon adem tidak menerawang.', TRUE),
('HJ-02', 'Hijab Voal Motif Eksklusif', 55000, 'Hemat', 'Mudah dibentuk dan tegak di dahi.', TRUE)
ON CONFLICT (sku) DO NOTHING;
