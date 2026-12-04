CREATE SCHEMA IF NOT EXISTS wz;
SET search_path TO wz,public;
CREATE TABLE IF NOT EXISTS profiles (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, email text NOT NULL UNIQUE, password_hash text,
 recovery_hash text, role text NOT NULL DEFAULT 'customer' CHECK(role IN ('customer','employee','admin','super-admin')),
 permissions text[] NOT NULL DEFAULT '{}', active boolean NOT NULL DEFAULT true, phone text NOT NULL DEFAULT '',
 notes text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS sessions (hash text PRIMARY KEY, user_id uuid NOT NULL REFERENCES profiles, expires timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS invitations (hash text PRIMARY KEY, email text NOT NULL, role text NOT NULL, permissions text[] NOT NULL, expires timestamptz NOT NULL, used boolean NOT NULL DEFAULT false);
CREATE TABLE IF NOT EXISTS brands (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL UNIQUE, description text NOT NULL DEFAULT '', active boolean NOT NULL DEFAULT true);
CREATE TABLE IF NOT EXISTS categories (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL UNIQUE, description text NOT NULL DEFAULT '', active boolean NOT NULL DEFAULT true);
CREATE TABLE IF NOT EXISTS products (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), slug text NOT NULL UNIQUE, sku text NOT NULL UNIQUE, name text NOT NULL, name_bn text NOT NULL DEFAULT '',
 brand_id uuid REFERENCES brands NOT NULL, category_id uuid REFERENCES categories NOT NULL, description text NOT NULL DEFAULT '', description_bn text NOT NULL DEFAULT '',
 price integer NOT NULL CHECK(price>=0), sale integer CHECK(sale>=0 AND sale<=price), cost integer NOT NULL DEFAULT 0 CHECK(cost>=0),
 stock integer NOT NULL DEFAULT 0 CHECK(stock>=0), low_stock integer NOT NULL DEFAULT 3 CHECK(low_stock>=0), images text[] NOT NULL DEFAULT '{}',
 specs jsonb NOT NULL DEFAULT '{}', warranty text NOT NULL DEFAULT '', featured boolean NOT NULL DEFAULT false, active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS inventory_movements(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),product_id uuid NOT NULL REFERENCES products,delta integer NOT NULL,reason text NOT NULL,actor uuid REFERENCES profiles,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS cart_items (owner text NOT NULL,product_id uuid REFERENCES products,quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 99),PRIMARY KEY(owner,product_id));
CREATE TABLE IF NOT EXISTS wishlist_items (owner text NOT NULL,product_id uuid REFERENCES products,PRIMARY KEY(owner,product_id));
CREATE TABLE IF NOT EXISTS customer_addresses(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid NOT NULL REFERENCES profiles,label text NOT NULL,district text NOT NULL,area text NOT NULL,address text NOT NULL);
CREATE TABLE IF NOT EXISTS coupons(code text PRIMARY KEY,kind text NOT NULL CHECK(kind IN ('percent','fixed','shipping')), amount integer NOT NULL CHECK(amount>=0), minimum integer NOT NULL DEFAULT 0, maximum integer NOT NULL DEFAULT 0, usage_limit integer NOT NULL DEFAULT 0, per_customer integer NOT NULL DEFAULT 0, starts date, ends date, active boolean NOT NULL DEFAULT true);
CREATE TABLE IF NOT EXISTS shipping_zones(name text PRIMARY KEY,fee integer NOT NULL CHECK(fee>=0),threshold integer NOT NULL CHECK(threshold>=0),estimate text NOT NULL);
CREATE TABLE IF NOT EXISTS orders(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), number text NOT NULL UNIQUE, checkout_key text NOT NULL,owner text NOT NULL,user_id uuid REFERENCES profiles,
 name text NOT NULL,phone text NOT NULL,email text NOT NULL,district text NOT NULL,area text NOT NULL,address text NOT NULL,instructions text NOT NULL,
 status text NOT NULL DEFAULT 'Pending',subtotal integer NOT NULL,discount integer NOT NULL,shipping integer NOT NULL,total integer NOT NULL CHECK(total>=0),coupon text,
 assigned_to uuid REFERENCES profiles,courier text NOT NULL DEFAULT '',tracking text NOT NULL DEFAULT '', internal_note text NOT NULL DEFAULT '',
 created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(owner,checkout_key)
);
CREATE TABLE IF NOT EXISTS order_items (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), order_id uuid NOT NULL REFERENCES orders,product_id uuid NOT NULL REFERENCES products,sku text NOT NULL,name text NOT NULL,quantity integer NOT NULL CHECK(quantity>0),unit_price integer NOT NULL,cost integer NOT NULL,regular_price integer NOT NULL);
CREATE TABLE IF NOT EXISTS order_status_history(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),order_id uuid NOT NULL REFERENCES orders,status text NOT NULL,note text NOT NULL DEFAULT '',actor uuid REFERENCES profiles,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS payments(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),order_id uuid NOT NULL UNIQUE REFERENCES orders,method text NOT NULL DEFAULT 'COD',status text NOT NULL DEFAULT 'Pending',amount integer NOT NULL,refunded integer NOT NULL DEFAULT 0,updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS returns(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),order_id uuid NOT NULL UNIQUE REFERENCES orders,reason text NOT NULL,status text NOT NULL DEFAULT 'Requested',created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS reviews(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),product_id uuid NOT NULL REFERENCES products,user_id uuid NOT NULL REFERENCES profiles,rating integer NOT NULL CHECK(rating BETWEEN 1 AND 5),body text NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(product_id,user_id));
CREATE TABLE IF NOT EXISTS notifications(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES profiles,message text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS audit_logs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),actor uuid REFERENCES profiles,action text NOT NULL,resource text NOT NULL,details text NOT NULL DEFAULT '',created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS pages(slug text PRIMARY KEY,title text NOT NULL,body text NOT NULL,title_bn text NOT NULL DEFAULT '',body_bn text NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS settings(key text PRIMARY KEY,value text NOT NULL);
CREATE TABLE IF NOT EXISTS newsletter(email text PRIMARY KEY,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS tickets(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),email text NOT NULL,message text NOT NULL,status text NOT NULL DEFAULT 'Open',created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS media(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),mime text NOT NULL,bytes bytea NOT NULL);
CREATE TABLE IF NOT EXISTS attempts(key text PRIMARY KEY,count integer NOT NULL,until_at timestamptz NOT NULL);
CREATE INDEX IF NOT EXISTS orders_user ON orders(user_id,created_at DESC);
CREATE INDEX IF NOT EXISTS orders_staff ON orders(assigned_to,status);
CREATE INDEX IF NOT EXISTS item_order ON order_items(order_id);
CREATE INDEX IF NOT EXISTS movement_product ON inventory_movements(product_id);
CREATE INDEX IF NOT EXISTS product_catalogue ON products(active,category_id,brand_id);
REVOKE ALL ON SCHEMA wz FROM PUBLIC;
DO $$ DECLARE item record; BEGIN
 FOR item IN SELECT tablename FROM pg_tables WHERE schemaname='wz' LOOP
 EXECUTE format('ALTER TABLE wz.%I ENABLE ROW LEVEL SECURITY',item.tablename);
 END LOOP;
END $$;
DROP POLICY IF EXISTS own_orders ON orders;
CREATE POLICY own_orders ON orders FOR SELECT USING (user_id::text = nullif(current_setting('wz.user_id',true),'') OR assigned_to::text = nullif(current_setting('wz.user_id',true),''));
DROP POLICY IF EXISTS own_notifications ON notifications;
CREATE POLICY own_notifications ON notifications FOR SELECT USING (user_id::text = nullif(current_setting('wz.user_id',true),''));
DROP POLICY IF EXISTS own_addresses ON customer_addresses;
CREATE POLICY own_addresses ON customer_addresses USING (user_id::text=nullif(current_setting('wz.user_id',true),'')) WITH CHECK (user_id::text=nullif(current_setting('wz.user_id',true),''));

