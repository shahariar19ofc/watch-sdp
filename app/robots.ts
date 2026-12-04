export default function robots() {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/admin",
        "/employee",
        "/super-admin",
        "/account",
        "/api",
        "/order",
        "/checkout",
      ],
    },
  };
}
