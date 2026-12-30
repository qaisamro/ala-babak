# Changelog

All notable changes to this project are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.1.0] - 2026-12-30

### Added

- Guarded, immutable COD order state machine
  (`new → confirmed → packed → out_for_delivery → delivered / failed /
  returned / cancelled`) with per-order audit trail and retry counting.
- Configurable delivery zones: West Bank, Jerusalem, Inside 48, and a
  disabled Gaza placeholder; merchant overrides and custom zones via
  `createZoneRegistry`.
- COD totals in integer minor units with discounts and a free-shipping
  threshold.
- Courier assignment and run-sheet summaries (counts by status/zone,
  cash to collect, cash collected).
- Cash reconciliation ledger: expected vs. collected, platform fees
  (rate + flat), merchant payout, balanced/short/over discrepancies.
- Failed-delivery reason codes with Arabic/English labels and retryable
  flags.
- WhatsApp message templates (confirmation, out-for-delivery, delivered,
  failed) in Arabic and English with `wa.me` links and phone
  normalisation.
- TypeScript declarations, RTL demo dashboard with fictional data,
  end-to-end example, `node:test` suite, and CI on Node 20/22.
