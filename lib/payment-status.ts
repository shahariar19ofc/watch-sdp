const codTransitions: Record<string, string[]> = {
  Pending: ["Paid", "On hold", "Failed", "Cancelled"],
  "On hold": ["Pending", "Paid", "Failed", "Cancelled"],
  Failed: ["Pending", "Cancelled"],
  Cancelled: ["Pending"],
};

export function paymentOptions(method: string, status: string, orderStatus: string) {
  if (method !== "COD" || orderStatus === "Cancelled") return [];
  return codTransitions[status] ?? [];
}

export function paymentLabel(status: string) {
  return status === "Paid" ? "Received" : status;
}
