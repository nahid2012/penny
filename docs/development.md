# Development

## Requirements and setup

- Node.js 22.12 or later and npm.
- Android Studio with an Android SDK for running the native app.
- JDK 21 for Gradle. Android Studio's bundled JDK can be selected in its Gradle
  settings.

Install the locked dependencies:

```sh
npm ci
```

## Common commands

| Command                | Purpose                                                        |
| ---------------------- | -------------------------------------------------------------- |
| `npm run dev`          | Start the Vite web development server.                         |
| `npm run lint`         | Run ESLint over the project.                                   |
| `npm test`             | Run the Vitest suite once.                                     |
| `npm run build`        | Build the web assets into `dist/`.                             |
| `npx cap sync android` | Copy web assets and synchronize Capacitor plugins for Android. |
| `npx cap open android` | Open the Android project in Android Studio.                    |

To run on Android, build the web assets and synchronize before opening or
building the native project:

```sh
npm run build
npx cap sync android
```

In Android Studio, run the app on an emulator or connected device. To build a
debug APK from the command line, use `.\gradlew.bat assembleDebug` from
`android\` on Windows, or `./gradlew assembleDebug` from `android/` on
macOS/Linux. The SQLite shim is for tests only; validate native database
behavior on Android as well.

## Project map

| Path                               | Responsibility                                                                                         |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `src/main.jsx` / `src/app/App.jsx` | App entry point, shell, navigation, database startup, and modal routing.                               |
| `src/features/`                    | Dashboard, History, Settings, transaction forms, and receipt screens.                                  |
| `src/data/db.js`                   | SQLite initialization, migrations, recurring schedules, validation, queries, and backup import/export. |
| `src/shared/`                      | Reusable UI, currency/date helpers, configuration, and hooks.                                          |
| `src/domain/receipt.js`            | Receipt draft validation and category aggregation.                                                     |
| `src/services/`                    | Backup tiers, Android SAF bridge, and notification integrations.                                       |
| `src/**/*.test.js`                 | Unit and SQLite integration tests, including recurring payment and backup behavior.                    |
| `android/`                         | Capacitor Android app, Gradle project, and the SAF `BackupFolderPlugin`.                               |
| `capacitor.config.json`            | Capacitor application ID, name, and web asset directory.                                               |

## Before opening a pull request

Run the same checks used in continuous integration:

```sh
npm ci
npm run lint
npm test
npm run build
```

For changes affecting Capacitor, Android, database migrations, file sharing,
or native lifecycle behavior, also run the app on an Android emulator or device.
Never include local SDK configuration, signing keys, or real personal expense
data in a change. See [Contributing](../CONTRIBUTING.md).
