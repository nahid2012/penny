# Contributing

Thanks for helping improve Penny. Keep changes focused and preserve the
offline-first, single-user Android experience.

## Development

See [Development](docs/development.md) for setup, the project map, and commands.
Before opening a pull request, run:

```sh
npm ci
npm run lint
npm test
npm run build
```

For changes to native Android behavior, Capacitor plugins, SQLite migrations,
or sharing, also test on an Android emulator or device. Include a clear
description of user-visible changes and relevant test results in your pull
request.

## Data and migrations

Never include real financial records, backups, signing keys, or local machine
configuration in commits. Treat user-entered descriptions and receipt details
as sensitive. Database migrations are append-only; add a migration rather than
rewriting one that may already be installed. Document data-format or restore
behavior changes and add focused tests.

## Changes and issues

Use the GitHub issue templates for bug reports and feature requests. Avoid
posting private data or security-sensitive details in public issues. If you
find a security concern, follow [SECURITY.md](SECURITY.md).
