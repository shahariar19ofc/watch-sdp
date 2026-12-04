import type { Tx } from "./database.ts";
import type { Actor } from "./identity.ts";
import { can, requireThat } from "./security.ts";
import { reportTypes } from "./report-types.ts";
export async function report(
  t: Tx,
  a: Actor,
  type: string,
  from = "",
  to = "",
) {
  requireThat(
    can(a.user, "reports.view") && a.user?.role !== "employee",
    "Permission denied.",
    403,
  );
  requireThat(reportTypes.includes(type), "Unknown report.");
  const queries: Record<string, string> = {
    Orders:
      "SELECT number,name,status,subtotal,discount,shipping,total,created_at FROM orders o",
    Products: "SELECT sku,name,price,sale,cost,stock,active FROM products",
    Inventory:
      "SELECT p.sku,p.name,m.delta,m.reason,m.created_at FROM inventory_movements m JOIN products p ON p.id=m.product_id",
    Customers:
      "SELECT name,email,phone,active,created_at FROM profiles WHERE role='customer'",
    "Staff activity":
      "SELECT u.name,l.action,l.resource,l.details,l.created_at FROM audit_logs l LEFT JOIN profiles u ON u.id=l.actor",
    Payments:
      "SELECT o.number,p.method,p.status,p.amount,p.refunded,o.created_at FROM payments p JOIN orders o ON o.id=p.order_id",
    Cancellations:
      "SELECT o.number,o.total,h.note,h.created_at FROM orders o JOIN order_status_history h ON h.order_id=o.id WHERE h.status='Cancelled'",
    Refunds:
      "SELECT o.number,p.refunded,p.updated_at FROM payments p JOIN orders o ON o.id=p.order_id WHERE p.refunded>0",
    Brands:
      "SELECT b.name,sum(i.quantity)::int units,sum(i.unit_price*i.quantity)::float merchandise_value FROM order_items i JOIN products p ON i.product_id=p.id JOIN brands b ON b.id=p.brand_id JOIN orders o ON o.id=i.order_id WHERE o.status='Delivered' GROUP BY b.name",
    "Merchandise margin":
      "SELECT o.number,o.subtotal-o.discount AS merchandise_sales,sum(i.cost*i.quantity)::int snapshot_cost,p.refunded AS cash_refunded,o.subtotal-o.discount-sum(i.cost*i.quantity) AS margin_before_refunds_and_expenses FROM orders o JOIN order_items i ON i.order_id=o.id JOIN payments p ON p.order_id=o.id WHERE o.status='Delivered' GROUP BY o.id,p.refunded",
  };
  if (type.endsWith("receipts")) {
    const period = type.startsWith("Daily")
      ? "day"
      : type.startsWith("Monthly")
        ? "month"
        : "year";
    return t.q(
      "SELECT date_trunc('" +
        period +
        "',p.created_at AT TIME ZONE 'Asia/Dhaka')::date period,coalesce(sum(p.amount) FILTER(WHERE kind='Collection'),0)::float gross_collected,coalesce(sum(p.amount) FILTER(WHERE kind='Refund'),0)::float refunds,sum(CASE WHEN kind='Collection' THEN p.amount ELSE -p.amount END)::float net_collected FROM payment_events p WHERE true AND ($1::date IS NULL OR (p.created_at AT TIME ZONE 'Asia/Dhaka')::date >= $1) AND ($2::date IS NULL OR (p.created_at AT TIME ZONE 'Asia/Dhaka')::date <= $2) GROUP BY 1 ORDER BY 1",
      [from || null, to || null],
    );
  }
  return t.q(queries[type]);
}
