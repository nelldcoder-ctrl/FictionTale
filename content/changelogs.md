# FictionTale Changelog

## Version 2.2.0 — December 24, 2026

- Export stories as PDF, Word, EPUB or Markdown.
- Editing is now limited to one open tab, to stop tabs overwriting each other.

## Version 2.1.8 — December 24, 2026

- Story Library can export a story as a reading copy or backup file, and import a story backup as a new story.

## Version 2.1.7 — December 24, 2026

- Formatting buttons now clearly show on or off, Enter respects the tools you turned off, and the heading menu was removed.

## Version 2.1.6 — December 24, 2026

- Matched the Project Overview card icons to the navigation icons and tightened the card spacing.

## Version 2.1.5 — December 24, 2026

- Simplified the writing workspace with a sections sidebar, quick section creation, autosave, and font and text size options.

## Version 2.1.4 — December 23, 2026

- Resetting the application or clearing the active project now returns to the Project Library with a confirmation.
- Saving a character shows a clearer confirmation at the top of the screen.
- Made Character Management cards and filters consistent across screen sizes, with subtle hover motion.

## Version 2.1.3 — December 22, 2026

- Restored a dedicated character profile viewer as an accessible modal from Character Library and Cast cards.
- Reused the existing profile data, story links, cast group, relationship summary, and world connections without changing character storage.
- Kept the full-page character profile route and existing character editor workflow available.
- Updated the application and service-worker cache versions so deployed clients receive the profile viewer changes.

## Version 2.1.2 — December 19, 2026

- Prevented service-worker registration on `file://` and other unsupported URL schemes; registration now runs only on HTTPS or localhost.
- Kept font preloads for HTTP(S) hosting while skipping them in local-file mode to avoid Firefox unused-preload warnings.
- Improved installed-app detection across standalone, minimal-ui, fullscreen, and window-controls-overlay display modes.
- Added manual installation guidance for iOS, Firefox on Android, and Safari on macOS; unsupported desktop browsers keep the install button hidden.
- Updated the service-worker cache version so deployed browsers fetch the corrected installation script.

## Version 2.1
Release date: 2026/12/02

### Changes made
- Prepared versioned application-shell caching metadata and optional offline asset support (note: `sw.js` is not yet included in this repository, so offline caching is currently inactive).
- Added local Quick Start, Detailed Guide, and Changelog links on the landing page.

### Fixed bugs
- Prevented failed updates from removing the last working application cache and stopped caching arbitrary same-origin resources.
- Returned readable offline failures for uncached resources without caching user-generated or remote assets.

## Version 0.1
Release date: 2026/10/27

### Changes made
- Project OC Creation started

## Version 2.1.1 — December 19, 2026

- Added a conditional PWA installation button for supported desktop and mobile browsers, with Safari-specific installation guidance.
- Added installed-app detection so the install action stays hidden when FictionTale is already running as an installed app.
- Activated a versioned service worker with app-shell caching and offline navigation fallback.
- Updated the application version to 2.1.1.
