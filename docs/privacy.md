# Privacy notes

Penny is an offline-first, single-user expense tracker. The application stores
expense data in a local SQLite database in Android app-private storage. It
does not provide an account, Penny-hosted backend, or synchronization service.

Entries can include descriptions, dates, amounts, categories, receipt item
names, quantities, notes, and recurring income or expense schedules. The
database is not encrypted by Penny itself.
Android device backup and device-to-device transfer may be governed by OS and
device settings.

When you export, Penny creates a JSON backup in temporary app storage and asks
Android to share it using the system share sheet. Any destination you select
(for example, another app or a cloud drive) is outside Penny's control. Exported
JSON files are not encrypted by Penny and should be handled as sensitive
financial data. Restore replaces existing entries with the selected backup.

This document describes the current app behavior; it is not a legal privacy
policy or a guarantee about Android, the device manufacturer, or other apps.
Review the source and this document again whenever data flows, permissions, or
third-party services change.
