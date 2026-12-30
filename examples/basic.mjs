import {
  assignCourier,
  createOrder,
  createRunSheet,
  createZoneRegistry,
  formatMoney,
  reconcileCash,
  transitionOrder,
  whatsappMessageFor,
} from "../src/index.js";

// Merchant configures their own zone fees (minor units: 2500 = ₪25.00).
const zones = createZoneRegistry({
  west_bank: { fee: 2500 },
  gaza: { enabled: false }, // placeholder until a route exists
});

let order = createOrder({
  id: "AB-1001",
  customer: { name: "Layla Haddad", phone: "0599 123 456", address: "Hebron, Ein Sara St." },
  items: [
    { sku: "VAC-01", name: "Cordless vacuum", qty: 1, unitPrice: 34900 },
    { sku: "FLT-02", name: "HEPA filter", qty: 2, unitPrice: 4500 },
  ],
  zoneId: "west_bank",
  zones,
});

console.log(`Order ${order.id}: subtotal ${formatMoney(order.subtotal)}, ` +
  `delivery ${formatMoney(order.deliveryFee)} (free shipping: ${order.freeShipping}), ` +
  `total on delivery ${formatMoney(order.total)}`);

const confirm = whatsappMessageFor(order, "confirmation", "ar");
console.log("\nWhatsApp confirmation (Arabic):");
console.log(confirm.message);
console.log(confirm.link);

order = transitionOrder(order, "confirmed", { actor: "merchant" });
order = transitionOrder(order, "packed", { actor: "warehouse" });
order = assignCourier(order, { id: "courier-7", name: "Omar", phone: "0597000111" });
order = transitionOrder(order, "out_for_delivery", { actor: "courier-7" });

const sheet = createRunSheet([order], "courier-7");
console.log("\nRun sheet:", sheet);

order = transitionOrder(order, "delivered", { actor: "courier-7", note: "Cash collected" });

const reconciliation = reconcileCash({
  orders: [order],
  collectedCash: order.total,
  courierId: "courier-7",
  merchantFeeRate: 0.03,
});
console.log("\nReconciliation:", reconciliation);
console.log(`Merchant payout: ${formatMoney(reconciliation.merchantPayout)}`);
console.log("\nAudit trail:");
for (const entry of order.audit) {
  console.log(`  ${entry.at}  ${entry.from ?? "∅"} -> ${entry.to}  (${entry.actor}) ${entry.note}`);
}
