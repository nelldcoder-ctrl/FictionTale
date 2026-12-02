# FictionTale Changelog

## Version 2.1
Release date: 2026/12/02

### Changes made
- Expanded offline availability to include Creative Studio planning, FictionCinema reading and export modules, and local application fonts.
- Versioned application caches so updates are installed as a complete shell before replacing the previous version.
- Added optional offline copies of tutorials, changelogs, manifest artwork, and screenshots.

### Fixed bugs
- Prevented failed updates from removing the last working application cache and stopped caching arbitrary same-origin resources.
- Returned readable offline failures for uncached resources without caching user-generated or remote assets.

## Version 2.0
Release date: 2026/12/01

### Changes made
- Refined FictionCinema scene authoring, reader presentation, personalization, and practical tutorials.
- Improved Creative Studio workflows for stories, dialogue, series, character profiles and casts, places, and world entries.
- Expanded step-by-step tutorials for Creative Studio and FictionCinema.
- Modernized portrait and cover image framing with accessible controls and live profile previews, while preserving existing images and crop data.
- Strengthened storage-corruption warnings and backup recovery while maintaining compatibility with existing project data.
- Refined FictionCinema reader scrolling, responsive spacing, and character-stage labels.

### Fixed bugs
- Project imports now accept recognized legacy storage-key formats and preserve unrecognized data for re-export instead of rejecting the entire project.
- Imported Scene Studio organizations now reference the newly created project ID, keeping their scenes visible after import.

## Version 1.9.8
Release date: 2026/12/01

### Changes made
- Positioned character mention suggestions beside the editor caret and made the popup fit the available viewport space.

## Version 1.9.7
Release date: 2026/12/01

### Fixed bugs
- Made quotation formatting toggle off correctly and kept Enter-created line breaks inside a single quotation without extra blank blocks.

## Version 1.9.6
Release date: 2026/12/01

### Changes made
- Extended the Creative Studio's dark blue lighting gradient across the full workspace background.

## Version 1.9.5
Release date: 2026/12/01

### Fixed bugs
- Improved light-theme visibility for story publishing, aligned Project Overview colors with the Creative Studio landing page, and removed the FictionCinema footer.

## Version 1.9.4
Release date: 2026/12/01

### Changes made
- Added character show/hide, left/center/right positioning, and appearance-image events to structured FictionCinema scenes.
- Added optional portrait variant and position controls to dialogue blocks, using existing character avatars, covers, and gallery images.
- Kept character presentation in the project-scoped scene store and preserved legacy reader behavior.

## Version 1.9.3
Release date: 2026/12/01

### Changes made
- Added ordered FictionCinema narration, character dialogue, inner thought, and visual-change blocks to organized scenes.
- Added scene preview using the FictionCinema reader without changing published reading progress or chapter text.
- Kept structured presentation records in the existing project-scoped scene store with backward-compatible version-2 normalization.

## Version 1.9.2
Release date: 2026/12/01

### Changes made
- Added project-scoped FictionCinema scene organization with scene titles, ordering, locations, existing image references, and short descriptions.
- Kept scene presentation data separate from chapter text and added optional scene cards to the reader.

## Version 1.9.1
Release date: 2026/11/30

### Changes made
- Added a session-only FictionCinema dialogue history with narration, speaker labels, chronological ordering, and a bounded entry count.
- Added device-wide reader preferences for text size, dialogue panel appearance, and reading delay.
- Added optional Auto-Advance with a configurable delay, longer waits for longer entries, and stops before chapter endings or reader choices.

### Known issues
- FictionCinema's current story format does not represent interactive reader choices, so Auto-Advance choice protection applies to explicit choice controls if such content is added.

## Version 1.9.0
Release date: 2026/11/30

### Changes made
- Added chapter selection, previous/next content navigation, and chapter/story completion presentations to FictionCinema.
- Saved the last opened story and reader position in project-scoped FictionCinema settings, without copying or changing story content.
- Added resume behavior, chapter-location presentation, and keyboard navigation with controls-aware key handling.

### Known issues
- Location changes are supported at chapter boundaries where existing chapter-to-location mappings are available; paragraph-level scene transitions are not represented in the current data.
- Structured dialogue and character expressions remain unsupported by the current story data.

## Version 1.8.0
Release date: 2026/11/30

### Changes made
- Replaced FictionCinema's reader notice with an immersive, scrollable visual-novel presentation for published stories.
- Added location-backed scene backgrounds, linked character portraits, named-speaker dialogue, and formatted narration.
- Kept story content read-only; chapter progression and reading-progress tracking are not part of this release.

### Known issues
- Character expressions and structured dialogue records are not supported by the current story data. Named dialogue is recognized only when the speaker is explicitly linked to the story.

## Version 1.7.1
Release date: 2026/11/30

### Changes made
- Added a FictionCinema reader-layout preview with story chapters, images, characters, and locations.
- Added clear Published and Draft / Unpublished status, last-update dates, and publish/unpublish controls to story cards.
- Preserved FictionCinema reading progress when a story is unpublished; publication remains local to this device.

### Known issues
- The FictionCinema visual-novel reader is not implemented yet; publishing only adds stories to this device’s Story Library.

## Version 1.7.0
Release date: 2026/11/30

### Changes made
- Added a dual-experience landing page for choosing between Creative Studio and FictionCinema, with a consistent experience switcher.
- Added the FictionCinema welcome page and a reader-facing Story Library with featured stories, covers, descriptions, categories, chapter information, search, and an empty state.
- Added explicit project-level publishing to FictionCinema, plus persistent Not Started, In Progress, and Completed reading statuses. Existing story records remain unchanged, and drafts are not published automatically.
- Added Start Reading and Continue Reading actions with a placeholder notice until the visual-novel reader is available.
- Included FictionCinema publication and reading-status metadata in project data handling, while preserving the existing offline-first app shell.

### Fixed bugs
- Preserved Creative Studio workspace sections when navigating to them through browser history or reloading a section URL.

### Known issues
- The FictionCinema visual-novel reader is not implemented yet; reading actions show an informational placeholder.

## Version 1.6.3
Release date: 2026/11/30

### Changes made
- Replaced the Story Editor's plain-text writing surface with inline rich-text editing for bold, italic, underline, strikethrough, font size, and color.
- Added live Markdown shortcuts for emphasis while preserving the existing story storage format, chapter structure, previews, and document exports.
- New big feature coming soon

### Fixed bugs
- Corrected Version displays: **Currently Version 1.6.3**
- Performance stability improvements
- Bug fixes

### Known Issues
- 30,000 character limit increased to **200,000** in stories and other text related.

## Version 1.6.2
Release date: 2026/11/29

### Changes made
- Dialogue Workshop refinement

### Fixed bugs
- Autosave and Draft enhancement changes.

### Known Issues
- Story editor in the stories section, still need an improvement

## Version 1.6.1
Release date: 2026/11/27

### Changes made
- Optimized Writing >> Stories Main Page UI 
- made 'Open Full Preview' button to be accessible on every created story content.

### Fixed bugs
- Saved PDF Functionality fix to be same as Docx file.

### Known Issues
- Stories Preview context do not shown properly, may fix in the future updates.

## Version 1.6.0
Release date: 2026/11/27

### Changes made
- Polished the Stories library toolbar and reorganized Story Editor Planning into clear progress, quick-action, workspace, and secondary-option groups with responsive layouts.
- Refined the Story Editor writing layout and character @mentions for more reliable selection, focus, and responsive use.

## Version 1.5.3
Release date: 2026/11/26

### Changes made
- Standardized button hover, pressed, and keyboard-focus colors for both themes.

## Version 1.5.2
Release date: 2026/11/26

### Changes made
- Made the Places and World Entries preview actions easier to reach on mobile.
- Kept Cast Groups in their own full-width section on mobile.

### Fixed bugs
- Improved Install app visibility on touch devices and tablets.
- Refreshed the cached app shell so mobile browsers receive the latest layout.

## Version 1.5.1
Release date: 2026/11/26

### Changes made
- Request persistent browser storage after the first successful save and show its protection status in Data & Storage.
- Added higher-contrast keyboard focus indicators, forced-colors support, accessible names for editor controls, and a restrictive Content Security Policy.
- Added a prominent first-backup reminder and persistent, actionable save and backup failure alerts.
- Simplified workspace navigation by hiding empty counts, grouping advanced planning tools, and focusing the default writing view.

### Fixed bugs
- Fixed unsaved-change handling for Places and World Entries.
- Fixed saving and applying Accessibility preview settings.
- Prevented edits and resets from replacing markers for unavailable IndexedDB data.

### Known issues
- Story and project structure needs to be polished.

## Version 1.5.0
Release date: 2026/11/25

### Changes made
- Improved story preview and PDF text readability across customized page colors.
- Added project-specific Cast Groups with character assignment, drag-and-drop moves, reordering, and custom groups.
- Added backup history and clearer browser-storage warnings to Settings, with a live preview for accessibility preferences.
- Refreshed the sample projects and simplified tutorial guidance, including explanations of character questionnaires and timelines.
- Improved navigation counts across Writing, Characters, and Worldbuilding, including Cast and Cast Groups.

### Fixed bugs
- Fixed Cast Group editing and navigation behavior, including character counts and route announcements.
- Kept the current workspace section open after reload and improved destructive-button contrast in dark mode.

## Version 1.4.18
Release date: 2026/11/25

### Changes made
- Added direct DOCX and EPUB downloads to story previews and improved export formatting, metadata, and chapter navigation.

## Version 1.4.12.1
Release date: 2026/11/25

### Changes made
- Added install metadata, desktop and mobile screenshots, and app shortcuts for New story and My Projects.
- Wait for users to reload before applying service-worker updates and keep the active app shell version-consistent.
- Improved keyboard and screen-reader navigation between pages and workspace sections.
- Aligned the installed-app startup theme color with the light theme.
- Return the requested fallback when a browser storage read is blocked.

### Fixed bugs
- Prevent localStorage read errors from interrupting app rendering.

## Version 1.4.12
Release date: 2026/11/19

### Changes made
- Redesigned the Story editor around writing, with Writing and Planning modes, chapter navigation, references, and a dedicated planning panel.

### Fixed bugs
- Made the Story editor fill the desktop viewport and improved mobile toolbar and preview spacing.
- Kept the mobile save status fully readable and prevented the editor footer from overflowing horizontally.

## Version 1.4.11
Release date: 2026/11/19

### Changes made
- Moved Help & guides and Settings below the main navigation on desktop, with a modestly smaller utility style.

## Version 1.4.10
Release date: 2026/11/19

### Changes made
- Standardized release records with version, release date, changes, fixes, and known issues.

## Version 1.4.9
Release date: 2026/11/19

### Fixed bugs
- Improved readability of character descriptions over the colored profile header on mobile.

## Version 1.4.8
Release date: 2026/11/19

### Changes made
- Refreshed the offline app cache so existing installations receive updated scripts.

## Version 1.4.7
Release date: 2026/11/19

### Changes made
- Added Undo and expanded Recently Deleted to dialogue drafts and book series.
- Clarified restore and permanent-delete actions, and explained what backup imports replace.

## Version 1.4.6
Release date: 2026/11/19

### Changes made
- Added workspace breadcrumbs, clearer return paths, and sidebar access to Help & guides.

### Fixed bugs
- Kept the active navigation indicator aligned with nested sections such as Cast.

## Version 1.4.5
Release date: 2026/11/19

### Changes made
- Grouped character editing into essentials, depth, and advanced details; only the name is required.
- Collapsed optional details in place, world-entry, and story editors, and simplified planning with focused tabs.

### Fixed bugs
- Optional character lore no longer affects the completion score.

## Version 1.4.4
Release date: 2026/11/19

### Changes made
- Put project actions first on the landing page.
- Expanded backups to include every project, validate imports, and warn before replacing matching records.
- Added clearer saved, saving, and unsaved states plus a warning when browser data cannot load.

## Version 1.4.3
Release date: 2026/11/19

### Fixed bugs
- Fixed blank PDF output for character profiles, stories, places, and world entries.

## Version 1.4.2
Release date: 2026/11/18

### Changes made
- Simplified project navigation, added an editable connected sample project, and updated the quick-start guide.
- Improved save and backup status indicators, including backup reminders.

### Fixed bugs
- Fixed PDF exports clipping character profiles, stories, places, and world entries.
- Successful save retries now clear the related error.

## Version 1.4.0
Release date: 2026/11/17

### Changes made
- Added project file export and import for project details, stories, drafts, worldbuilding, and planning data. Imports create a separate project.

### Fixed bugs
- Deleting the last project no longer recreates a starter project after reload.

## Version 1.3.1
Release date: 2026/11/11

### Fixed bugs
- Restoring deleted shared characters and places now preserves their book-series links.

## Version 1.3
Release date: 2026/11/11

### Changes made
- Added Book Series with book order, shared characters and places, cross-book timelines, and backup support.

## Version 1.2
Release date: 2026/11/11

### Changes made
- Added the Project Dashboard, per-story and draft word goals, Recently Deleted, and editor, writing, and accessibility settings.

## Version 1.1
Release date: 2026/11/11

### Changes made
- Added Dialogue Workshop for character-based conversations, emotional context, story insertion, and backup support.

## Version 1.0
Release date: 2026/11/10

### Changes made
- Released FictionTale with responsive layouts, character profiles, stories, scenes, worldbuilding, and planning tools.
- Added search, organization, writing goals, exports, backups, print options, light and dark themes, accessibility settings, and offline installation.

## Version 0.1
Release date: 2026/10/27

### Changes made
- Project OC Creation started