export const grants = [
  "products.manage",
  "inventory.manage",
  "orders.view",
  "orders.confirm",
  "orders.process",
  "orders.ship",
  "orders.deliver",
  "orders.cancel",
  "orders.assign",
  "customers.manage",
  "coupons.manage",
  "reports.view",
  "payments.manage",
  "content.manage",
  "settings.manage",
  "support.manage",
] as const;
export const employeeGrants = [
  "orders.view",
  "orders.confirm",
  "orders.process",
  "orders.ship",
  "orders.deliver",
  "orders.cancel",
  "products.manage",
  "inventory.manage",
  "support.manage",
];
export const workflow: Record<string, string[]> = {
  Pending: ["Confirmed", "Cancelled"],
  Confirmed: ["Processing", "Cancelled"],
  Processing: ["Shipped", "Cancelled"],
  Shipped: ["Out for delivery", "Delivery failed"],
  "Out for delivery": ["Delivered", "Delivery failed"],
  "Delivery failed": ["Out for delivery", "Cancelled"],
  Delivered: [],
  Cancelled: [],
};
export const transitionGrant: Record<string, string> = {
  Confirmed: "orders.confirm",
  Processing: "orders.process",
  Shipped: "orders.ship",
  "Out for delivery": "orders.ship",
  "Delivery failed": "orders.ship",
  Delivered: "orders.deliver",
  Cancelled: "orders.cancel",
};
export const homeFor = (role: string) =>
  role === "customer" ? "/account" : "/" + role;
export type Row = Record<string, any>;
export type User = {
  id: string;
  name: string;
  email: string;
  role: string;
  permissions: string[];
  phone: string;
};
export function can(u: User | null, perm: string) {
  return (
    !!u &&
    (u.role === "super-admin" ||
      (u.role !== "customer" && u.permissions.includes(perm)))
  );
}
