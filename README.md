# Ala Babak — على بابك

**Cash-on-delivery operations core for Palestine / MENA merchants.**

![Demo dashboard](docs/demo.svg)

Most commerce in Palestine and much of the region still runs on cash on
delivery, WhatsApp confirmation, and a courier with a notebook. Ala Babak
("at your door") is a small, zero-dependency JavaScript core that models
that workflow properly: a guarded order state machine, configurable
delivery zones, courier run sheets, a cash reconciliation ledger, and
Arabic/English WhatsApp message templates.

> العربية: [README.ar.md](README.ar.md) · Demo: [live demo](https://qaisamro.github.io/ala-babak/demo/)

## Features

- **Order state machine** — `new → confirmed → packed → out_for_delivery →
  delivered / failed / returned / cancelled`, with illegal transitions
  rejected, retry attempts counted, and a full audit trail per order.
  Transitions are immutable: every call returns a new order object.
- **Delivery zones** — West Bank, Jerusalem and Inside 48 out of the box,
  plus a disabled Gaza placeholder you price and enable only when a route
  exists. Fees, ETAs and extra zones are fully configurable.
- **COD totals** — integer minor units everywhere (no float drift),
  discounts, and a free-shipping threshold.
- **Courier run sheets** — per-courier order counts by status/zone, cash
  still to collect, cash already collected.
- **Cash reconciliation** — expected vs. collected cash for delivered
  orders, platform fees (rate + flat), merchant payout, and
  `balanced / short / over` discrepancy reporting.
- **Failed-delivery reason codes** — `customer_unreachable`,
  `customer_refused`, `wrong_address`, `checkpoint_delay`, … each with
  Arabic and English labels and a `retryable` flag.
- **WhatsApp templates** — confirmation, out-for-delivery, delivered and
  failed messages in Arabic and English, with ready-to-open `wa.me` links
  and Palestinian phone-number normalisation.
- **TypeScript types** included (`index.d.ts`), zero runtime dependencies,
  Node ≥ 20.

## Quick start

```bash
npm test          # node:test suite
npm run example   # end-to-end walkthrough
```

```js
import {
  createOrder, transitionOrder, assignCourier,
  reconcileCash, whatsappMessageFor, formatMoney,
} from "ala-babak";

let order = createOrder({
  id: "AB-1001",
  customer: { name: "Layla Haddad", phone: "0599 123 456", address: "Hebron" },
  items: [{ sku: "VAC-01", name: "Cordless vacuum", qty: 1, unitPrice: 34900 }],
  zoneId: "west_bank",           // ₪20 fee, free over ₪200
});

console.log(formatMoney(order.total));            // ₪349.00 (free shipping)
console.log(whatsappMessageFor(order, "confirmation", "ar").link);

order = transitionOrder(order, "confirmed", { actor: "merchant" });
order = transitionOrder(order, "packed");
order = assignCourier(order, { id: "courier-7", name: "Omar" });
order = transitionOrder(order, "out_for_delivery");
order = transitionOrder(order, "delivered", { note: "Cash collected" });

const result = reconcileCash({
  orders: [order],
  collectedCash: order.total,
  merchantFeeRate: 0.03,
});
console.log(result.status, formatMoney(result.merchantPayout)); // balanced …
```

All money values are **integer minor units** (agorot/cents):
`2000` means ₪20.00.

## Configuring zones

```js
import { createZoneRegistry, quoteDelivery } from "ala-babak";

const zones = createZoneRegistry({
  west_bank: { fee: 2500 },                          // override a fee
  gaza: { enabled: true, fee: 8000, etaDays: [5, 10] }, // enable the placeholder
  ramallah_express: { en: "Ramallah Express", ar: "رام الله سريع",
                      fee: 1000, etaDays: [0, 1] },  // add a zone
});

quoteDelivery("jerusalem", 15000, { zones });
// { zoneId: "jerusalem", fee: 3000, etaDays: [1, 3], freeShipping: false, available: true }
```

## API summary

| Function | Purpose |
| --- | --- |
| `createOrder(input)` | Validate + price a COD order, seed audit trail |
| `transitionOrder(order, next, opts)` | Guarded, immutable status change |
| `canTransition(order, next)` | Check the state machine |
| `assignCourier(order, courier)` | Attach a courier (not to terminal orders) |
| `createZoneRegistry(overrides)` | Merchant zone configuration |
| `quoteDelivery(zoneId, subtotal, opts)` | Fee / ETA / free-shipping quote |
| `computeTotals(items, opts)` | Subtotal, discount, delivery, total |
| `createRunSheet(orders, courierId)` | Courier run summary + cash to collect |
| `reconcileCash(opts)` | Expected vs collected, fees, payout, discrepancy |
| `whatsappTemplate(order, type, locale)` | Render ar/en message text |
| `whatsappMessageFor(order, type, locale)` | Message + `wa.me` link |
| `normalizePhone` / `buildWhatsAppLink` | Phone handling for WhatsApp |
| `failureReasonLabel(code, locale)` | Localised failure reason |
| `formatMoney(minorUnits, currency, locale)` | Display formatting |

See [docs/architecture.md](docs/architecture.md) for design notes.

## Scope & limitations

Ala Babak is an operations **core**, not a storefront: there is no
database, authentication, payment gateway, or WhatsApp Business API
integration — `wa.me` links open the chat, a human (or your own sender)
presses send. Default zone fees are illustrative examples; configure your
own. Persist orders however you like — they are plain JSON objects.

## License

MIT © 2026 Qais Ahmad Amro
