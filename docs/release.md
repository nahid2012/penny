# Release checklist

Penny's Android app version is declared in
`android/app/build.gradle` (`versionName` and `versionCode`). The npm package
version in `package.json` is project metadata; keep it aligned with the app
version for tagged releases.

## Before a release

- [ ] Agree on the release version and update `package.json` and Android
  `versionName`; increment Android `versionCode` for every Android release.
- [ ] Review all changes, database migrations, and backup compatibility.
- [ ] Run `npm ci`, `npm run lint`, `npm test`, and `npm run build`.
- [ ] Run `npx cap sync android`, then build and test on a clean Android
  emulator/device.
- [ ] Check backup export and restore, including a version 1 backup and a
  version 2 receipt backup. Confirm restore replacement behavior is clear.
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

The repository does not include a signing key or automated signed-release
workflow. A debug APK is for testing and is not a publishable release.

## GitHub release

After the final checks pass, create a version tag (for example, `v1.0.0`) that
matches the app version, then create a GitHub Release from that tag. Attach only
the signed artifact intended for users; do not attach debug builds, signing
materials, device data, or backup files.
