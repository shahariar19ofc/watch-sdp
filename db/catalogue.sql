SET search_path TO wz,public;
ALTER TABLE media ADD COLUMN IF NOT EXISTS object_key text;
ALTER TABLE products ADD COLUMN IF NOT EXISTS family text NOT NULL DEFAULT '';
ALTER TABLE products ADD COLUMN IF NOT EXISTS seo_title text NOT NULL DEFAULT '';
ALTER TABLE products ADD COLUMN IF NOT EXISTS seo_description text NOT NULL DEFAULT '';
ALTER TABLE brands ADD COLUMN IF NOT EXISTS image text NOT NULL DEFAULT '';
ALTER TABLE categories ADD COLUMN IF NOT EXISTS image text NOT NULL DEFAULT '';
ALTER TABLE categories ADD COLUMN IF NOT EXISTS parent_id uuid REFERENCES categories;
ALTER TABLE categories ADD COLUMN IF NOT EXISTS display_order integer NOT NULL DEFAULT 0;
ALTER TABLE coupons ADD COLUMN IF NOT EXISTS product_id uuid REFERENCES products;
ALTER TABLE coupons ADD COLUMN IF NOT EXISTS category_id uuid REFERENCES categories;
ALTER TABLE coupons ADD COLUMN IF NOT EXISTS brand_id uuid REFERENCES brands;
CREATE TABLE IF NOT EXISTS tasks(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),employee_id uuid NOT NULL REFERENCES profiles,title text NOT NULL,description text NOT NULL DEFAULT '',complete boolean NOT NULL DEFAULT false,created_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE tasks ENABLE ROW LEVEL SECURITY;
CREATE TABLE IF NOT EXISTS homepage_sections(key text PRIMARY KEY,title text NOT NULL,visible boolean NOT NULL,position integer NOT NULL);
INSERT INTO homepage_sections VALUES('categories','Shop by collection',true,5),('brands','Featured brands',true,10),('bestsellers','Best sellers',true,20),('new','New arrivals',false,30),('trending','Trending watches',false,40),('offers','Special offers',false,50),('reviews','From our customers',true,60),('guides','Watch guides',true,70) ON CONFLICT DO NOTHING;
ALTER TABLE homepage_sections ENABLE ROW LEVEL SECURITY;
INSERT INTO settings VALUES('logo_image','') ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS watch_measurements (
  product_id uuid NOT NULL REFERENCES products ON DELETE CASCADE,
  kind text NOT NULL CHECK(kind IN ('span','thickness')),
  mm numeric(5,1) NOT NULL CHECK(mm > 0 AND mm <= 100),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(product_id,kind)
);
CREATE TABLE IF NOT EXISTS measurement_requests (
  product_id uuid NOT NULL REFERENCES products ON DELETE CASCADE,
  kind text NOT NULL CHECK(kind IN ('span','thickness')),
  owner text NOT NULL,
  PRIMARY KEY(product_id,kind,owner)
);
CREATE TABLE IF NOT EXISTS gift_polls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner text NOT NULL, request_key uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(owner,request_key)
);
CREATE INDEX IF NOT EXISTS gift_polls_owner ON gift_polls(owner,created_at);
CREATE TABLE IF NOT EXISTS gift_choices (
  poll_id uuid NOT NULL REFERENCES gift_polls ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES products, position int NOT NULL, PRIMARY KEY(poll_id,product_id)
);
CREATE TABLE IF NOT EXISTS gift_votes (
  poll_id uuid NOT NULL, product_id uuid NOT NULL, voter text NOT NULL,
  PRIMARY KEY(poll_id,voter), FOREIGN KEY(poll_id,product_id) REFERENCES gift_choices ON DELETE CASCADE
);
ALTER TABLE watch_measurements ENABLE ROW LEVEL SECURITY;
ALTER TABLE measurement_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE gift_polls ENABLE ROW LEVEL SECURITY;
ALTER TABLE gift_choices ENABLE ROW LEVEL SECURITY;
ALTER TABLE gift_votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE wishlist_items ADD COLUMN IF NOT EXISTS saved_price integer;
ALTER TABLE wishlist_items ADD COLUMN IF NOT EXISTS saved_stock integer;
UPDATE wishlist_items w SET saved_price=coalesce(p.sale,p.price),saved_stock=p.stock
FROM products p WHERE w.product_id=p.id AND w.saved_price IS NULL;

CREATE TABLE IF NOT EXISTS spend_offer (
  singleton boolean PRIMARY KEY CHECK(singleton),
  tiers jsonb NOT NULL CHECK(jsonb_typeof(tiers)='array'),
  revision integer NOT NULL DEFAULT 1
);
ALTER TABLE spend_offer ENABLE ROW LEVEL SECURITY;
INSERT INTO spend_offer(singleton,tiers) VALUES(true,
  '[{"minimum":10000,"percent":5},{"minimum":25000,"percent":10},{"minimum":50000,"percent":15}]')
ON CONFLICT DO NOTHING;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS spend_percent integer NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS spend_minimum integer NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS order_delivery_contacts (
  order_id uuid PRIMARY KEY REFERENCES orders ON DELETE CASCADE,
  name text NOT NULL,
  phone text NOT NULL,
  version uuid NOT NULL DEFAULT gen_random_uuid()
);
ALTER TABLE order_delivery_contacts ENABLE ROW LEVEL SECURITY;
