# Release checklist

Penny's Android app version is declared in
`android/app/build.gradle` (`versionName` and `versionCode`). The npm package
version in `package.json` is project metadata; keep it aligned with the app
version for tagged releases.

## Before a release

- [ ] Agree on the release version and update `package.json` and Android
      `versionName`; increment Android `versionCode` for every Android release.
- [ ] Update `CHANGELOG.md` with user-facing changes since the previous release.
- [ ] Review all changes, database migrations, and backup compatibility.
- [ ] Run `npm ci`, `npm run lint`, `npm test`, and `npm run build`.
- [ ] Run `npx cap sync android`, then build and test on a clean Android
      emulator/device.
- [ ] Check backup export and restore, including a version 1 backup and the
      current version 6 backup with receipts, income, presets, and recurring
      templates. Confirm restore replacement behavior is clear.
- [ ] On Android, grant SAF access directly to `/storage/emulated/0/Penny`
      (create the folder in a file manager first if needed); confirm manual and
      weekly backups appear there and Penny cannot access the storage root.
- [ ] Verify daily private backup retention, weekly public retention, and the
      monthly manual-backup prompt when the public folder is unavailable.
- [ ] Confirm public backup files remain after uninstall, then reinstall and
      verify Penny asks for the Penny-folder grant again. Daily private backups
      are expected to be removed by uninstall.
- [ ] Review app permissions, privacy notes, and the Android app label, icon,
      and version shown to users.
- [ ] Decide and add a project license before inviting redistribution. No
      license is currently specified; do not assume that public GitHub visibility
      grants permission to reuse the project.
- [ ] Prepare release notes and a tested user-facing download/instructions page.

## Build an Android release

1. Build and synchronize the web assets:

   ```sh
   npm ci
   npm run lint
   npm test
   npm run build
   npx cap sync android
   ```

2. In Android Studio, choose **Build → Generate Signed Bundle / APK** and
   create a signed Android App Bundle (`.aab`) for Google Play or a signed APK
   for direct distribution. Alternatively, use Gradle's `bundleRelease` or
   `assembleRelease` tasks after configuring signing securely.
3. Keep the signing key and passwords out of Git and out of release artifacts.
   Back up the key securely; losing it can prevent updates to an app already
   distributed under the same application ID.
4. Install and exercise the signed artifact on a clean device. Verify startup,
   adding/editing/deleting entries, month totals, history filters, and backup
   export/restore.
5. Publish the artifact, checksums if provided, release notes, and a link to
   the privacy/data documentation using the chosen distribution channel.

The Android build is restricted to `arm64-v8a` for both debug and release
variants. Release APKs are built and published automatically when a `v*` tag
points to a commit on `main`. The workflow runs the project checks, creates a
signed APK, verifies its signature, and attaches it to the GitHub Release.

Configure these repository Actions secrets before tagging a release:

- `ANDROID_KEYSTORE_BASE64` — the base64-encoded release keystore file.
- `ANDROID_KEYSTORE_PASSWORD` — the keystore password.
- `ANDROID_KEY_ALIAS` — the signing key alias.
- `ANDROID_KEY_PASSWORD` — the signing key password.

Keep the original keystore and passwords backed up securely; losing the key
can prevent updates to an app already distributed under the same application
ID. The workflow writes the decoded keystore only to the temporary runner
directory and does not attach signing material to the release.

## GitHub release

After the final checks pass, push a version tag (for example, `v1.1.0`) that
matches the app version and points to a commit on `main`. The workflow creates
the GitHub Release with generated notes and attaches the signed APK. Do not
attach debug builds, signing materials, device data, or backup files.
