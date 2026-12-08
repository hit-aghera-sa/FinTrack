# Design base layer (GENERATED — F69)

- Import `design/tokens.css` then `design/base.css` ONCE at the app root, before any other styles.
- NEVER hardcode a color, font family, or radius — use the CSS variables from tokens.css.
  The design-fidelity gate reports off-palette colors and FAILS the build on off-scale typography.
- `tokens.css` is GENERATED and is the only token file in this app. The customer's brand colour is
  already in it as `--color-primary`. Extend the system with component classes, never by declaring
  new `--color-*` variables or a second token file — two files defining one variable is how an app
  ends up shipping two different brand colours.
- Primitives: `.btn-primary`, `.btn-secondary`, `.card`, `.input` — extend them; do not fork.
- Every data-driven surface renders exactly ONE of the six states:
  loading / empty / error / success / disabled / stale (the `.state-*` helpers).
- Exact per-screen geometry lives in `design/screens/<feature-slug>.json`
  (boxes are {x, y, w, h} in CSS pixels relative to the screen's top-left; match them).
- Touch targets: minimum 44×44px.
