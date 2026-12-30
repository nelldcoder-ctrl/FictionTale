# FictionTale Changelog

## Version 2.7.0 — December 30, 2026

- Added a "New version ready" notice with Reload and Later buttons when an app update finishes downloading.
- Updates wait until you tap Reload, save unsaved manuscript edits first, and warn if another form or dialog has unsaved input.
- Added the header logo (`banner.svg`) to the offline cache.
- Moved the Reference button into the More menu on phones so the Writing Workspace toolbar stays on one row.
- Avoided repeating the chapter number in the writing status bar when a chapter title already starts with "Chapter" followed by a number.
- Added spacing between the top divider line and the first dropdown on the landing page.

## Version 2.6.0 — December 29, 2026

- The backup reminder waits until you have edited something.
- Tidier character card buttons on phones and shorter empty picture boxes.
- Fixed: updates fetch fresh files, and opening another file on the site no longer replaces the offline copy of the app.
- Book series can be edited and have a logline and description.
- New dropdown and landing page section styles; smoother mobile navigation dragging.
- Fixed: page flicker, Overview buttons in light mode, writing buttons on small phones, and the backup alert now shows once a day.
- Pages and pop-up windows open with a short fade, which is off when reduced motion is set.
- Project Overview now has Book series, Research board and Tags.
- Fixed: the Project Library and Jump to buttons now have screen reader names on phones.
- Fixed: chapter mentions and connections now show on the place and entry pages, and the date note shows on timeline cards.
- Fixed: the template choice now appears when editing a new place.
- Planning Prompts has a Random idea button that fills a new prompt for you to edit or discard.
- New characters and places can start from a template. Only empty fields are filled.
- Master Timeline: plotlines, filtering by character or plotline, Duplicate, and a note when an end date is before its start.
- Character profiles list the chapters, places, timeline events and scenes that include them.
- Places and world entries show which chapters mention them, connections read correctly from both ends, and adding one keeps you on the page.
- New projects can start from a Novel, Short story, Comic or RPG outline, with a short guide you can reopen from Project Overview.
- Scene Cards: group by act, drag to reorder, and record POV character and location.
- A relationship graph above the character relationship map.
- Jump to also searches timeline events, notes and tasks.

## Version 2.5.0 — December 28, 2026

- Writing Workspace: toolbar and status bar stay in view, Find and replace always within reach, selection word count, and chapters reopen where you left off.
- Fixed the chapter list showing an old word count.
- Drag to reorder chapters and to move characters between groups.
- Previous and next chapter buttons, a story filter for characters, Duplicate for places and world entries, and Make scene card from an idea.
- Zoom and position pictures for places, world entries and project covers.
- Upload a picture from your device for portraits, places, world entries and project covers. Image links still work.
- Search stories, chapters, characters, places and world entries from Jump to (Ctrl+K).
- Find and replace in the current chapter, a words-today count, and Ctrl+S to save.
- Backup reminder on Project Overview, one-click first chapter, and corrected guides.

## Version 2.4.0 — December 27, 2026

- World Building: entry pages use the full width and show their picture, pictures on place pages and previews are no longer heavily cropped, and pop-up spacing is fixed.
- Export places and world entries as CSV, Word or Markdown. Private notes are left out unless you choose to include them.
- Adjust a character portrait with zoom and position controls without changing the original image.
- Character development is easier to find, with counts on the profile and editor, a button on library cards and an Export sheet shortcut.
- The landing page guides open in a window, and the duplicate changelog was removed from Settings.
- Project and backup imports skip an unsupported embedded image instead of rejecting the whole file.

## Version 2.3.0 — December 26, 2026

- **Continue Writing & Story Details:** The **Continue Writing** button now opens the Writing Workspace directly at the last edited chapter (falling back to the first chapter, or Story Details if a story has no chapters). On the Story Details page, the Story Library header, **Import story**, and **New story** are hidden while **← Back to Story Library** remains visible.
- **Consistent labels:** Updated visible headings, labels, navigation, and `aria-label`s to use **Characters** (instead of **Character Management** / phone **Cast** tab), **World Building** (keeping **World** on the phone dock with `aria-label="World Building"`), **Chapter** (instead of **Section** in the Writing Workspace), and **Active Stories** (instead of **Active Projects** in the Story Library). Data keys, IDs, and routes were not renamed.
- **Phone editor & chapter drawer:** Added a visible close button (`×`) to the phone chapter drawer and auto-closed it after selecting a chapter. Kept **Undo** and **Redo** always visible outside the horizontally scrolling formatting toolbar, added a subtle right-edge fade hint on the scrolling toolbar, kept toolbar buttons at least `40px` tall, tightened title/header spacing, and hid the bottom navigation dock while the editor has focus (`:focus` / `:focus-within`).
- **Backup links & header cleanup:** Story backup imports now keep `characterIds` and `placeIds` links that exist in the current project and drop missing or duplicate ones (with unit tests). Removed the inert top-right profile icon from the workspace header.
- **Security & storage:** Moved inline `<head>` scripts to `js/head-bootstrap.js`, added a Content Security Policy meta tag without `'unsafe-inline'` for scripts, added a remote image IP-address privacy notice on project, library, and story imports without removing images, and added one-time silent persistent storage requests after the first successful save (`requestPersistenceOnce()`).
- **Planning navigation:** Grouped the 11 Planning views into **Outline** (Start Here, Plot Outline, Master Timeline, Scene Cards), **Ideas** (Prompts, Moodboards, What If?), and **Tracking** (Relationships, Writing Goals, Notes & Tasks, Continuity), remembering the last-visited view per group while keeping all existing routes working and all tabs reachable at `390px`.
- **Visual cleanup & follow-up fixes:** Styled **Import story** as a light outlined button aligned with **New story**; removed eyebrow labels (`Creative Studio`, `Creative writing`, `Workspace & Application`) and `Application-wide` badges; shortened subtitles; added quiet text buttons (`.button-quiet`) and outlined square delete icon buttons; hid zero counters on Planning (**Start Here**, **Plot Outline**, and **Continuity** tabs); fixed dark-mode white container fallbacks in **Planning → Tracking** (`--surface` / `--border` / `--muted` / `--accent` → `--color-*`); fixed spacing and theme styling on filter controls in **Planning → Tracking** and **Ideas → What If?**; aligned **World Building** and **Planning** view toggles to match the **Characters** segmented toggle; made **Settings** tabs scroll on one row with a right-edge fade hint on phones; removed the duplicate **Settings** card from **Project Overview** and balanced the 4 remaining cards as a 2 × 2 grid.
- **CSS cleanup & fixes:** Defined `:root` font-size and corner-radius tokens (including previously undefined `--radius-control`, `--radius-pill`, and `--color-danger`), fixed undefined `--color-bg`, `--color-primary`, and `--color-primary-contrast` variables, added standard `line-clamp: 3`, replaced near-duplicate values across Project Overview, Stories/Writing Workspace, Characters, World Building, Planning, and Settings, and aligned movable media queries to `1100px`, `900px`, `768px`, and `640px` (keeping `480px` and `360px` for the mobile pill dock).
- **Image URL validation & dialogs:** Portrait and world image URL fields now prepend `https://` when a link starts with `www.`, no longer truncate long links silently, and show clear error messages for links over `2,048` characters or starting with `data:`. Open dialogs now close on route changes (including browser Back) while preserving unsaved-changes warnings and the single-tab lock dialog.
- **Saved pictures:** Characters, places and world entries that already hold an embedded or long image (for example, from an older backup) can be edited and saved without removing it. The new limits apply only to newly entered links.
- **Backup import fix:** Project files and library backups that contain version history or character development records can be imported again, and the history stays attached to the imported project.
- **Caching & versioning:** Updated application version to **2.3.0** and `service-worker.js` cache to `fictiontale-shell-v2.5.4`. Synced the landing page **Latest Updates** accordion, full changelog modal (including **Version 0.1**), **Settings → About & Help** changelog card, and `README.md`.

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

## Version 2.1.1 — December 19, 2026

- Added a conditional PWA installation button for supported desktop and mobile browsers, with Safari-specific installation guidance.
- Added installed-app detection so the install action stays hidden when FictionTale is already running as an installed app.
- Activated a versioned service worker with app-shell caching and offline navigation fallback.
- Updated the application version to 2.1.1.

## Version 2.1
Release date: 2026/12/02

### Changes made
- Prepared versioned application-shell caching metadata and offline asset support. `service-worker.js` is now included and registered by `js/pwa-install.js` on HTTPS and localhost origins, providing active app-shell caching and offline navigation fallback.
- Added local Quick Start, Detailed Guide, and Changelog links on the landing page.

### Fixed bugs
- Prevented failed updates from removing the last working application cache and stopped caching arbitrary same-origin resources.
- Returned readable offline failures for uncached resources without caching user-generated or remote assets.

## Version 0.1
Release date: 2026/10/27

### Changes made
- Project OC Creation started
