# Data and backups

## Where data lives

Penny stores expenses, receipt items, and categories in a SQLite database named
`penny` in the app's private data area on the Android device. Penny has no
account or cloud-sync service. The database is created on first launch and
migrated as the app's schema evolves.

Penny does not encrypt the database itself. Protect access to your device.
Android may include app data in device backup or transfer according to the
Android version and device settings; review those settings if that matters for
your use.

## Export

In **Settings**, select **Export backup**. Penny writes a JSON file in the
temporary app cache and invokes Android's share sheet. Choose a destination you
trust and keep a separate copy. A backup contains expense descriptions,
amounts, dates, categories, receipt item names, quantities, and notes. It is
not encrypted by Penny.

Export format version 2 contains:

- `app`: the value `penny`
- `version`: the integer `2`
- `currency`: the currency code (`BDT`)
- `exportedAt`: an ISO timestamp
- `expenses`: expenses and receipt items

Version 1 backups containing simple expenses remain supported.

## Restore

Select **Restore from file** and choose a Penny JSON backup. Restore replaces
**all** current expenses; the app asks for confirmation first. The importer
validates every row and receipt before changing the database, and applies the
replacement in one transaction. Invalid backups leave the existing data
unchanged. Backups from a newer unsupported format are rejected.

Before restoring, export your current data if you may need it later. Restoring
is a replacement, not a merge.
