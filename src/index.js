/**
 * Ala Babak — cash-on-delivery operations core for Palestine / MENA merchants.
 *
 * Zero dependencies. All money values are integer minor units
 * (e.g. agorot for ILS: 2000 = ₪20.00) to avoid floating-point drift.
 */

export const ORDER_STATUSES = Object.freeze([
  "new",
  "confirmed",
  "packed",
  "out_for_delivery",
  "delivered",
  "failed",
  "returned",
  "cancelled",
]);

/** Guarded transitions. Terminal states map to an empty list. */
export const TRANSITIONS = Object.freeze({
  new: Object.freeze(["confirmed", "cancelled"]),
  confirmed: Object.freeze(["packed", "cancelled"]),
  packed: Object.freeze(["out_for_delivery", "cancelled"]),
  out_for_delivery: Object.freeze(["delivered", "failed"]),
  failed: Object.freeze(["out_for_delivery", "returned", "cancelled"]),
  delivered: Object.freeze(["returned"]),
  returned: Object.freeze([]),
  cancelled: Object.freeze([]),
});

export const FAILED_REASONS = Object.freeze({
  customer_unreachable: Object.freeze({
    code: "customer_unreachable",
    en: "Customer unreachable",
    ar: "تعذّر الوصول إلى الزبون",
    retryable: true,
  }),
  customer_refused: Object.freeze({
    code: "customer_refused",
    en: "Customer refused the order",
    ar: "رفض الزبون استلام الطلب",
    retryable: false,
  }),
  wrong_address: Object.freeze({
    code: "wrong_address",
    en: "Wrong or incomplete address",
    ar: "العنوان خاطئ أو غير مكتمل",
    retryable: true,
  }),
  customer_postponed: Object.freeze({
    code: "customer_postponed",
    en: "Customer asked to postpone",
    ar: "طلب الزبون تأجيل التسليم",
    retryable: true,
  }),
  checkpoint_delay: Object.freeze({
    code: "checkpoint_delay",
    en: "Checkpoint / road delay",
    ar: "تأخير بسبب حاجز أو إغلاق طريق",
    retryable: true,
  }),
  area_inaccessible: Object.freeze({
    code: "area_inaccessible",
    en: "Area currently inaccessible",
    ar: "المنطقة غير قابلة للوصول حالياً",
    retryable: true,
  }),
  cash_not_ready: Object.freeze({
    code: "cash_not_ready",
    en: "Cash not ready",
    ar: "المبلغ النقدي غير جاهز",
    retryable: true,
  }),
  damaged_in_transit: Object.freeze({
    code: "damaged_in_transit",
    en: "Parcel damaged in transit",
    ar: "تضررت الشحنة أثناء النقل",
    retryable: false,
  }),
});

/**
 * Default delivery zones. Fees are examples in ILS minor units —
 * every merchant should configure their own via createZoneRegistry().
 * Gaza ships as a disabled placeholder: enable and price it explicitly
 * when a delivery route actually exists.
 */
export const DEFAULT_ZONES = Object.freeze({
  west_bank: Object.freeze({
    id: "west_bank",
    en: "West Bank",
    ar: "الضفة الغربية",
    fee: 2000,
    etaDays: Object.freeze([1, 3]),
    enabled: true,
  }),
  jerusalem: Object.freeze({
    id: "jerusalem",
    en: "Jerusalem",
    ar: "القدس",
    fee: 3000,
    etaDays: Object.freeze([1, 3]),
    enabled: true,
  }),
  inside_48: Object.freeze({
    id: "inside_48",
    en: "Inside 48",
    ar: "الداخل ٤٨",
    fee: 6000,
    etaDays: Object.freeze([2, 5]),
    enabled: true,
  }),
  gaza: Object.freeze({
    id: "gaza",
    en: "Gaza",
    ar: "غزة",
    fee: null,
    etaDays: null,
    enabled: false,
  }),
});

export const DEFAULT_FREE_SHIPPING_THRESHOLD = 20000; // ₪200.00

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function assertMinorUnits(value, field) {
  assert(
    Number.isInteger(value) && value >= 0,
    `${field} must be a non-negative integer in minor units, got ${value}`,
  );
}

function nowIso(at) {
  if (at instanceof Date) return at.toISOString();
  if (typeof at === "string" && at) return at;
  return new Date().toISOString();
}

/**
 * Merge merchant overrides over DEFAULT_ZONES.
 * Overrides may change fee/etaDays/enabled or add entirely new zones.
 */
export function createZoneRegistry(overrides = {}) {
  const registry = {};
  for (const [id, zone] of Object.entries(DEFAULT_ZONES)) {
    registry[id] = { ...zone, ...(overrides[id] ?? {}), id };
  }
  for (const [id, zone] of Object.entries(overrides)) {
    if (!registry[id]) {
      assert(zone && typeof zone === "object", `zone "${id}" must be an object`);
      registry[id] = { enabled: true, fee: null, etaDays: null, ...zone, id };
    }
  }
  for (const zone of Object.values(registry)) {
    if (zone.fee !== null && zone.fee !== undefined) assertMinorUnits(zone.fee, `zone ${zone.id} fee`);
    if (zone.etaDays != null) {
      assert(
        Array.isArray(zone.etaDays) && zone.etaDays.length === 2 &&
          zone.etaDays.every((d) => Number.isFinite(d) && d >= 0) &&
          zone.etaDays[0] <= zone.etaDays[1],
        `zone ${zone.id} etaDays must be [min, max] with min <= max`,
      );
    }
  }
  return Object.freeze(registry);
}

function resolveZone(zoneId, zones) {
  const registry = zones ?? DEFAULT_ZONES;
  const zone = registry[zoneId];
  assert(zone, `unknown delivery zone: ${zoneId}`);
  return zone;
}

/**
 * Quote delivery for a zone given an order subtotal (minor units).
 * Returns { zoneId, fee, etaDays, freeShipping, available }.
 * Unavailable (disabled or unpriced) zones return available:false, fee:null.
 */
export function quoteDelivery(zoneId, subtotal = 0, options = {}) {
  assertMinorUnits(subtotal, "subtotal");
  const zone = resolveZone(zoneId, options.zones);
  const threshold = options.freeShippingThreshold ?? DEFAULT_FREE_SHIPPING_THRESHOLD;
  if (threshold !== null) assertMinorUnits(threshold, "freeShippingThreshold");

  if (!zone.enabled || zone.fee === null || zone.fee === undefined) {
    return {
      zoneId,
      fee: null,
      etaDays: zone.etaDays ?? null,
      freeShipping: false,
      available: false,
    };
  }
  const freeShipping = threshold !== null && subtotal >= threshold;
  return {
    zoneId,
    fee: freeShipping ? 0 : zone.fee,
    etaDays: zone.etaDays ?? null,
    freeShipping,
    available: true,
  };
}

export function computeTotals(items, options = {}) {
  assert(Array.isArray(items) && items.length > 0, "order must contain at least one item");
  let subtotal = 0;
  for (const item of items) {
    assert(item && typeof item === "object", "each item must be an object");
    assert(Number.isInteger(item.qty) && item.qty > 0, `item qty must be a positive integer, got ${item.qty}`);
    assertMinorUnits(item.unitPrice, "item unitPrice");
    subtotal += item.qty * item.unitPrice;
  }
  const discount = options.discount ?? 0;
  assertMinorUnits(discount, "discount");
  assert(discount <= subtotal, "discount cannot exceed subtotal");

  let deliveryFee = options.deliveryFee;
  let quote = null;
  if (deliveryFee === undefined || deliveryFee === null) {
    assert(options.zoneId, "zoneId is required when deliveryFee is not given");
    quote = quoteDelivery(options.zoneId, subtotal - discount, options);
    assert(quote.available, `delivery zone "${options.zoneId}" is not available`);
    deliveryFee = quote.fee;
  }
  assertMinorUnits(deliveryFee, "deliveryFee");

  return {
    subtotal,
    discount,
    deliveryFee,
    total: subtotal - discount + deliveryFee,
    freeShipping: quote ? quote.freeShipping : deliveryFee === 0,
  };
}

/**
 * Create a COD order in status "new" with a seeded audit trail.
 * input: { id, customer:{name, phone, address?}, items, zoneId,
 *          currency?, discount?, deliveryFee?, freeShippingThreshold?,
 *          zones?, notes?, createdAt? }
 */
export function createOrder(input = {}) {
  assert(input.id, "order id is required");
  assert(input.customer?.name, "customer.name is required");
  assert(input.customer?.phone, "customer.phone is required");
  assert(input.zoneId, "zoneId is required");
  const zone = resolveZone(input.zoneId, input.zones);

  const totals = computeTotals(input.items, input);
  const createdAt = nowIso(input.createdAt);

  return {
    id: String(input.id),
    status: "new",
    customer: {
      name: input.customer.name,
      phone: input.customer.phone,
      address: input.customer.address ?? "",
    },
    items: input.items.map((item) => ({
      sku: item.sku ?? "",
      name: item.name ?? "",
      qty: item.qty,
      unitPrice: item.unitPrice,
      lineTotal: item.qty * item.unitPrice,
    })),
    zoneId: input.zoneId,
    zoneLabel: { en: zone.en ?? input.zoneId, ar: zone.ar ?? input.zoneId },
    currency: input.currency ?? "ILS",
    ...totals,
    courier: null,
    failureReason: null,
    attempts: 0,
    notes: input.notes ?? "",
    createdAt,
    updatedAt: createdAt,
    deliveredAt: null,
    audit: [
      { from: null, to: "new", at: createdAt, actor: "system", note: "Order created", reasonCode: null },
    ],
  };
}

export function canTransition(order, next) {
  return (TRANSITIONS[order?.status] ?? []).includes(next);
}

/**
 * Move an order to a new status. Returns a NEW order object (input is
 * not mutated) with the transition appended to the audit trail.
 * options: { actor?, note?, at?, reasonCode? }
 * "failed" requires a valid reasonCode from FAILED_REASONS.
 */
export function transitionOrder(order, next, options = {}) {
  assert(order && ORDER_STATUSES.includes(order.status), `invalid order status: ${order?.status}`);
  assert(ORDER_STATUSES.includes(next), `invalid target status: ${next}`);
  assert(
    canTransition(order, next),
    `illegal transition: ${order.status} -> ${next} (allowed: ${TRANSITIONS[order.status].join(", ") || "none"})`,
  );

  let reasonCode = options.reasonCode ?? null;
  if (next === "failed") {
    assert(reasonCode, "reasonCode is required when marking an order failed");
    assert(FAILED_REASONS[reasonCode], `unknown failure reason code: ${reasonCode}`);
  } else if (reasonCode !== null) {
    assert(FAILED_REASONS[reasonCode], `unknown failure reason code: ${reasonCode}`);
  }

  const at = nowIso(options.at);
  const updated = {
    ...order,
    status: next,
    updatedAt: at,
    failureReason: next === "failed" ? reasonCode : order.failureReason ?? null,
    attempts: next === "out_for_delivery" ? (order.attempts ?? 0) + 1 : order.attempts ?? 0,
    deliveredAt: next === "delivered" ? at : order.deliveredAt ?? null,
    audit: [
      ...(order.audit ?? []),
      {
        from: order.status,
        to: next,
        at,
        actor: options.actor ?? "system",
        note: options.note ?? "",
        reasonCode,
      },
    ],
  };
  return updated;
}

export function assignCourier(order, courier) {
  assert(courier?.id, "courier.id is required");
  assert(
    !["delivered", "returned", "cancelled"].includes(order.status),
    `cannot assign a courier to a ${order.status} order`,
  );
  return {
    ...order,
    courier: { id: String(courier.id), name: courier.name ?? "", phone: courier.phone ?? "" },
    audit: [
      ...(order.audit ?? []),
      {
        from: order.status,
        to: order.status,
        at: nowIso(),
        actor: "system",
        note: `Courier assigned: ${courier.name || courier.id}`,
        reasonCode: null,
      },
    ],
  };
}

/**
 * Summarise a courier's run: counts by status/zone, cash to collect
 * from orders still out, and cash already collected from delivered ones.
 */
export function createRunSheet(orders, courierId) {
  assert(Array.isArray(orders), "orders must be an array");
  const mine = courierId
    ? orders.filter((o) => o.courier?.id === String(courierId))
    : [...orders];

  const byStatus = {};
  const byZone = {};
  let expectedCash = 0;
  let collectedCash = 0;
  for (const order of mine) {
    byStatus[order.status] = (byStatus[order.status] ?? 0) + 1;
    byZone[order.zoneId] = (byZone[order.zoneId] ?? 0) + 1;
    if (order.status === "out_for_delivery") expectedCash += order.total;
    if (order.status === "delivered") collectedCash += order.total;
  }
  return {
    courierId: courierId ? String(courierId) : null,
    orderCount: mine.length,
    orderIds: mine.map((o) => o.id),
    byStatus,
    byZone,
    expectedCash,
    collectedCash,
    currency: mine[0]?.currency ?? "ILS",
  };
}

/**
 * Reconcile cash for delivered orders.
 * options: { orders, collectedCash, courierId?,
 *            merchantFeeRate? (0..1), merchantFeeFlat? (minor units) }
 * Payout = expected - fees. Discrepancy = collected - expected.
 */
export function reconcileCash(options = {}) {
  const { orders, collectedCash } = options;
  assert(Array.isArray(orders), "orders must be an array");
  assertMinorUnits(collectedCash, "collectedCash");
  const feeRate = options.merchantFeeRate ?? 0;
  const feeFlat = options.merchantFeeFlat ?? 0;
  assert(typeof feeRate === "number" && feeRate >= 0 && feeRate < 1, "merchantFeeRate must be in [0, 1)");
  assertMinorUnits(feeFlat, "merchantFeeFlat");

  const delivered = orders.filter(
    (o) =>
      o.status === "delivered" &&
      (!options.courierId || o.courier?.id === String(options.courierId)),
  );
  const expectedCash = delivered.reduce((sum, o) => sum + o.total, 0);
  const fees = Math.round(expectedCash * feeRate) + feeFlat * delivered.length;
  const discrepancy = collectedCash - expectedCash;

  return {
    deliveredCount: delivered.length,
    orderIds: delivered.map((o) => o.id),
    expectedCash,
    collectedCash,
    fees,
    merchantPayout: expectedCash - fees,
    discrepancy,
    status: discrepancy === 0 ? "balanced" : discrepancy < 0 ? "short" : "over",
    currency: delivered[0]?.currency ?? "ILS",
  };
}

/**
 * Normalise a phone number for wa.me: strips punctuation, converts
 * 00-prefix and local 0-prefix using defaultCountryCode (972 default).
 */
export function normalizePhone(phone, defaultCountryCode = "972") {
  assert(phone, "phone is required");
  let digits = String(phone).replace(/[^\d+]/g, "");
  if (digits.startsWith("+")) digits = digits.slice(1);
  else if (digits.startsWith("00")) digits = digits.slice(2);
  else if (digits.startsWith("0")) digits = defaultCountryCode + digits.slice(1);
  assert(/^\d{8,15}$/.test(digits), `invalid phone number: ${phone}`);
  return digits;
}

export function buildWhatsAppLink(phone, message, options = {}) {
  const digits = normalizePhone(phone, options.defaultCountryCode ?? "972");
  const base = `https://wa.me/${digits}`;
  return message ? `${base}?text=${encodeURIComponent(message)}` : base;
}

export function formatMoney(minorUnits, currency = "ILS", locale = "en") {
  assert(Number.isInteger(minorUnits), "minorUnits must be an integer");
  try {
    return new Intl.NumberFormat(locale === "ar" ? "ar-PS" : "en-US", {
      style: "currency",
      currency,
    }).format(minorUnits / 100);
  } catch {
    return `${(minorUnits / 100).toFixed(2)} ${currency}`;
  }
}

const TEMPLATES = {
  confirmation: {
    ar: (o) =>
      `مرحباً ${o.customer.name}، شكراً لطلبك رقم ${o.id}. المجموع عند الاستلام: ${formatMoney(o.total, o.currency, "ar")} شامل التوصيل إلى ${o.zoneLabel.ar}. هل تؤكد الطلب؟`,
    en: (o) =>
      `Hello ${o.customer.name}, thanks for order ${o.id}. Total on delivery: ${formatMoney(o.total, o.currency, "en")} including delivery to ${o.zoneLabel.en}. Please confirm your order.`,
  },
  out_for_delivery: {
    ar: (o) =>
      `مرحباً ${o.customer.name}، طلبك رقم ${o.id} خرج للتوصيل اليوم. يرجى تجهيز مبلغ ${formatMoney(o.total, o.currency, "ar")} عند الاستلام.`,
    en: (o) =>
      `Hello ${o.customer.name}, your order ${o.id} is out for delivery today. Please have ${formatMoney(o.total, o.currency, "en")} ready on delivery.`,
  },
  delivered: {
    ar: (o) =>
      `تم تسليم طلبك رقم ${o.id} بنجاح. شكراً لتسوقك معنا، ونتمنى أن ينال المنتج إعجابك!`,
    en: (o) =>
      `Your order ${o.id} has been delivered. Thank you for shopping with us — we hope you love it!`,
  },
  failed: {
    ar: (o) =>
      `مرحباً ${o.customer.name}، حاولنا توصيل طلبك رقم ${o.id} اليوم ولم نتمكن. هل يناسبك موعد آخر غداً؟`,
    en: (o) =>
      `Hello ${o.customer.name}, we tried to deliver order ${o.id} today but could not reach you. Would tomorrow work instead?`,
  },
};

export const WHATSAPP_TEMPLATE_TYPES = Object.freeze(Object.keys(TEMPLATES));

/** Render a WhatsApp message template. locale: "ar" | "en". */
export function whatsappTemplate(order, type, locale = "ar") {
  const template = TEMPLATES[type];
  assert(template, `unknown WhatsApp template: ${type} (known: ${WHATSAPP_TEMPLATE_TYPES.join(", ")})`);
  assert(locale === "ar" || locale === "en", `locale must be "ar" or "en", got ${locale}`);
  return template[locale](order);
}

/** Convenience: { message, link } ready to open or send. */
export function whatsappMessageFor(order, type, locale = "ar", options = {}) {
  const message = whatsappTemplate(order, type, locale);
  return { message, link: buildWhatsAppLink(order.customer.phone, message, options) };
}

export function failureReasonLabel(code, locale = "ar") {
  const reason = FAILED_REASONS[code];
  assert(reason, `unknown failure reason code: ${code}`);
  return locale === "en" ? reason.en : reason.ar;
}
