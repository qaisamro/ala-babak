# Architecture

Ala Babak is a pure-function operations core. It owns no I/O: no database,
no network, no clock dependency beyond timestamps you may inject. Orders
are plain JSON objects, so any stack (Laravel, Node, Flutter via an API,
a spreadsheet export) can persist and transport them.

## Design decisions

### Money as integer minor units
Every amount — item prices, zone fees, discounts, collected cash — is an
integer count of minor units (agorot for ILS). COD reconciliation is
exactly where float drift becomes a real argument between a courier and a
merchant, so floats are rejected at the boundary. The only rounding in
the system is the platform fee rate, rounded once with `Math.round`.

### Guarded, immutable state machine
`TRANSITIONS` is the single source of truth for legal moves:

```
new ──► confirmed ──► packed ──► out_for_delivery ──► delivered ──► returned
 │          │            │              │  ▲
 │          │            │              ▼  │ retry
 └──────────┴────────────┴──► cancelled   failed ──► returned / cancelled
```

`transitionOrder` never mutates its input; it returns a new order with an
audit entry appended (`from`, `to`, `at`, `actor`, `note`, `reasonCode`).
That makes the audit trail a natural by-product of every change and keeps
the core safe to use inside reducers, queues, or event-sourced systems.
A `failed` transition requires a reason code from `FAILED_REASONS`, so
failure data is structured from day one — that is what later powers
"which zone fails most, and why" reporting.

### Zones as configuration, not code
Delivery geography in Palestine is not a generic "shipping method" list:
West Bank, Jerusalem and Inside 48 have different couriers, fees and
ETAs, and Gaza cannot be priced honestly without a real route. So the
defaults ship Gaza as a **disabled, unpriced placeholder**, and
`createZoneRegistry` lets each merchant override fees/ETAs, enable zones,
or add their own (e.g. a same-day city zone). Quoting an unavailable zone
returns `available: false` instead of silently inventing a fee.

### Reconciliation as a ledger check
`reconcileCash` compares three numbers that must agree at the end of a
courier's run: expected cash (sum of delivered COD totals), collected
cash (what the courier hands over), and the merchant payout after fees.
Discrepancies are reported as `short` / `over` with a signed amount —
never silently absorbed.

### WhatsApp via wa.me links
Confirmation happens on WhatsApp, but the WhatsApp Business API needs
approval, templates and per-message cost. `whatsappMessageFor` therefore
renders localised text plus a `wa.me` deep link: zero setup, works today,
and the same templates can later be sent through the Business API
unchanged. Phone normalisation handles local `05x`, `+972` and `00`
formats, with a configurable default country code for other MENA markets.

## Module layout

Everything lives in `src/index.js` (zero dependencies, ESM) with types in
`index.d.ts`:

- constants: `ORDER_STATUSES`, `TRANSITIONS`, `FAILED_REASONS`,
  `DEFAULT_ZONES`
- pricing: `createZoneRegistry`, `quoteDelivery`, `computeTotals`
- orders: `createOrder`, `canTransition`, `transitionOrder`,
  `assignCourier`
- operations: `createRunSheet`, `reconcileCash`
- messaging: `normalizePhone`, `buildWhatsAppLink`, `whatsappTemplate`,
  `whatsappMessageFor`, `failureReasonLabel`, `formatMoney`

`demo/index.html` is a self-contained RTL dashboard mock with fictional
data — no build step, no external assets. `examples/basic.mjs` walks one
order from creation to reconciliation.

## Testing

`node --test` (built-in runner, no dev dependencies) covers totals and
free-shipping boundaries, zone availability, every legal/illegal
transition class, failure-reason enforcement, run sheets, reconciliation
outcomes, phone normalisation and template rendering. CI runs the suite
on Node 20 and 22.

## Possible extensions

- Persistence adapters (SQLite/Postgres) and an HTTP API layer.
- WhatsApp Business API sender using the same templates.
- Courier route ordering by city, and per-zone failure analytics.
- Partial payments / deposits (e.g. delivery fee paid up front).
