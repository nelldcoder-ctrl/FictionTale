# FictionTale Design System Reference

This reference records the current shared visual tokens in [`style.css`](../style.css). The stylesheet is authoritative; update this document only when an approved design-system change is made.

## Core theme tokens

| Purpose | Light | Dark |
| --- | --- | --- |
| Page background | `#fff3de` | `#121110` |
| Surface | `#f6e4c6` | `#1a1816` |
| Elevated surface | `#fffaf0` | `#221f1c` |
| Primary text | `#09164f` | `#f3ece0` |
| Muted text | `#2d3e75` | `#a99f91` |
| Accent | `#855f00` | `#dfb458` |
| Border | `rgba(9, 22, 79, 0.16)` | `rgba(243, 236, 224, 0.11)` |
| Strong border | `rgba(9, 22, 79, 0.28)` | `rgba(243, 236, 224, 0.20)` |
| Focus | `#855f00` | `#f3d999` |
| Primary button background | `#09164f` | `#dfb458` |
| Primary button text | `#fff3de` | `#141210` |
| Elevated shadow | `0 1px 2px rgba(9, 22, 79, 0.05), 0 10px 28px -8px rgba(9, 22, 79, 0.1)` | `0 1px 2px rgba(0, 0, 0, 0.35), 0 14px 32px -10px rgba(0, 0, 0, 0.55)` |

Resolved theme values are exposed through `--color-background`, `--color-surface`, `--color-elevated`, `--color-text`, `--color-muted`, `--color-accent`, `--color-border`, `--color-border-strong`, `--color-focus`, `--color-card-cta`, `--color-card-cta-text`, and `--shadow-elevated`.

## Typography, spacing, and shape

- Body: `Karla, system-ui, -apple-system, "Segoe UI", Arial, sans-serif` (`--font-body`).
- Display/editorial: `"EB Garamond", Garamond, Georgia, "Times New Roman", serif` (`--font-display`).
- Page spacing: `clamp(1rem, 4vw, 3.25rem)` (`--space-page`).
- Section spacing: `clamp(1.5rem, 3vw, 2.35rem)` (`--space-section`).
- Content maximum: `84rem` (`--content-width`).
- Shared card radius: `1rem` (`--radius-card`); workspace card radius: `0.9rem` (`--ws-card-radius`).
- Short transition: `170ms cubic-bezier(0.22, 1, 0.36, 1)` (`--transition-short`).

## Shared components and navigation

- Primary buttons use `--color-card-cta` and `--color-card-cta-text`; secondary buttons use `--color-border-strong`, `--color-elevated`, and `--color-text`. Shared buttons have a pill radius (`999px`).
- The desktop workspace sidebar uses the existing navy/gold treatment (`--ws-sidebar`, `--ws-nav-brand`, `--ws-nav-active-bg`, and related workspace tokens).
- The mobile bottom navigation is fixed at the existing `768px` breakpoint and uses `--mobile-pill-*` tokens. Its structure, ordering, position, dimensions, and behavior are protected.
- Shared responsive breakpoints in the current stylesheet are `1100px`, `900px`, `768px`, and `640px`. Page-specific layouts should adapt to these rather than changing them.

## Implementation rule

New page styles should use the resolved shared tokens above. Do not add a competing palette, override global tokens for a page, or restyle shared buttons, headers, or navigation to accommodate a module. Page-specific layout and composition may be added while preserving shared typography, theme behavior, controls, and responsive navigation.
