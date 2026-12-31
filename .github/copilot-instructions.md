# Penny repository guide

These repository-wide instructions apply to all work. More specific guidance is in
`.github/instructions/`: `backend.instructions.md`, `frontend.instructions.md`,
`ui-ux.instructions.md`, and `onboarding.instructions.md`. Path-scoped guidance
adds to these shared rules.

## Stack and runtime

- React 19 + Vite for the frontend.
- Capacitor 8 packages the app for Android.
- SQLite is the local persistence boundary. Native Android uses `@capacitor-community/sqlite`;
  web development initializes `jeep-sqlite` in `src/main.jsx`, and Vitest aliases the
  SQLite package to `capacitor-shim.js`.
- Node.js 22.12+ and JDK 21 are required.

## Build, test, and lint

Install dependencies reproducibly:

```sh
npm ci
```

Common checks:

```sh
npm run lint
npm test
npm run build
npm run format:check
```

Run a single test file:

```sh
npx vitest run src/shared/money.test.js
npx vitest run src/data/db.integration.test.js
```

The database tests need Node SQLite support. CI sets `NODE_OPTIONS=--experimental-sqlite`;
on Windows PowerShell use:

```powershell
$env:NODE_OPTIONS="--experimental-sqlite"; npm test
```

For Android, build and synchronize the web assets before opening or building the native
project:

```sh
npm run build
npx cap sync android
npx cap open android
```

From `android/`, build the debug APK with `.\gradlew.bat assembleDebug` on Windows or
`./gradlew assembleDebug` on macOS/Linux. The APK is written to
`android/app/build/outputs/apk/debug/app-debug.apk`.

## Architecture

- `src/main.jsx` bootstraps React and the web SQLite store. `src/app/App.jsx` owns the
  app shell, navigation, sheet routing, and app lifecycle.
- `src/features/` contains screen-level UI. `src/shared/` contains reusable UI,
  configuration, formatting, and hooks; `src/styles/` contains global styles.
- `src/data/` is the persistence boundary; `src/domain/` holds reusable business rules;
  `src/services/` integrates app behavior with platform APIs.
- `android/` contains the Capacitor Android app and its native backup-folder plugin.
- Startup and resume coordinate recurring-item catch-up, backups, and notifications.

See the path-scoped backend and frontend instructions for the invariants and patterns
that apply to those areas.

## Code conventions

- JavaScript and JSX use semicolons, double quotes, two-space indentation, trailing commas, and an LF line ending (`.prettierrc`).
- ESLint ignores `dist`, Android build output, and generated Android web assets.
- Preserve the offline-first, private, single-user behavior. Do not add account systems, cloud sync, broad storage permissions, or real financial sample data.
- Keep each file cohesive and avoid growing a component or service across unrelated responsibilities. Extract code when it forms a clear reusable unit or its current file has multiple distinct responsibilities; do not split solely to reduce line count.
- Preserve existing behavior outside the requested change. Trace affected callers and data flows, add focused regression coverage for changed behavior, and run the relevant checks above.
- Never include real financial records, backups, signing keys, or local machine configuration in commits.

## Comments and documentation

- Add comments when they explain _why_ a constraint or non-obvious behavior exists; follow area-specific guidance for which invariants need explanation.
- Keep comments accurate when changing the behavior they describe. Do not add routine file headers or comments that only restate the code.
- Follow nearby JSDoc or API documentation patterns when adding or changing reusable exported functions; document important behavior, units, validation, and side effects where callers might otherwise infer incorrectly.
- Update relevant `docs/` pages when changing architecture, data formats, backup/restore behavior, setup, or release workflows.

## Commits

When asked to create a commit, use Conventional Commits:

```text
<type>(<optional-scope>): <imperative summary>
```

Use a concise, lowercase summary without a trailing period. Prefer established types such as `feat`, `fix`, `docs`, `refactor`, `test`, `build`, `ci`, `chore`, and `perf`; include a scope when it clarifies the affected area (for example, `fix(backup): preserve safety copies`). Mark breaking changes with `!` and explain them in the body, including a `BREAKING CHANGE:` footer when appropriate. Add issue references or other trailers only when they are relevant. Keep each commit focused; do not create commits unless the user asks.

## Agent delegation

- Handle straightforward edits, lookups, and a single end-to-end code trace directly.
- Use an agent only when the task has substantial, independently investigable work that benefits from separate context, or when the user explicitly requests delegation.
- Give each agent a bounded, non-overlapping objective and enough repository context. Avoid redundant reviews or parallel work on the same files; integrate and verify delegated changes before considering the task complete.
