# Firebase/Firestore Schema Finder

Maps the schema of a Firestore database: every collection and subcollection, with the field names and types found in its documents. It only reads; it never writes to or deletes from the database.

It started from [Database modeling to migrate to mongodb](https://stackoverflow.com/questions/72815824/database-modeling-to-migrate-to-mongodb).

A sample database in the Firebase console:

![A testCollection document with typed fields and a subcollection in the Firebase console](/static/img.png)

## Requirements

- Node.js 22 or later
- A service account key with read access to Firestore, or other Application Default Credentials
- Java 21 or later, only to run the emulator tests

## Usage

```bash
npm ci                 # installs and builds
cp .env.example .env   # set adminsdkJSONFullPath, or export GOOGLE_APPLICATION_CREDENTIALS
npm start
```

| Flag | Default | Meaning |
|---|---|---|
| `--out <file>` | `~/schema.json` | Where to write the result |
| `--limit <n>` | all | Read fields from at most `n` documents per collection |
| `--concurrency <n>` | 10 | Maximum Firestore calls in flight |
| `--project <id>` | from credentials | Project id |

Pass flags after `--`, for example `npm start -- --limit 100`.

### Against the local emulator

```bash
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npm start -- --project demo-schema
```

## Result

```json
{
  "users": {
    "age": "Integer | Null",
    "address": { "city": "String" },
    "tags": "Array<String>",
    "devices": { "$types": "Array<Map>", "$items": { "$types": "Map", "$fields": { "os": "String" } } },
    "profile": { "$types": "Map | Null", "$fields": { "bio": "String" } }
  },
  "users/{document}/orders": { "total": "Double" }
}
```

- Types: `String`, `Null`, `Boolean`, `Integer`, `Double`, `Timestamp`, `GeoPoint`, `Reference`, `Bytes`, `Vector`, `Map`, `Array`. A field with several types lists them all.
- A map is shown as its fields. `$types`, `$fields` and `$items` appear only where a map is mixed with other types or sits inside an array.

## Use as a library

```ts
import { connect, crawl } from 'firebase-modeling';

const connection = connect({ projectId: 'my-project' });
try {
  const schema = await crawl(connection.db, { concurrency: 10, limit: 100 });
} finally {
  await connection.close();
}
```

Without a `credentialsPath` option, `connect` uses Application Default Credentials.

## Cost and speed

A full run lists every document and its subcollections and reads each document's contents once, so large databases take time and are billed by Firestore. `--limit` reduces the documents read for fields, but every document is still checked for subcollections.

If any read fails, the run exits with an error naming the path and leaves the output file untouched.

## Upgrading from 1.x

- Only `schema.json` is written; `pathSchema.txt` and `dbPaths.json` are gone.
- Collection path keys are unchanged. Field values are richer than the single type name 1.x reported.
- `databaseURL` and `storageBucket` are no longer used.

## Development

| File | Job |
|---|---|
| `src/cli.ts` | Runs a scan and writes the output file |
| `src/config.ts` | Reads flags and environment variables |
| `src/firestore.ts` | Opens and closes the Firestore connection |
| `src/crawl.ts` | Walks collections and subcollections |
| `src/types.ts` | Names value types, merges and renders them |
| `src/limiter.ts` | Caps the calls in flight |

```bash
npm run lint
npm test                # unit tests
npm run test:emulator   # integration tests on a local Firestore emulator
```

CI runs lint, both test suites and a production dependency audit on every pull request. See [CHANGELOG.md](CHANGELOG.md) for release notes.
