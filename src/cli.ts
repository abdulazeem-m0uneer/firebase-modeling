#!/usr/bin/env node
import { existsSync } from 'node:fs';
import { rename, rm, writeFile } from 'node:fs/promises';
import { parseConfig } from './config.js';
import { crawl } from './crawl.js';
import { connect } from './firestore.js';

async function main(): Promise<void> {
  if (existsSync('.env')) process.loadEnvFile('.env');
  const config = parseConfig(process.argv.slice(2), process.env);
  const connection = connect(config);
  try {
    const schema = await crawl(connection.db, config);
    await writeAtomically(config.out, `${JSON.stringify(schema, null, 2)}\n`);
    console.log(`Wrote ${Object.keys(schema).length} collection paths to ${config.out}`);
  } finally {
    await connection.close();
  }
}

/** A failed run never leaves a half-written file or replaces a good one. */
async function writeAtomically(file: string, content: string): Promise<void> {
  const temporary = `${file}.${process.pid}.tmp`;
  try {
    await writeFile(temporary, content);
    await rename(temporary, file);
  } finally {
    await rm(temporary, { force: true });
  }
}

main().catch((error: Error) => {
  console.error(error.message);
  process.exitCode = 1;
});
