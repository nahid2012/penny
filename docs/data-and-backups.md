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

## Device backups

Penny makes two kinds of automatic backups when the app starts or resumes:

- **Daily private backups** are saved in Penny's app-private storage. Penny
  keeps the newest seven. They need no folder permission, but Android removes
  them when Penny is uninstalled.
- **Weekly public backups** are saved in `/storage/emulated/0/Penny` through
  Android's Storage Access Framework. Tap **Save to Backup** and grant Penny
  access directly to the Penny folder when prompted. This folder is at the
  root of Internal Storage; Penny gets access to the folder, not the storage
  root. If the folder does not exist, create it in Files and try again. Penny
  keeps the newest five weekly backups. If it cannot make a weekly public
  backup, the app explains how to grant access in Settings.

Automatic scheduling only runs when Penny opens or resumes; it does not run
while the app stays closed. **Save to Backup** writes to
`/storage/emulated/0/Penny` and requests the folder grant when needed.
**Share backup** opens Android's share sheet.

Files in `/storage/emulated/0/Penny` remain after uninstall, but the SAF
permission is revoked. After reinstalling, if there are no transactions,
choose **Used Penny before? Check for a backup** on the Home screen. Penny asks
you to grant access to the Penny folder, then lists its available backups for
review before restoring. This check is optional and does not search other
folders. You can also tap **Save to Backup** to grant access for future weekly
backups. Neither private nor public copies protect against device loss or
damage, so use **Share backup** to keep an additional copy somewhere separate
from the phone.

## Export

In **Settings**, select **Share backup**. Penny writes a JSON file in the
temporary app cache and invokes Android's share sheet. Choose a destination you
trust. A backup contains expenses, income, receipt details, presets, recurring
schedules, and related amounts, dates, categories, and notes. It is not
encrypted by Penny.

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
