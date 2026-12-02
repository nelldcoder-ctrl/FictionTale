# FictionTale automated tests

## Run locally

Install Node.js 20 or newer, then run:

```powershell
npm test
```

The test suite uses Node's built-in `node:test` runner and has no third-party dependencies. Fixtures are synthetic and do not read browser storage or real project files.

## Current automated coverage

`tests/domain.test.cjs` exercises the shared production helpers for chapter parsing, FictionCinema chapter matching, project-backup image collection and rewriting, image URL validation, scene-backup validation, and ZIP byte generation.

## Browser-only coverage

The following workflows depend on browser APIs and application state and are not covered by the Node tests: IndexedDB creation/saving/reopening, migrations and corruption recovery, project import/export downloads, editor mode switching and autosaving, character/worldbuilding CRUD, FictionCinema rendering and navigation, service-worker/offline behavior, and image decoding/network/CORS behavior. Validate those in an isolated browser profile with synthetic data before release.
