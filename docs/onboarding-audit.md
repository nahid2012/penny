# First-run and recovery audit

This source-based review records first-run changes and the optional backup
recovery flow for users who reinstall Penny. It is not a device usability
test.

## First launch today

1. Penny initializes its local database and opens the current month's
   **Overview**. The totals are zero and the empty state says to tap **+** to
   add income or an expense, or change months.
2. **+** opens an **Add** sheet with **Expense**, **Receipt**, and **Income**
   choices and short explanations.
3. Choosing an expense opens its form with the amount field focused. The user
   can enter a description, category, and date before adding it.

There is no sign-in, tutorial, or required setup, and notification permission
is requested only when the user enables reminders. A first-time user sees a
labeled **Add first transaction** action and a small **Used Penny before?
Check for a backup** link. Penny stores data locally and works offline.

## Changes made

### Removed the blocking backup prompt

Startup still creates eligible automatic backups, but no longer asks new users
to share an empty backup. Share and save actions remain available in Settings.

### Clarified the first action and backup settings

The empty dashboard has a direct Add action and a short offline/local-storage
reassurance. Backup settings state what shared backups contain and what access
**Save to Backup** needs before opening Android UI. Detailed retention
information is disclosed under **Backup locations and timing**. User-facing
copy consistently calls the destination the Penny folder in internal storage.

### Optional reinstall recovery

Penny cannot reliably tell a reinstall from a first-ever install using its
private database or preferences: Android removes app-private data on
uninstall. It also cannot silently inspect the public backup folder before
the user grants access through Android's Storage Access Framework. Do not add
broad storage permissions to work around that boundary.

When there are no transactions, Home offers **Used Penny before? Check for a
backup**. Tapping it explains the folder access before opening Android's
picker. After the user grants access, Penny lists its recognizable backup
files in that folder; cancellation is a safe exit. If none are found, the
sheet explains how to restore a file from another location.

Before restore, the sheet previews the backup's date and data counts and
explains that restoring replaces current records. The existing validation,
confirmation, and pre-restore safety-copy behavior still apply. The recovery
link is hidden once a transaction exists; **Restore from file** remains in
Settings for backups stored elsewhere.

## Design references

- [Nielsen Norman Group: Mobile-App Onboarding](https://www.nngroup.com/articles/mobile-app-onboarding/)
  recommends teaching in context when users can learn by using the app,
  rather than front-loading a tutorial.
- [Material Design: Android permissions](https://m2.material.io/design/platform-guidance/android-permissions.html)
  recommends requesting access in context when the user invokes a feature.

These references support keeping Penny's core flow immediate and making
backup recovery user-initiated rather than a blocking first-launch prompt.
