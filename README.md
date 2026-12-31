# Penny

Penny is a private, offline-first expense tracker for Android. Record everyday
expenses or itemized receipts, review spending by month and category, search
your history, and export a backup when you choose. Amounts are shown in
Bangladeshi taka (BDT).

Penny has no account or cloud-sync service. Financial data is stored in a local
SQLite database on the device. Exported backups contain your financial data;
keep them somewhere you trust.

## What it does

- Record, edit, and delete one-line expenses.
- Record shopping receipts with item names, categories, unit prices, quantities,
  and optional notes.
- Browse monthly totals, category breakdowns, and recent expenses.
- Search and filter history by date and category.
- Schedule fixed or variable recurring income and expenses, with reminders and
  the option to record a fixed bill as paid before its scheduled date.
- Export a portable JSON backup or restore one from a file.
- Work offline; data entry and reports do not require a Penny server.

## Get started

### Requirements

- Node.js 22.12 or later (npm is included with Node.js).
- Android Studio and its Android SDK for building and running the Android app.
- JDK 21 for Gradle builds (Android Studio includes a compatible JDK).

### Build and run

```sh
npm ci
npm run lint
npm test
npm run build
npx cap sync android
npx cap open android
```

In Android Studio, wait for Gradle sync, then run the `app` configuration on an
emulator or connected device. For a command-line debug APK build, run:

```sh
cd android
./gradlew assembleDebug
```

On Windows, use `.\gradlew.bat assembleDebug` instead. The debug APK is written
to `android/app/build/outputs/apk/debug/app-debug.apk`.

`npm run dev` starts the Vite development server for frontend work. It does not
by itself provide the native Android SQLite runtime. See
[Development](docs/development.md) for the project structure and workflow.

## Backups and data

Penny creates a daily backup in its private app storage and keeps the newest
seven. These daily copies are removed when the app is uninstalled. Weekly
backups and **Save to Backup** use `/storage/emulated/0/Penny` through Android's
Storage Access Framework (SAF). On the first save, choose the Penny folder at
the root of Internal Storage to grant access. If it does not exist, create it
in a file manager and try again. Penny accesses that folder only, not the
storage root. Weekly backups run when the app is opened or resumed. The public
Penny folder remains after uninstall, but Android removes the access grant, so
grant access again after reinstalling.

Automatic backups run when Penny is opened or resumed, not while the app stays
closed. **Settings → Share backup** opens Android's share sheet for an
additional copy. **Restore from file replaces all existing expenses, income,
quick-add presets, and recurring templates** after validating the backup.
Keep an additional copy somewhere separate from the phone to protect against
device loss.

Penny's SQLite database is stored in the app's private data area and is not
encrypted by Penny itself. Android's device backup and transfer behavior can
also depend on OS and device settings. Read [Data and backups](docs/data-and-backups.md)
before relying on a backup or handling sensitive records.

## Documentation

- [Changelog](CHANGELOG.md) — user-facing changes by release.
- [How Penny works](docs/architecture.md) — app structure, storage, totals, and
  database migrations.
- [Data and backups](docs/data-and-backups.md) — local data, backup format, and
  restore behavior.
- [UI and usability improvements](docs/ui-ux-improvements.md) — safety,
  interaction, accessibility, and responsive UI changes.
- [First-run and recovery audit](docs/onboarding-audit.md) — first-launch
  findings and a low-friction backup recovery proposal.
- [Development](docs/development.md) — setup, scripts, tests, and contribution
  workflow.
- [Release checklist](docs/release.md) — versioning, Android signing, and
  publishing checks.
- [Privacy notes](docs/privacy.md) — what data Penny stores and how it moves.
- [Security policy](SECURITY.md) — reporting a security issue.

## Project status

Penny targets Android and is maintained as a single-user, on-device app. There
is no hosted service, account system, or cross-device synchronization. The
project does not currently define an open-source license; see the
[release checklist](docs/release.md) before redistributing it.
