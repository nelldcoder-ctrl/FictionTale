# FictionCinema reading

FictionCinema reads the active project's existing version-3 Scene Studio data. A story appears only after it is explicitly marked Reader-Ready in Story Details, has a stable chapter identity and at least one Scene Studio scene, and is not in a draft-only state. It resolves chapters by stable chapter ID, then presents scenes and blocks in saved `order`, using original array order only to break ties. Titles are display text, never identifiers.

## Reader behavior

- The library supports searching Reader-Ready story titles, summaries, authors, and tags. Story cards show the cover, description, chapter and scene counts, and saved reading position when available.
- The reader displays the story title and metadata, scene setup, narration, dialogue, inner thoughts, character presentations, and visual changes. It uses existing character, location, and image references; unavailable references are described without inventing assets.
- Text is escaped. Unsupported block types are identified and shown as plain text; source markup is never interpreted as HTML. Missing images display a fallback message.
- Previous and next item controls, scene controls, chapter controls, and a chapter selector navigate by stable saved IDs. Reading never writes to the story, manuscript, or Scene Studio collections.
- Reading progress and completed item IDs are kept in the separate project-scoped `FictionTales.cinema-progress.v1` collection. Opening a story does not mark content complete. Each scene setup or timeline block must be explicitly marked read.
- Appearance preferences use the separate local `FictionTales.cinema-settings.v1` key. Auto-Advance is session-only and off by default. It requires the current item to be marked read, waits for its configured minimum display duration, pauses while settings/history are open or the document is hidden, and stops at chapter boundaries. Manual navigation stops it.
- Dialogue history contains narration and dialogue displayed during the current reader session only; it is not saved with story content.
- If source records lack unique stable IDs, reading remains possible for the session, but progress persistence is disabled to avoid attaching progress to the wrong content.
- Storage write, flush, or verification failures are reported. The reader keeps source content untouched and does not claim that progress or preferences were saved when verification fails.

## Navigation and accessibility

Use the visible controls for previous/next item, scene and chapter navigation, mark-read, history, and settings. When the reader itself is focused, Left Arrow goes to the previous item; Right Arrow advances only when the current item is marked read. History and settings panels can be closed with Escape, trap keyboard focus while open, and return focus to their opener. Buttons and controls remain keyboard-operable and touch-sized; no gesture is required.

## Current limitations

- The reader presents one scene setup or timeline block at a time; it does not add the full FictionCinema animation, transition, or dialogue-history playback systems.
- Saved preference repair is available through Reset to defaults when stored preferences are invalid. If browser storage is unavailable, defaults remain in effect for the session.
- Image support is limited to safe local/HTTPS URLs and supported embedded image data. Unsupported image references are not fetched or executed.
