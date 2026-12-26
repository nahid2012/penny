# How Penny works

## Runtime and UI

Penny is a React application built with Vite and packaged for Android with
Capacitor. `src/main.jsx` mounts `src/App.jsx`; the app initializes the database
before rendering its Home, History, and Settings tabs. Expense and receipt
forms are presented from the app shell. Android's back button closes the active
form or view before exiting the app.

The UI is split into focused components:

- `Dashboard.jsx` loads the selected month's summary and recent expenses.
- `History.jsx` combines date, category, and text filters.
- `ExpenseSheet.jsx` edits a single amount and category.
- `ReceiptEditor.jsx` and `ReceiptView.jsx` create and display itemized
  shopping receipts.
- `Settings.jsx` exposes export and restore.

`config.js` is the source of truth for the supported currency (BDT) and seeded
categories. Haptic feedback is optional UI polish; it is not part of data
storage.

## Storage and migrations

`src/db.js` is the persistence boundary. It opens the local SQLite database
named `penny`, creates any missing built-in categories, and applies
`MIGRATIONS` in sequence using SQLite's `PRAGMA user_version`.

Append schema changes as new migrations. Do not edit migrations already
released: existing installations have already applied them. Test upgrades from
the previous schema, including preservation of existing data.

The current schema has:

- `categories`: seeded category names.
- `expenses`: one row per transaction. Amounts are integer minor units.
- `expense_items`: receipt lines with integer unit prices, quantities, and line
  totals.
- `expense_lines`: a view that represents each simple expense once and each
  receipt item once for category reporting.

## Money and receipt invariants

Money is stored as integer minor units (one BDT = 100 minor units), not binary
floating-point amounts. Input parsing, formatting, and receipt line arithmetic
live in `src/money.js`. Receipt quantities are integer thousandths (for
example, `1.5` is stored as `1500`); line totals use integer arithmetic and
round half-up to the nearest minor unit.

An expense has `kind = 'simple'` or `kind = 'receipt'`:

- A simple expense's `amount_minor` is its total.
- A receipt's `amount_minor` is the sum of its item line totals. Its header row
  and item rows are written together in a transaction.
- Month totals sum expense headers, so each receipt counts once.
- Category totals use `expense_lines`, so a receipt contributes by item and is
  never counted twice.

Keep these invariants intact when changing reports, filters, imports, or schema.
Database operations validate inputs before writing; multi-statement receipt and
restore operations are transactional.

## Tests

Vitest covers amount and quantity arithmetic, receipt validation and totals,
database migration from schema version 1, filtering, and backup round-trips.
The database tests use `capacitor-shim.js` to provide SQLite in the Node test
environment; this shim is not the Android runtime.
