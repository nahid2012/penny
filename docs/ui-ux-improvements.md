# UI and usability improvements

This document records the safety, interaction, accessibility, and responsive
improvements in Penny. The changes preserve the local SQLite storage model,
offline-first behavior, and financial calculations.

## Financial data safety

- **Restore previews and recovery:** Restore confirmations show counts for
  expenses, receipts, income, presets, and recurring templates. They explain
  that restore replaces current data and warn when an older backup omits data.
  Settings also lists private pre-restore safety copies and can restore the
  newest copy after confirmation; restoring one first saves the current data.
- **Backup privacy and status:** Settings explains that backup files are not
  encrypted and contain financial records. It reports when no shared backup
  has been recorded, shows available backup timestamps and errors, and advises
  users to choose a trusted destination.
- **Complete action feedback:** Share, save, and restore confirmations describe
  the backup as containing Penny data rather than implying it contains only
  expenses. Undo remains available for ten seconds, has a larger touch target,
  prevents repeated activation, and reports a failure if restoration fails.
- **Recurring behavior:** Fixed recurring items explain that Penny records
  them when the app opens or resumes after the due date; processing does not
  occur while Penny is closed. Existing recurring actions continue to validate
  amounts and show pending, success, and error feedback.
- **History totals:** History distinguishes net, income, expenses, transaction
  count, and period. Receipt-category filtering continues to use matching item
  shares in expense totals.

## Clearer interaction and status

- Dashboard categories explain that they open matching History results.
  Monthly net comparisons identify the change from the previous month and
  display a positive sign when net increases.
- Settings shows loading, empty, retry, and error states for recurring items.
  Editing a recurring item or preset scrolls to and focuses a named editor.
  Lists show the details needed to distinguish schedules and presets.
- Quick-add and receipt preset choices show category and relevant price or
  quantity details. Preset groups and row actions have contextual accessible
  names.
- Receipt detail and edit views distinguish missing receipts from load
  failures and provide Retry for failures.
- Expense, income, recurring, and preset validation marks the relevant fields,
  associates inline errors with inputs, and focuses the first invalid field.
- Dashboard and History have screen headings; History presents its net total
  with stronger visual hierarchy.
- Selecting income clears and disables expense-category filtering, with an
  explanation that categories apply to expenses only. Quick-add preset
  selections are passed through to the expense form.

## Accessibility and responsive usability

- Dialogs expose modal semantics, initial focus, focus trapping,
  Escape-to-close, and focus return. Receipt validation marks invalid fields,
  associates errors with them, and focuses the first invalid field.
- Navigation exposes its active destination. Category rows use native buttons.
- Frequent controls and inputs use 48 px minimum targets. The Undo button has a
  larger target, Settings navigation adapts to narrow layouts, and daily totals
  wrap on smaller screens.
- Reduced-motion preferences, visible focus indicators, semantic theme colors,
  and labeled History controls are supported.

## Validation and remaining device checks

Run the repository checks with:

```sh
npm run lint
npm test
npm run build
git diff --check
```

The checks passed during this implementation: lint passed, all 54 tests passed,
the production build passed, and `git diff --check` passed.

Android emulator or physical-device checks are still needed for:

- Backup creation and recovery through Capacitor Filesystem.
- Deletion confirmation and Undo behavior on-device.
- Keyboard and TalkBack focus behavior across modal transitions.
- Layout and touch targets at 320 px width, plus Android light/dark themes.
