# How Penny works

## Runtime and UI

Penny is a React application built with Vite and packaged for Android with
Capacitor. `src/main.jsx` mounts `src/app/App.jsx`; the app initializes the database
before rendering its Home, History, and Settings tabs. Expense and receipt
forms are presented from the app shell. Android's back button closes the active
form or view before exiting the app.

The source is organized by responsibility:

- `src/app/` contains the app shell and top-level navigation.
- `src/features/` contains the Dashboard, History, Settings, transaction, and
  receipt screens.
- `src/data/` contains the SQLite persistence boundary and database tests.
- `src/domain/` contains receipt validation and aggregation logic.
- `src/services/` contains backup and notification integrations.
- `src/shared/` contains reusable UI, configuration, formatting, and hooks.
- `src/styles/` contains global styles.

The app entry point remains `src/main.jsx`. `src/shared/config.js` is the source
of truth for the supported currency (BDT) and seeded categories. Haptic
feedback is optional UI polish; it is not part of data storage.

## Storage and migrations

`src/data/db.js` is the persistence boundary. It opens the local SQLite database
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
- `income`: income transactions.
- `presets`: reusable quick-add expense entries.
- `recurring`: recurring income and expense templates, including their next
  scheduled date and whether they post automatically or need review.
- `expense_lines`: a view that represents each simple expense once and each
  receipt item once for category reporting.

Recurring items can be weekly, monthly, or yearly. Automatic items post at
their scheduled date when the app starts or resumes. Before that date, a fixed
item can be recorded as paid today; its transaction uses today's date, while
the next occurrence is calculated from the original schedule. Variable items
appear on the Dashboard for the user to enter an amount or skip. A variable
item may have a default amount that prefills the entry but can be changed.

Database migrations are currently at schema version 7. Backup JSON has its own
version and the current export format is version 6; see
[Data and backups](data-and-backups.md).

## Backup storage

`src/services/backup.js` coordinates daily private backups, weekly public backups,
manual exports, restore safety copies, and retention. Daily files live in the
app's private `Directory.Data` storage. Public files are managed by
`BackupFolderPlugin.java` using Android's Storage Access Framework. The user
grants access directly to `/storage/emulated/0/Penny`, a folder at the root of
Internal Storage; if it is missing, the user creates it in a file manager
before granting access. Penny stores a persisted content-URI permission for
that folder and does not access the storage root or request broad
external-storage permissions.

Automatic backup checks run on app startup and resume. They are not scheduled
for execution while the app is closed. SAF grants do not survive uninstall,
although public files do.

## Money and receipt invariants

Money is stored as integer minor units (one BDT = 100 minor units), not binary
floating-point amounts. Input parsing, formatting, and receipt line arithmetic
live in `src/shared/money.js`. Receipt quantities are integer thousandths (for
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
recurring schedules and early payments, database migration from schema version
1, filtering, and backup round-trips.
The database tests use `capacitor-shim.js` to provide SQLite in the Node test
environment; this shim is not the Android runtime.
