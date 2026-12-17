# FictionTale module separation notes

This build removes the former reader and scene-authoring tools from FictionTale. Their standalone modules, entry points, navigation, reader preferences, publishing controls, styles, and module-specific documentation/assets have been removed.

The Planning module's Scene Cards remain. They are lightweight planning records stored as part of the Planning collection; they do not open or depend on the removed scene-authoring module. Character Development keeps Story and Chapter associations, but no longer reads or writes scene-editor records.

Existing browser data is not automatically erased. Older scene, reader-progress, and publishing records may remain in local storage on devices that used the previous build, but the current app no longer loads, displays, exports, or modifies those feature-specific collections. Keep an existing backup if you may need that data later.

FictionVisuals is intentionally not integrated into this build. It should use its own repository, storage namespace, and deployment so it can evolve independently of FictionTale.
