# Scene Studio data format

Scene Studio writes to the existing project-scoped scene collection. It does not write to story manuscripts, chapter prose, unfinished drafts, character records, or location records.

## Storage and identity

- Project storage key: `FictionTales.projects.<projectId>.cinema-scenes.v1`
- Backup/import collection name: `FictionTales.cinema-scenes.v1`
- The collection is an object keyed by stable `storyId`.
- Each story organization has `version: 3`, `projectId`, `storyId`, and an ordered `chapters` array.
- A chapter record uses the stable chapter ID in `id`, plus a display `title` and an ordered `scenes` array.
- Scenes and timeline blocks each use their own stable `id` and integer `order`.

Chapter association uses the chapter's stable ID (`chapterMeta.chapterId` in the story library), never the chapter title. Story and chapter titles are display metadata and may change independently of identity.

## Scene and block fields

Scenes use the existing version-3 shape:

```text
id, title, order, locationId, backgroundSource, description, blocks
```

Blocks use the legacy FictionCinema-compatible shape:

```text
id, type, order, text, characterId, action, expression, portraitSource,
position, locationId, backgroundSource, clearLocation, clearBackground
```

Supported block types are `narration`, `dialogue`, `thought`, `visual`, and `character`. Character presentation actions are `show`, `hide`, `expression`, and `position`. Fields not used by a given block type remain part of the shared block shape for compatibility.

## Compatibility behavior and limitations

- Existing scene collections are read without migration. A missing story organization is created in memory only and is written only after an explicit save.
- Unsupported or mismatched story organization versions are not edited. Unsupported block types are displayed as preserved timeline entries and are not rewritten by editing them.
- Saves update only the selected story's entry in the existing scene collection. The current collection is compared before writing, then storage is flushed and verified.
- The live preview is an authoring aid, not the FictionCinema reader. It renders supported block content as text and safe image references; it does not implement animation, playback, or editor-style formatting.
- Missing characters, locations, and images retain their stored references. The UI indicates missing references rather than substituting new project records.
- Character and location metadata are read from their existing project collections and are never duplicated by Scene Studio.
