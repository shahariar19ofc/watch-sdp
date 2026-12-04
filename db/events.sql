SET search_path TO wz,public;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS gateway_url text;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS provider_reference text UNIQUE;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS status_revision integer NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS payment_events(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),order_id uuid NOT NULL REFERENCES orders,kind text NOT NULL,amount integer NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE payment_events ENABLE ROW LEVEL SECURITY;
CREATE OR REPLACE FUNCTION wz.track_cash_event() RETURNS trigger LANGUAGE plpgsql SET search_path=wz,pg_temp AS $$
BEGIN
 IF NEW.status='Paid' AND OLD.status IN ('Pending','On hold') THEN INSERT INTO payment_events(order_id,kind,amount) VALUES(NEW.order_id,'Collection',NEW.amount); END IF;
 IF NEW.refunded>OLD.refunded THEN INSERT INTO payment_events(order_id,kind,amount) VALUES(NEW.order_id,'Refund',NEW.refunded-OLD.refunded); END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS record_cash ON payments;
CREATE TRIGGER record_cash AFTER UPDATE ON payments FOR EACH ROW EXECUTE FUNCTION wz.track_cash_event();
