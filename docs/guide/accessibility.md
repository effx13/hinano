# Accessibility

hinano is designed for phones first, and for everyone who uses them.

- **Touch targets.** Every button and control is at least 24 × 24 CSS pixels, the WCAG 2.5.8 minimum, and most are larger.
- **No surprise zoom.** Text inputs use at least a 16px font, so iOS Safari doesn't zoom the page when you focus one.
- **Labels.** Icon buttons, toolbars, filters and inputs have accessible names, so screen readers announce what they do.
- **Themes.** Light and dark themes both meet WCAG AA contrast. The default follows your system setting.
- **Launcher.** The floating button can be dragged out of the way, and its position can be reset from Settings.

## How it's checked

An automated audit (`examples/basic/e2e/a11y.mjs`) opens every panel at a phone-sized viewport in both themes and runs:

- [axe-core](https://github.com/dequelabs/axe-core) with the WCAG 2.2 A and AA rules, inside hinano's shadow root.
- A scan for tap targets smaller than 24px.
- A scan for inputs whose text is small enough to trigger iOS zoom.

Any finding fails the check. If you run into an accessibility problem it doesn't catch, please [open an issue](https://github.com/eFFx/hinano/issues).
