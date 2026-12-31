---
applyTo: "src/data/**,src/domain/**,src/services/**,android/app/src/main/java/**"
---

# Backend, data, and platform integrations

## Boundaries

- `src/data/db.js` is the sole SQLite persistence boundary. Keep SQL, input validation, schema migrations, and backup serialization there; UI components should call its exported operations instead of issuing SQL.
- Keep reusable business rules that do not require I/O in `src/domain/`. Put platform orchestration in `src/services/`; native Android implementation belongs in the registered Capacitor plugin under `android/app/src/main/java/`.
- Keep browser/test adapters distinct from native runtime behavior. `capacitor-shim.js` is a Node test adapter, not a production implementation.
- Validate data at the persistence boundary, even when the UI also validates it. Use parameterized SQL for values.

## Data invariants

- Money is integer minor units (100 per BDT); avoid floating-point currency arithmetic.
- Receipt quantity is integer thousandths; line totals use integer arithmetic and half-up rounding.
- A simple expense is counted once from its `expenses` row. A receipt stores one header plus item rows written together transactionally; its `amount_minor` is the item-total sum.
- Month/history totals sum expense headers. Category totals use `expense_lines`, which exposes simple expenses and receipt items without double-counting.
- Database schema changes are append-only entries in `MIGRATIONS` in `src/data/db.js`; advance `PRAGMA user_version` and never edit a migration that may already have shipped.
- Test upgrades from an older schema with existing data. The integration test seeds schema version 1; retain and extend that regression coverage for migration changes.
- Backup JSON has its own version, independent of SQLite's version. Validate imports before replacing data and preserve the pre-restore safety-copy behavior.
- User descriptions, receipts, backups, and financial records are sensitive. Do not log them or commit real records.

## Native integrations

- Keep native file access restricted to the intended user-granted location. Do not add broad external-storage permissions or bypass Android's Storage Access Framework.
- JavaScript integrations should use the existing service/plugin boundary and surface failures to callers; avoid silent success fallbacks.
- App lifecycle work runs on startup and resume. Changes to recurring catch-up, backup scheduling, or notifications must account for both paths and avoid duplicate side effects.
- Changes to plugins, SQLite runtime behavior, sharing, permissions, or lifecycle require Android emulator/device validation in addition to relevant automated checks.

## Comments

- Explain non-obvious schema constraints, migration compatibility, rounding/units, transaction boundaries, restore replacement semantics, and platform permission assumptions near the code they protect.
- Update or remove comments when the associated invariant or behavior changes.
