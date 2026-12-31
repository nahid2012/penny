---
applyTo: "src/app/**,src/features/**,src/services/backup.js,docs/development.md,docs/data-and-backups.md"
---

# First-run and onboarding experiences

Apply these additional rules when creating or changing first-run setup, welcome content, empty states that guide new users, permission requests, backup setup, or restore entry points.

- Penny is offline-first and has no account or cloud sync. Do not make sign-in, network access, or sharing personal data a prerequisite for using the app.
- Make initial steps optional and proportional to the feature. Let users reach the core expense-tracking flow without an unnecessary tutorial or setup wizard.
- Request platform permissions only when the user invokes the feature that needs them. Explain what access is needed and what data is affected before opening a system picker or sharing UI.
- Explain backup location and retention accurately. The app's private daily backups and the user-granted `/storage/emulated/0/Penny` folder have different persistence and uninstall behavior; do not promise that backups run while the app is closed.
- Keep empty states helpful and non-blocking: tell users what the screen is for and offer a direct next action. Never seed fake transactions, income, receipts, or personal data to make a screen look populated.
- Preserve user data and agency. Restoring replaces existing expenses, income, presets, and recurring templates; communicate this before confirmation, validate the backup first, and retain the safety-copy path.
- Handle denied permissions, cancelled pickers/sharing, missing folders, invalid backups, and interrupted setup distinctly. Provide a retry or safe exit where possible; cancellation must not be reported as success or failure.
- Avoid collecting or displaying more personal information than necessary. Onboarding copy and examples must not contain real financial records.

## Verification

- Cover first-run, returning-user, denied-permission, cancellation, and recovery paths relevant to the change.
- Test backup/restore and permissions on Android when native behavior is involved; Node tests alone do not verify the native plugin or Android picker.
- Update the relevant user-facing documentation if setup steps, permission behavior, or backup/restore expectations change.
