# Privacy notes

Penny is an offline-first, single-user expense tracker. The application stores
expense data in a local SQLite database in Android app-private storage. It
does not provide an account, Penny-hosted backend, or synchronization service.

Entries can include descriptions, dates, amounts, categories, receipt item
names, quantities, notes, and recurring income or expense schedules. The
database is not encrypted by Penny itself.
Android device backup and device-to-device transfer may be governed by OS and
device settings.

Daily automatic backups are stored in Penny's private app storage and are
deleted when the app is uninstalled. Weekly automatic backups and manual
**Save to Backup** copies are stored in `/storage/emulated/0/Penny` after the
user grants access directly to that folder through Android's Storage Access
Framework. It is at the root of Internal Storage; Penny receives access to the
Penny folder, not the storage root. If the folder does not exist, the user
creates it in a file manager before granting access. Those public files remain
after uninstall, while Android revokes Penny's folder-access grant. Weekly
automatic checks run only while the app starts or resumes.

**Share backup** creates a JSON file in temporary app storage and opens
Android's share sheet. Any destination selected there (for example, another
app or a cloud drive) is outside Penny's control. Backup JSON files are not
encrypted by Penny and should be handled as sensitive financial data. Restore
replaces existing entries with the selected backup.

This document describes the current app behavior; it is not a legal privacy
policy or a guarantee about Android, the device manufacturer, or other apps.
Review the source and this document again whenever data flows, permissions, or
third-party services change.
