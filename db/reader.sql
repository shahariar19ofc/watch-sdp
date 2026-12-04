SET search_path TO wz,public;
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='wz_reader') THEN CREATE ROLE wz_reader NOLOGIN; END IF; END $$;
GRANT wz_reader TO CURRENT_USER;
GRANT USAGE ON SCHEMA wz TO wz_reader;
GRANT SELECT ON orders,payments,order_status_history,returns,notifications,customer_addresses TO wz_reader;
GRANT SELECT(id,order_id,product_id,sku,name,quantity,unit_price,regular_price) ON order_items TO wz_reader;
DROP POLICY IF EXISTS own_orders ON orders;
CREATE POLICY own_orders ON orders FOR SELECT TO wz_reader USING (
 user_id::text=nullif(current_setting('wz.user_id',true),'') OR assigned_to::text=nullif(current_setting('wz.user_id',true),'')
 OR owner=nullif(current_setting('wz.owner',true),'')
);
DO $$ DECLARE tab text; BEGIN
 FOREACH tab IN ARRAY ARRAY['payments','order_items','order_status_history','returns'] LOOP
 EXECUTE format('DROP POLICY IF EXISTS own_order_children ON wz.%I',tab);
 EXECUTE format('CREATE POLICY own_order_children ON wz.%I FOR SELECT TO wz_reader USING (EXISTS(SELECT 1 FROM wz.orders o WHERE o.id=order_id))',tab);
 END LOOP;
END $$;
