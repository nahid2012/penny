# Data and backups

## Where data lives

Penny stores expenses, income, receipt items, recurring templates, presets, and
categories in a SQLite database named `penny` in the app's private data area on
the Android device. Penny has no account or cloud-sync service. The database
is created on first launch and migrated as the app's schema evolves.

Penny does not encrypt the database itself. Protect access to your device.
Android may include app data in device backup or transfer according to the
Android version and device settings; review those settings if that matters for
your use.

## Export

In **Settings**, select **Share backup**. Penny writes a JSON file in the
temporary app cache and invokes Android's share sheet. Choose a destination you
trust and keep a separate copy. A backup contains expenses, income, receipt
details, presets, recurring schedules, and related amounts, dates, categories,
and notes. It is not encrypted by Penny.

The current export format is version 6 and contains:

- `app`: the value `penny`
- `version`: the integer `6`
- `currency`: the currency code (`BDT`)
- `exportedAt`: an ISO timestamp
- `expenses`: expenses and receipt items
- `income`: income transactions
- `presets`: reusable quick-add entries
- `recurring`: recurring templates, including their next scheduled date and
  optional default amounts for variable entries

Restore supports backup versions 1 through 6. Older formats may not contain
income, presets, or recurring templates; restoring one replaces the current
data with the entries supported by that format.

## Restore

Select **Restore from file** and choose a Penny JSON backup. Restore replaces
**all** current expenses, income, presets, and recurring templates; the app
asks for confirmation first. The importer validates every row and receipt
before changing the database, and applies the replacement in one transaction.
Invalid backups leave the existing data unchanged. Backups from a newer
unsupported format are rejected.

Before restoring, export your current data if you may need it later. Restoring
is a replacement, not a merge.
