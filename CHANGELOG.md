# Changelog

## 2.0.0

Rewritten in TypeScript.

### Breaking

- Requires Node.js 22 or later.
- Only `schema.json` is written; `pathSchema.txt` and `dbPaths.json` are gone.
- Field values list every type seen, and describe the contents of maps and arrays.
- `databaseURL` and `storageBucket` are no longer used.
- Run with `npm start` instead of `node example.js`.

### Fixed

- The tool no longer deletes a document when a read fails with "snapshot version is too old". It makes no writes at all.
- A failed read stops the run with an error instead of producing a partial schema.
- Subcollections under missing documents are now found.
- Fields with several types no longer report only one of them.
- Concurrency is now actually limited.

### Added

- `--out`, `--limit`, `--concurrency` and `--project` flags.
- Support for Application Default Credentials and the local emulator.
- Unit tests, emulator tests, lint and CI.
- firebase-admin upgraded from 6 to 14; `lodash` and `dotenv` removed.
