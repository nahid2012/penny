---
applyTo: "src/main.jsx,src/app/**,src/features/**,src/shared/**"
---

# Frontend architecture

- `src/main.jsx` is the single React bootstrap. Web SQLite setup belongs there, not in feature components.
- `src/app/App.jsx` owns tabs, sheet/modal routing, app lifecycle, and cross-screen coordination. Keep feature-specific state and rendering in the relevant `src/features/` component.
- Feature screens load and mutate data through the `src/data/` API. After a successful mutation, use the existing app-level `version`/`changed()` flow to refresh dependent views instead of introducing a second global data store.
- Reuse `src/shared/` helpers for money/date formatting, configuration, common components, and hooks. Currency and seeded category values come from `src/shared/config.js`.
- Keep components and modules cohesive. When a screen grows into distinct concerns, extract a named component or helper into the same feature folder; avoid giant components and avoid creating abstractions used only once without a real separation benefit.
- Keep I/O and domain calculations out of render logic. Use the existing data/domain/service boundaries, and propagate errors to the established toast, alert, or retry UI rather than masking them.
- Preserve modal and Android back-button behavior when changing sheet routing. Check effects/listeners for cleanup and stale state when they depend on component lifecycle.
- Do not change generated files under `dist/` or `android/app/src/main/assets/public/`; rebuild and run `npx cap sync android` when native web assets need refreshing.

## Change safety

- Trace the screen's data flow through its caller and persistence operation before changing behavior.
- For behavior changes, add focused tests to the existing Vitest files where the behavior is testable; run the affected test file, lint, and build.
- Validate important layout or interaction changes at a narrow and a wide viewport. Test native-only behavior on Android as well.
