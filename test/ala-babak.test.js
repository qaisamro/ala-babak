import assert from "node:assert/strict";
import { test } from "node:test";
import {
  assignCourier,
  buildWhatsAppLink,
  canTransition,
  computeTotals,
  createOrder,
  createRunSheet,
  createZoneRegistry,
  failureReasonLabel,
  formatMoney,
  normalizePhone,
  quoteDelivery,
  reconcileCash,
  transitionOrder,
  whatsappMessageFor,
  whatsappTemplate,
} from "../src/index.js";

function makeOrder(overrides = {}) {
  return createOrder({
    id: "AB-1",
    customer: { name: "Layla Haddad", phone: "0599123456", address: "Hebron" },
    items: [{ sku: "A", name: "Widget", qty: 2, unitPrice: 5000 }],
    zoneId: "west_bank",
    ...overrides,
  });
}

function deliveredOrder(overrides = {}) {
  let order = makeOrder(overrides);
  order = transitionOrder(order, "confirmed");
  order = transitionOrder(order, "packed");
  order = assignCourier(order, { id: "c1", name: "Omar" });
  order = transitionOrder(order, "out_for_delivery");
  return transitionOrder(order, "delivered");
}

test("createOrder computes subtotal, zone fee and total in minor units", () => {
  const order = makeOrder();
  assert.equal(order.status, "new");
  assert.equal(order.subtotal, 10000);
  assert.equal(order.deliveryFee, 2000);
  assert.equal(order.total, 12000);
  assert.equal(order.freeShipping, false);
  assert.equal(order.audit.length, 1);
});

test("free-shipping threshold zeroes the delivery fee", () => {
  const order = makeOrder({
    items: [{ sku: "B", name: "Big", qty: 1, unitPrice: 20000 }],
  });
  assert.equal(order.deliveryFee, 0);
  assert.equal(order.freeShipping, true);
  assert.equal(order.total, 20000);
});

test("discount applies before the free-shipping check and cannot exceed subtotal", () => {
  const totals = computeTotals(
    [{ qty: 1, unitPrice: 21000 }],
    { zoneId: "west_bank", discount: 2000 },
  );
  assert.equal(totals.deliveryFee, 2000); // 19000 after discount < 20000
  assert.throws(
    () => computeTotals([{ qty: 1, unitPrice: 100 }], { zoneId: "west_bank", discount: 200 }),
    /discount cannot exceed/,
  );
});

test("zone fees differ per zone and Gaza placeholder is unavailable", () => {
  assert.equal(quoteDelivery("west_bank", 0).fee, 2000);
  assert.equal(quoteDelivery("jerusalem", 0).fee, 3000);
  assert.equal(quoteDelivery("inside_48", 0).fee, 6000);
  const gaza = quoteDelivery("gaza", 0);
  assert.equal(gaza.available, false);
  assert.equal(gaza.fee, null);
  assert.throws(() => makeOrder({ zoneId: "gaza" }), /not available/);
  assert.throws(() => quoteDelivery("atlantis", 0), /unknown delivery zone/);
});

test("createZoneRegistry overrides fees, enables Gaza and adds zones", () => {
  const zones = createZoneRegistry({
    west_bank: { fee: 1500 },
    gaza: { enabled: true, fee: 8000, etaDays: [5, 10] },
    ramallah_express: { en: "Ramallah Express", ar: "رام الله سريع", fee: 1000, etaDays: [0, 1] },
  });
  assert.equal(quoteDelivery("west_bank", 0, { zones }).fee, 1500);
  assert.equal(quoteDelivery("gaza", 0, { zones }).available, true);
  assert.equal(quoteDelivery("ramallah_express", 0, { zones }).fee, 1000);
  assert.throws(() => createZoneRegistry({ west_bank: { fee: -1 } }), /minor units/);
  assert.throws(() => createZoneRegistry({ west_bank: { etaDays: [3, 1] } }), /etaDays/);
});

test("happy path transitions append audit entries and do not mutate input", () => {
  const order = makeOrder();
  const confirmed = transitionOrder(order, "confirmed", { actor: "merchant" });
  assert.equal(order.status, "new");
  assert.equal(confirmed.status, "confirmed");
  assert.equal(confirmed.audit.length, 2);
  assert.deepEqual(
    confirmed.audit.map((a) => [a.from, a.to]),
    [[null, "new"], ["new", "confirmed"]],
  );
  assert.equal(confirmed.audit[1].actor, "merchant");
});

test("illegal transitions are rejected", () => {
  const order = makeOrder();
  assert.equal(canTransition(order, "delivered"), false);
  assert.throws(() => transitionOrder(order, "delivered"), /illegal transition: new -> delivered/);
  assert.throws(() => transitionOrder(order, "packed"), /illegal transition/);
  assert.throws(() => transitionOrder(order, "shipped"), /invalid target status/);
});

test("cancelled and returned are terminal", () => {
  const cancelled = transitionOrder(makeOrder(), "cancelled");
  assert.throws(() => transitionOrder(cancelled, "confirmed"), /illegal transition/);
  const returned = transitionOrder(deliveredOrder(), "returned", { note: "Customer return" });
  assert.equal(returned.status, "returned");
  assert.throws(() => transitionOrder(returned, "out_for_delivery"), /illegal transition/);
});

test("failed delivery requires a known reason code and can be retried", () => {
  let order = makeOrder();
  order = transitionOrder(order, "confirmed");
  order = transitionOrder(order, "packed");
  order = transitionOrder(order, "out_for_delivery");
  assert.equal(order.attempts, 1);
  assert.throws(() => transitionOrder(order, "failed"), /reasonCode is required/);
  assert.throws(
    () => transitionOrder(order, "failed", { reasonCode: "aliens" }),
    /unknown failure reason/,
  );
  order = transitionOrder(order, "failed", { reasonCode: "customer_unreachable" });
  assert.equal(order.failureReason, "customer_unreachable");
  order = transitionOrder(order, "out_for_delivery");
  assert.equal(order.attempts, 2);
  order = transitionOrder(order, "delivered");
  assert.ok(order.deliveredAt);
});

test("failure reason labels exist in Arabic and English", () => {
  assert.equal(failureReasonLabel("customer_refused", "en"), "Customer refused the order");
  assert.match(failureReasonLabel("checkpoint_delay", "ar"), /حاجز/);
  assert.throws(() => failureReasonLabel("nope"), /unknown failure reason/);
});

test("assignCourier rejects terminal orders", () => {
  const order = assignCourier(makeOrder(), { id: 7, name: "Omar" });
  assert.equal(order.courier.id, "7");
  const cancelled = transitionOrder(makeOrder(), "cancelled");
  assert.throws(() => assignCourier(cancelled, { id: "c1" }), /cannot assign/);
});

test("run sheet summarises a courier's orders and cash", () => {
  const out = (() => {
    let o = assignCourier(makeOrder({ id: "AB-2" }), { id: "c1", name: "Omar" });
    o = transitionOrder(o, "confirmed");
    o = transitionOrder(o, "packed");
    return transitionOrder(o, "out_for_delivery");
  })();
  const done = deliveredOrder({ id: "AB-3" });
  const other = assignCourier(makeOrder({ id: "AB-4" }), { id: "c2" });

  const sheet = createRunSheet([out, done, other], "c1");
  assert.equal(sheet.orderCount, 2);
  assert.deepEqual(sheet.byStatus, { out_for_delivery: 1, delivered: 1 });
  assert.equal(sheet.byZone.west_bank, 2);
  assert.equal(sheet.expectedCash, out.total);
  assert.equal(sheet.collectedCash, done.total);
});

test("reconciliation: balanced, fees and merchant payout", () => {
  const done = deliveredOrder();
  const result = reconcileCash({
    orders: [done],
    collectedCash: done.total,
    merchantFeeRate: 0.05,
    merchantFeeFlat: 100,
  });
  assert.equal(result.status, "balanced");
  assert.equal(result.expectedCash, 12000);
  assert.equal(result.fees, 700);
  assert.equal(result.merchantPayout, 11300);
  assert.equal(result.discrepancy, 0);
});

test("reconciliation: short and over discrepancies, ignores non-delivered", () => {
  const done = deliveredOrder();
  const pending = makeOrder({ id: "AB-9" });
  const short = reconcileCash({ orders: [done, pending], collectedCash: 11000 });
  assert.equal(short.status, "short");
  assert.equal(short.discrepancy, -1000);
  assert.equal(short.deliveredCount, 1);
  const over = reconcileCash({ orders: [done], collectedCash: 12500 });
  assert.equal(over.status, "over");
  assert.equal(over.discrepancy, 500);
  assert.throws(() => reconcileCash({ orders: [], collectedCash: -5 }), /minor units/);
  assert.throws(
    () => reconcileCash({ orders: [], collectedCash: 0, merchantFeeRate: 1.5 }),
    /merchantFeeRate/,
  );
});

test("normalizePhone handles local, +972 and 00 formats", () => {
  assert.equal(normalizePhone("0599 123 456"), "972599123456");
  assert.equal(normalizePhone("+972-59-912-3456"), "972599123456");
  assert.equal(normalizePhone("00972599123456"), "972599123456");
  assert.equal(normalizePhone("0791234567", "962"), "962791234567");
  assert.throws(() => normalizePhone("123"), /invalid phone/);
});

test("WhatsApp templates render in Arabic and English with totals", () => {
  const order = makeOrder();
  const ar = whatsappTemplate(order, "confirmation", "ar");
  assert.match(ar, /AB-1/);
  assert.match(ar, /الضفة الغربية/);
  const en = whatsappTemplate(order, "out_for_delivery", "en");
  assert.match(en, /out for delivery/);
  assert.match(whatsappTemplate(order, "delivered", "en"), /delivered/);
  assert.throws(() => whatsappTemplate(order, "promo"), /unknown WhatsApp template/);
  assert.throws(() => whatsappTemplate(order, "delivered", "fr"), /locale/);
});

test("whatsappMessageFor builds an encoded wa.me link", () => {
  const { message, link } = whatsappMessageFor(makeOrder(), "confirmation", "en");
  assert.ok(link.startsWith("https://wa.me/972599123456?text="));
  assert.equal(decodeURIComponent(link.split("?text=")[1]), message);
  assert.equal(buildWhatsAppLink("0599123456"), "https://wa.me/972599123456");
});

test("formatMoney renders minor units as currency", () => {
  assert.match(formatMoney(12000, "ILS", "en"), /120\.00/);
  assert.match(formatMoney(0, "ILS", "en"), /0\.00/);
  assert.throws(() => formatMoney(10.5), /integer/);
});

test("createOrder validates required fields and item shapes", () => {
  assert.throws(() => createOrder({}), /order id/);
  assert.throws(
    () => makeOrder({ items: [] }),
    /at least one item/,
  );
  assert.throws(
    () => makeOrder({ items: [{ qty: 0, unitPrice: 100 }] }),
    /qty/,
  );
  assert.throws(
    () => makeOrder({ items: [{ qty: 1, unitPrice: 10.5 }] }),
    /minor units/,
  );
  assert.throws(() => makeOrder({ zoneId: "nowhere" }), /unknown delivery zone/);
});

test("explicit deliveryFee overrides zone pricing", () => {
  const order = makeOrder({ deliveryFee: 0 });
  assert.equal(order.deliveryFee, 0);
  assert.equal(order.total, order.subtotal);
});
