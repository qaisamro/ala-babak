# Contributing

Thanks for your interest in Ala Babak.

## Ground rules

- **Zero runtime dependencies.** The core stays pure ESM JavaScript so it
  can run anywhere. Dev tooling should also prefer Node's built-ins
  (`node:test`) over new packages.
- **Money is integer minor units.** Any new amount field must validate
  with the same rules as existing ones — no floats for money.
- **Arabic and English together.** New user-facing strings (templates,
  labels) need both `ar` and `en` versions in the same change.
- **Real-world honesty.** Delivery zones, fees and ETAs must reflect
  routes that actually exist; keep placeholders clearly disabled.

## Workflow

1. Fork and create a branch.
2. Make your change in `src/index.js` and update `index.d.ts` to match.
3. Add or update tests in `test/` — `npm test` must pass.
4. Run `npm run example` to sanity-check the walkthrough.
5. Update `CHANGELOG.md` under "Unreleased" and the READMEs if the
   public API changed.
6. Open a pull request describing the merchant workflow your change
   improves.

## Reporting issues

Include the order/zone configuration involved, expected vs. actual
behaviour, and your Node version. Please do not paste real customer
names, phone numbers or addresses — fictional examples only.
