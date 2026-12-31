---
applyTo: "src/features/**,src/shared/components.jsx,src/shared/useModalFocus.js,src/shared/useCountUp.js,src/styles/**"
---

# UI and interaction design

- Preserve Penny's calm, compact expense-tracking UI and existing visual language. Prefer existing shared components, CSS variables, spacing, and interaction patterns over one-off styling.
- Keep primary actions, labels, amount/date values, and destructive consequences clear. Avoid relying on color, icon, or position alone to communicate meaning.
- Forms should retain their current validation, focus, keyboard, and dismissal behavior. Use semantic controls and labels; ensure dialogs/sheets manage focus and can be exited with the expected controls, including Android back.
- Provide understandable loading, empty, success, and error states. Keep error messages actionable and do not show success when persistence or platform work failed.
- Treat financial data as sensitive: avoid exposing it in decorative surfaces, logs, or unnecessary previews. Make irreversible actions and restore replacement behavior explicit before confirmation.
- Keep layouts usable at small mobile widths and on larger screens; long descriptions, large amounts, and empty lists must not overflow or obscure actions. Respect reduced-motion preferences when adding animation.
- Keep CSS close to its feature when it is feature-specific. Put styles in `src/styles/app.css` only when they are truly global or shared across screens; avoid duplicating selectors or adding broad global overrides.

## Validation

- Inspect relevant existing components and styles before adding a new visual pattern.
- For interaction changes, verify keyboard/focus behavior and Android back/dismiss behavior as applicable. For layout changes, check narrow and wide viewport widths.
- Run relevant tests, `npm run lint`, and `npm run build`; exercise native-specific interactions on an Android emulator or device.
