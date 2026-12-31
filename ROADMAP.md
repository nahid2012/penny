# Penny: implementation plan

Instructions for an AI coding agent working in this repository.

## 1. Project

Penny is a personal expense tracker for one user: React 19 + Capacitor 8 + SQLite, Android, fully offline, currency BDT.

Decisions already made:

- No wallets or account balances. Track money in and money out only.
- Recurring items include fixed amounts (rent, internet) and variable ones (electricity).
- Backup must both protect against data loss and make moving to a new phone easy.
- Frequently typed entries (transport both ways, recharge) must be quick to add, including inside a receipt.
- Android-specific backup-folder access uses a small custom SAF plugin; do not request broad external-storage permissions.

## 2. Rules

1. Read `README.md`, `src/data/db.js`, `src/shared/money.js` and the tests before changing anything.
2. Do **one phase at a time**. After each, stop, report, and wait for the user to test on the phone.
3. All SQL stays in `src/data/db.js`.
4. Migrations are append-only. Never edit an existing one. Each new one ends with `PRAGMA user_version = N;`.
5. Money is integer minor units; quantities are integer thousandths. No floating-point storage.
6. `expenses.amount_minor` is the only amount that counts as spending. A receipt is one `expenses` row, and category figures come from `expense_lines`. Never double count.
7. Multi-row writes use one transaction (`executeSet`).
8. Every backup format change bumps the version and still reads all older versions. Validate the whole file before deleting anything.
9. Add tests with each feature. `npm test`, `npm run lint` and `npm run build` must pass before you report done.
10. The test database (`capacitor-shim.js`) is not the real plugin: its `execute` is not transactional. Anything involving migrations or plugins needs a device check, so list those checks in your report.
11. Ask before adding a dependency not named here, or when this plan is unclear or contradicts the code.

## Phase 0: fixes

- [x] `shareBackup` reports success when the share sheet is cancelled. Return `null` on cancel and show "Backup cancelled."
- [x] The floating + button can cover the last row. Raise `.app` bottom padding from `96px` to `150px`.
- [x] A too-large price × quantity says "Total is too small". Give overflow its own message.
- [x] A corrupt restore file shows the raw parser error. Show "This file is not a valid Penny backup."
- [x] `formatAmount` must render negatives as `-৳500.00`. Add a test.

**Before Phase 1, ask the user to export a backup and keep a copy off the phone.**

## Phase 1: income

**Data (migration 3).** A separate `income` table: `id`, `description` (non-empty), `amount_minor` (> 0), `source`, `income_date`, `notes`, `created_at`, `updated_at`; index on `income_date`. Sources live in `config.js`: Salary, Freelance, Gift, Other.

**UI**

- Add chooser: third option, "Income", with its own add/edit/delete sheet.
- Dashboard: main figure is Net (income − spent), with Income and Spent below. Category bars remain spending only. A month with only income is not "empty".
- History: one list sorted by date, with All / Expenses / Income filter. Income shows `+` in the accent colour. A category filter shows expenses only. Search covers income description and notes.
- List keys must include the type (`income-3`, `expense-3`), because IDs collide.

**Backup v3.** Add an `income` array. Restore replaces both expenses and income. Restoring a v1 or v2 file clears income, and the confirm dialog must say so. Update the test that expects version 2.

**Done when**

- [ ] A database seeded at v2 with receipts upgrades with identical totals.
- [ ] Spending totals are unchanged by adding income.
- [ ] v1, v2 and v3 files restore correctly.

## Phase 2: backup

**Data (migration 4).** `meta (key TEXT PRIMARY KEY, value TEXT)` for backup
dates and the last backed-up content hash. It is not exported.

- [x] Settings actions: daily private backups, **Save to Backup** in public
      `/storage/emulated/0/Penny`, and **Share backup**.
- [x] Daily private backups run on app start/resume and keep the newest 7.
- [x] Weekly public backups use a custom Android SAF plugin, require a
      user-granted Penny-folder tree, and keep the newest 5.
- [x] If weekly public backups are unavailable, ask about making a manual
      backup monthly.
- [x] Backup failures do not prevent app startup and are surfaced to the user.
- [x] Before restore, save a safety copy of current data. If that fails, do not
      restore.
- [x] Restore preview shows the file date and counts before confirming.

Automatic backups only run while the app starts or resumes; they are not
scheduled while Penny is closed. Daily backups are private and are deleted on
uninstall. Public files in `/storage/emulated/0/Penny` survive uninstall, but
the access grant does not, so after reinstall the user must grant access to the
Penny folder again. If that folder is missing, create it in a file manager
before granting access. Penny accesses only that folder, not the storage root.
A copy on the phone does not protect against losing the phone.

**Done when (on device)**

- [ ] The saved file is visible in a file manager.
- [ ] Daily private backups rotate, and weekly SAF backups appear in
      `/storage/emulated/0/Penny`.
- [ ] Manual Save to Backup and Share backup work.
- [ ] After reinstall, the app requests the Penny-folder grant again and can
      use existing public backups.

## Phase 3: quick-add presets

**Data (migration 5).** `presets`: `id`, `label`, `category_id`, `unit_price_minor` (nullable for amounts that vary), `quantity_milli` (default 1000), `position`.

Example: "Office rickshaw, both ways" is Transport, price one way, quantity 2. These examples are illustrations; do not seed any.

- [x] Settings: add, edit, delete and reorder presets.
- [x] Add chooser: preset chips. Tapping one opens the expense sheet prefilled with today's date; one more tap saves. With no price, focus the amount field.
- [x] Receipt editor: preset chips above "+ Add item". Tapping adds an item with name, category, price and quantity filled in. If the only item is blank, replace it.
- [x] `ExpenseSheet` treats its `expense` prop as "editing", so pass prefill through a separate prop. An untouched prefill closes without a discard prompt.

- [x] **Backup v4** adds `presets`.

**Done when**

- [ ] A fixed-price preset is saved in two taps after opening the chooser.
- [ ] A preset item inside a receipt counts once, under its own category.

## Phase 4: recurring and reminders

**Data (migrations 6–7).** `recurring`: `id`, `kind` (`expense` or `income`), `title`, `amount_minor` (nullable), `default_amount_minor` (optional default for `ask`), `category_id` (expense), `source` (income), `mode` (`auto` or `ask`), `frequency` (`weekly`, `monthly`, `yearly`), `anchor_date`, `next_due`, `remind_days_before`, `active`.

- `auto` (rent, internet): requires a fixed amount and posts a normal row when
  due. Before the scheduled date, the user can record it as paid today; the
  next occurrence remains aligned to the original schedule.
- `ask` (electricity): appears on the Dashboard as due; the user enters the
  amount, or skips. An optional default amount can prefill each occurrence.
- Catch up every missed date on app start and resume.
- Insert the row and advance `next_due` in the **same transaction**. Guard against concurrent runs (StrictMode runs effects twice).
- Monthly dates clamp to the month's end and keep the original day: 31 Jan, 28 Feb, 31 Mar.
- Editing or deleting a template never changes rows already posted.

**Reminders.** The Dashboard has a "Due and upcoming" card, and optional
`@capacitor/local-notifications` reminders are scheduled inexactly. Permission
is requested only when the user enables reminders; reminders are rescheduled
on app open and after edits.

**Backup v5** adds `recurring`, including `next_due`, so restoring does not post duplicates. **Backup v6** adds optional default amounts for `ask` recurring items.

**Done when**

- [x] Three missed months create exactly three rows, and reopening creates none.
- [x] The Dashboard card works with notifications denied.
- [x] A fixed recurring payment can be recorded before its due date without
      shifting the next scheduled occurrence.

## Phase 5: polish

- [x] History grouped by day with day totals.
- [x] Undo after delete, replacing delete confirm dialogs.
- [x] Description suggestions from past entries.
- [x] Tap a category bar to open History filtered to that category and month.
- [x] "vs last month" on the Dashboard.
- [x] Keep History filters when switching tabs.

## Out of scope

Wallets, budgets, app lock, widgets, cloud sync, CSV export. Do not build these unless the user asks.

## Report after each phase

1. What changed, by file.
2. Test, lint and build results.
3. What the user should check on the phone.
4. Anything you were unsure about.
5. Update this file.
